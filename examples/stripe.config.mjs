import { fileURLToPath } from 'node:url'
const post = (u, b = {}) => fetch(u, { method: 'POST', body: JSON.stringify(b) })
// A person who sees an error tries once more.
const insist = async f => { const r = await f(); return r.ok ? r : f() }
export default {
  name: 'Example Stripe shop',
  gateway: 'stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded'], // the events your endpoint is subscribed to
  cwd: fileURLToPath(new URL('.', import.meta.url)),
  command: ['node', 'stripe-shop.mjs'],
  async story({ app, pay, accepted, settled }) {
    for (const [ref, total] of [['1', 23000], ['2', 41200]]) {
      const r = await insist(() => post(app + '/checkout', { ref, total }))
      if (r.ok) await pay((await r.json()).url)
    }
    await settled()
    const r = await insist(() => post(app + '/return', { ref: '2', amount: 8000 }))
    if (r.ok) accepted('2', 8000)
  },
  settle: ({ app }) => post(app + '/reconcile'),
  orders: async ({ app }) => (await fetch(app + '/orders')).json(),
}
