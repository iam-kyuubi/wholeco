// The simulated company: a neutral payment gateway (our own design) plus an optional store.
import http from 'node:http'
import { createHmac, randomBytes } from 'node:crypto'

export const SECRET = 'wholeco-test-secret'
export const sleep = ms => new Promise(r => setTimeout(r, ms))
export const sign = (id, ts, body) => 'v1,' + createHmac('sha256', SECRET).update(`${id}.${ts}.${body}`).digest('base64')
const RETRIES = 3, RETRY_MS = 30, DELAY_MS = 150

export class Company {
  // faults: [{ point: 'webhook payment.captured#1', kind: 'drop' }]
  constructor({ faults = [], webhookUrl = null } = {}) {
    Object.assign(this, { faults, webhookUrl, payments: [], refunds: [], orders: null, points: [], log: [], keys: new Map(), seen: {}, busy: 0, n: 0 })
  }
  async start() {
    this.server = http.createServer((q, s) => this.handle(q, s).catch(e => { if (!s.headersSent) s.writeHead(500); s.end(String(e)) }))
    await new Promise(r => this.server.listen(0, '127.0.0.1', r))
    this.url = `http://127.0.0.1:${this.server.address().port}`
    return this
  }
  stop() { this.server.closeAllConnections(); return new Promise(r => this.server.close(r)) }
  point(name) {
    const point = `${name}#${this.seen[name] = (this.seen[name] ?? 0) + 1}`
    this.points.push(point)
    const f = this.faults.find(f => f.point === point)
    if (f) this.log.push({ what: 'fault', point, kind: f.kind })
    return f?.kind
  }
  async handle(req, res) {
    let raw = ''; for await (const c of req) raw += c
    const u = new URL(req.url, 'http://x'), p = u.pathname.split('/').filter(Boolean)
    const send = (code, body) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)) }
    let body = {}; try { body = raw ? JSON.parse(raw) : {} } catch { return send(400, { error: 'invalid_json' }) }
    if (p[0] === 'store' && this.orders) return this.#store(req, p, body, send)
    if (p[0] !== 'v1' || p[1] !== 'payments') return send(404, { error: 'not_found' })
    if (req.method === 'GET') {
      if (p[2]) { const x = this.payments.find(x => x.id === p[2]); return x ? send(200, this.#view(x)) : send(404, { error: 'not_found' }) }
      const ref = u.searchParams.get('order_ref')
      return send(200, { data: this.payments.filter(x => !ref || x.order_ref === ref).map(x => this.#view(x)) })
    }
    if (req.method !== 'POST') return send(405, { error: 'method_not_allowed' })
    const refund = p[3] === 'refunds'
    const kind = this.point(refund ? 'request refund' : 'request payment')
    if (kind === 'lost_request') return req.socket.destroy()
    if (kind === 'error_500') return send(500, { error: 'server_error' })
    const [code, out, event] = this.#write(refund, p[2], body, req.headers['idempotency-key'])
    this.log.push({ what: refund ? 'refund' : 'payment', code, id: out.id, order_ref: out.order_ref })
    if (event) {
      const hook = this.point(`webhook ${event}`)
      // "early": the event reaches the app before the app has the API reply.
      if (hook === 'early') await this.deliver(event, out)
      else this.later(hook === 'late' ? DELAY_MS : 10, () => this.deliver(event, out, hook))
    }
    if (kind === 'lost_reply') return req.socket.destroy()
    send(code, out)
  }
  #write(refund, id, body, key) {
    const k = key && `${refund ? id : 'pay'}:${key}`
    if (k && this.keys.has(k)) return [200, this.keys.get(k), null]
    if (!Number.isInteger(body.amount) || body.amount <= 0) return [400, { error: 'invalid_amount' }, null]
    let out
    if (refund) {
      const pay = this.payments.find(x => x.id === id)
      if (!pay) return [404, { error: 'not_found' }, null]
      if (this.refunded(id) + body.amount > pay.amount) return [409, { error: 'refund_exceeds_capture' }, null]
      this.refunds.push(out = { id: `ref_${++this.n}`, payment_id: id, order_ref: pay.order_ref, amount: body.amount })
    } else this.payments.push(out = { id: `pay_${++this.n}`, order_ref: String(body.order_ref), amount: body.amount, status: 'captured' })
    if (k) this.keys.set(k, out)
    return [201, out, refund ? 'refund.succeeded' : 'payment.captured']
  }
  refunded(id) { return this.refunds.filter(r => r.payment_id === id).reduce((a, r) => a + r.amount, 0) }
  #view(x) { return { ...x, refunds: this.refunds.filter(r => r.payment_id === x.id) } }
  async #store(req, p, body, send) {
    if (req.method === 'GET') return send(200, { data: this.orders })
    const o = this.orders.find(o => o.ref === p[2])
    if (!o) return send(404, { error: 'not_found' })
    o.status = body.status ?? o.status
    send(200, o)
  }
  // Holds one gateway request until the other copy is done. The copy gives up on its own if the app
  // makes it wait for the first, so a lock cannot hang the run.
  async atGate() {
    const gate = this.gate
    if (!gate || gate.skip-- > 0) return
    this.gate = null
    await gate.run()
  }
  later(ms, fn) { this.busy++; setTimeout(() => fn().finally(() => this.busy--), ms) }
  async deliver(event, data, hook) {
    if (!this.webhookUrl || hook === 'drop') return
    const id = 'msg_' + randomBytes(6).toString('hex'), payload = this.payload(event, data)
    const once = async () => {
      try {
        const r = await fetch(this.webhookUrl, { method: 'POST', body: payload, signal: AbortSignal.timeout(2000), headers: this.headers(id, payload) })
        this.log.push({ what: 'webhook', event, order_ref: data.order_ref, answer: r.status }); return r.ok
      } catch { this.log.push({ what: 'webhook', event, order_ref: data.order_ref, answer: 'none' }); return false }
    }
    if (hook === 'duplicate') { await Promise.all([once(), once()]); return }
    // A second copy arrives while the first is stopped at its first (or second) call to the gateway.
    // This places the overlap exactly there instead of hoping the timing lines up.
    if (hook === 'overlap' || hook === 'overlap_later') {
      let sent
      this.gate = { skip: hook === 'overlap' ? 0 : 1, run: () => sent = once() }
      await once()
      this.gate = null
      // The app never got that far, so the copy still arrives, just afterwards.
      await (sent ?? once())
      return
    }
    // Several copies at once, to widen the gap between checking and writing.
    if (hook === 'burst') { await Promise.all(Array.from({ length: 6 }, once)); return }
    if (hook === 'repeat') { if (await once()) await once(); return }
    if (await once()) return
    // Retries run in the background so an "early" delivery cannot block the API reply.
    this.later(RETRY_MS, async () => { for (let i = 1; i < RETRIES; i++) { if (await once()) return; await sleep(RETRY_MS * i) } await once() })
  }
  payload(type, data) { return JSON.stringify({ type, data }) }
  headers(id, payload) {
    const ts = String(Math.floor(Date.now() / 1000))
    return { 'content-type': 'application/json', 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': sign(id, ts, payload) }
  }
  kinds(point) { return KINDS[point.split(' ')[0]] }
  resolve() {}
  async afterStory() {}
  async settled(timeout = 5000) {
    const end = Date.now() + timeout
    while (this.busy) { if (Date.now() > end) throw new Error('webhooks did not settle'); await sleep(5) }
  }
}

export const KINDS = {
  request: ['lost_reply', 'lost_request', 'error_500'],
  webhook: ['early', 'duplicate', 'late', 'drop'],
}
