// Runs webhook-chaos (github.com/sebbers/webhook-chaos) against the same projects, to see which losses it finds.
// Its events are not tied to any order, so on their own these apps would ignore them. To give it its best chance, a relay
// swaps each of its events for the real event of a real purchase, and keeps its repeats, timing and signature faults.
import { createHmac } from 'node:crypto'
import { spawn } from 'node:child_process'
import { createServer } from 'node:http'
import { mkdirSync, writeFileSync } from 'node:fs'
import { inspect } from 'node:util'
import { run } from '../src/hunt.mjs'
import { WEBHOOK_SECRET } from '../src/stripe.mjs'
const name = process.argv[2], out = { name, tool: 'webhook-chaos', scenarios: [] }, PAID = ['payment_intent.succeeded', 'checkout.session.completed', 'charge.succeeded']
const sign = (t, body, secret) => createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')
const scenario = async (base, which) => {
  let company, intent, seen
  const paid = [], refunds = []
  await run({ ...base, keepStderr: true, startSeconds: 60,
    meet(c) {
      company = c
      const deliver = c.deliver.bind(c), point = c.point.bind(c)
      // Nobody comes back from the payment page, so the webhook is the only way to learn of the payment.
      c.point = p => p.startsWith('customer return') ? 'closed_tab' : point(p)
      c.deliver = async (type, event, hook) => {
        const o = event.data.object, pi = o.object === 'payment_intent' ? o.id : o.payment_intent
        if (PAID.includes(type) && (intent ??= pi) === pi) { paid.push(JSON.stringify(event)); return }
        if (type === 'charge.refunded' && pi === intent) { refunds.push(JSON.stringify(event)); return }
        return deliver(type, event, hook)
      }
    },
    async story(x) {
      await base.story(x); await company.settled()
      if (!paid.length) { seen = { skipped: 'the app listens to no payment event' }; return }
      const count = async () => {
        await base.settle?.(x); const orders = await base.orders(x); company.resolve(orders)
        const ref = company.payments.find(p => p.intent === intent).order_ref, o = orders.find(o => String(o.ref) === ref)
        return o && ['paid', 'fulfilled'].includes(o.status) ? o.fulfilled ?? 1 : 0
      }
      const relay = createServer(async (req, res) => {
        try {
          if (req.method === 'GET') return res.end(JSON.stringify({ count: await count() }))
          let raw = ''; for await (const c of req) raw += c
          const { t, v1 } = Object.fromEntries(req.headers['stripe-signature'].split(',').map(p => p.split('='))), good = v1 === sign(t, raw, WEBHOOK_SECRET)
          const refund = JSON.parse(raw).type === 'charge.refunded'
          if (refund) { const events = []; company.createRefund({ payment_intent: intent }, null, events); await company.emit(events, 'webhook'); await company.settled() }
          let code = 200
          for (const body of refund ? refunds : paid) { const r = await fetch(company.webhookUrl, { method: 'POST', body, headers: { 'content-type': 'application/json', 'stripe-signature': `t=${t},v1=${sign(t, body, good ? WEBHOOK_SECRET : 'whsec_wrong')}` } }); if (!r.ok) code = r.status }
          res.writeHead(code).end()
        } catch (e) { res.writeHead(599).end(String(e)) }
      })
      await new Promise(r => relay.listen(0, '127.0.0.1', r)); const at = `http://127.0.0.1:${relay.address().port}`
      const text = await new Promise(done => { let s = ''; const p = spawn(process.execPath, ['chaos/dist/cli.js', 'run', '--url', at + '/hook', '--probe', at + '/probe', '--secret', WEBHOOK_SECRET, '--scenarios', which, '--settle', '1000', '--json']); p.stdout.on('data', d => s += d); p.stderr.on('data', d => s += d); p.on('close', () => done(s)) })
      relay.close(); try { [seen] = JSON.parse(text) } catch { seen = { broken: text } }
    } })
  return seen
}
try {
  const base = (await import(`./apps/${name}/config.mjs`)).default
  const repeats = Array(+process.env.CHAOS_REPEATS || 0).fill('concurrent-duplicate')
  for (const which of [...repeats, 'duplicate', 'concurrent-duplicate', 'out-of-order', 'retry-after-timeout', 'stale-timestamp', 'bad-signature']) out.scenarios.push(await scenario(base, which).catch(e => ({ name: which, error: inspect(e), app: e.app })))
} catch (e) { out.error = inspect(e) }
mkdirSync('out', { recursive: true }); writeFileSync('out/result.json', JSON.stringify(out, null, 1))
console.log('finished'); process.exit()
