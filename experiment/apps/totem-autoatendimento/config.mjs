import { APP, Browser, insist, NEXT, rows, uid } from '../../help.mjs'
import { readFileSync } from 'node:fs'
const names = {}
// The order dialog calls two server actions. Their ids are written by the build.
const action = name => {
  const all = JSON.parse(readFileSync(`${APP}/.next/server/server-reference-manifest.json`, 'utf8')).node
  const found = Object.keys(all).find(id => all[id].exportedName === name)
  if (!found) throw new Error(`no server action ${name}: ${JSON.stringify(all).slice(0, 600)}`)
  return found
}
const call = async (b, app, name, input) => {
  const r = await b.go('/r/menu?consumptionMethod=DINE_IN', { method: 'POST', body: JSON.stringify([input]), headers: { 'next-action': action(name), 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: app } })
  const line = String(r.body).split('\n').find(l => l.startsWith('1:{'))
  return line ? { ...r, body: JSON.parse(line.slice(2)) } : { ...r, ok: false }
}
export default {
  name: 'totem-autoatendimento', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/', webhookPath: '/api/webhooks/stripe',
  events: ['checkout.session.completed', 'charge.failed'],
  env: () => ({ NODE_ENV: 'production', STRIPE_WEBHOOK_SECRET_KEY: 'whsec_wholeco_test' }),
  notTried: { last_item: 'the app does not track stock', cancels_first: 'a customer cannot cancel an order', edits_cart: 'the cart lives in the browser and every checkout makes its own order', two_tabs: 'every checkout makes its own order', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    names[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), customerName = uid(), customerCpf = '529.982.247-25', products = [{ id: 'p', name: 'Burger', imageUrl: 'https://example.com/p', price: 40, quantity: i + 1 }]
      names[app].push(customerName)
      const made = await insist(() => call(b, app, 'createOrder', { consumptionMethod: 'DINE_IN', customerCpf, customerName, products, slug: 'r' }))
      if (!made.ok) { console.error('order', made.status, String(made.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const r = await insist(() => call(b, app, 'createStripeCheckout', { products, orderId: made.body.id, slug: 'r', consumptionMethod: 'DINE_IN', cpf: customerCpf }))
      if (!r.ok) { console.error('checkout', r.status, String(r.body).slice(0, 300)); continue }
      await pay(r.body.sessionId)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, total, status from "Order" where "customerName" in (${names[app].map(n => `'${n}'`)})`)).map(o => ({ ref: String(o.id), total: Math.round(o.total * 100), status: ({ PAYMENT_CONFIRMED: 'paid', IN_PREPARATION: 'paid', FINISHED: 'fulfilled' })[o.status] ?? 'pending' })),
}
