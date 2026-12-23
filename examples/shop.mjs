// One shop, two versions. FRAGILE=1 has the mistakes seen in public bug reports.
import http from 'node:http'
import { createHmac } from 'node:crypto'
const { PORT, PAYMENTS_URL, WEBHOOK_SECRET, FRAGILE } = process.env
const orders = new Map(), sleep = ms => new Promise(r => setTimeout(r, ms))
const api = async (path, body, key) => {
  for (let i = 0; ; i++) try {
    const r = await fetch(PAYMENTS_URL + path, body ? { method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json', 'idempotency-key': FRAGILE ? crypto.randomUUID() : key } } : {})
    if (r.status >= 500) throw new Error('gateway ' + r.status)
    return r.json()
  } catch (e) { if (i === 2) throw e; await sleep(10) }
}
http.createServer(async (q, s) => {
  let raw = ''; for await (const c of q) raw += c
  const end = (code, body = {}) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(body)) }
  try {
    if (q.url === '/checkout') {
      const { ref, total } = JSON.parse(raw), order = { ref, total, status: 'pending' }
      if (!FRAGILE) orders.set(ref, order)
      await api('/v1/payments', { order_ref: ref, amount: total }, 'pay-' + ref)
      if (FRAGILE) orders.set(ref, order)
      return end(201, order)
    }
    if (q.url === '/return') {
      const { ref, amount } = JSON.parse(raw), order = orders.get(ref)
      const pay = (await api('/v1/payments?order_ref=' + ref)).data[0]
      await api(`/v1/payments/${pay.id}/refunds`, { amount }, 'return-' + ref)
      order.status = 'returned'
      return end(200, order)
    }
    if (q.url === '/webhooks') {
      const h = q.headers, want = 'v1,' + createHmac('sha256', WEBHOOK_SECRET).update(`${h['webhook-id']}.${h['webhook-timestamp']}.${raw}`).digest('base64')
      if (want !== h['webhook-signature']) return end(401)
      const { type, data } = JSON.parse(raw), order = orders.get(data.order_ref)
      if (!order) return end(FRAGILE ? 200 : 503)
      if (type === 'payment.captured' && (FRAGILE || order.status === 'pending')) order.status = 'paid'
      return end(200)
    }
    if (q.url === '/reconcile') {
      if (!FRAGILE) for (const o of orders.values()) if (o.status === 'pending' && (await api('/v1/payments?order_ref=' + o.ref)).data.length) o.status = 'paid'
      return end(200)
    }
    if (q.url === '/orders') return end(200, [...orders.values()])
    end(200)
  } catch (e) { end(502, { error: String(e) }) }
}).listen(PORT, '127.0.0.1')
