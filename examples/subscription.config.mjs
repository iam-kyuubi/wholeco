import { fileURLToPath } from 'node:url'
export default {
  name: 'Example membership', gateway: 'stripe',
  events: ['checkout.session.completed', 'customer.subscription.deleted', 'customer.subscription.updated', 'invoice.paid', 'charge.dispute.closed'],
  cwd: fileURLToPath(new URL('.', import.meta.url)), command: ['node', 'subscription-shop.mjs'],
  async story({ app, pay }) {
    const r = await fetch(app + '/join', { method: 'POST', body: JSON.stringify({ ref: 'm1' }) })
    if (r.ok) await pay((await r.json()).url)
  },
  orders: async ({ app }) => (await fetch(app + '/members')).json(),
}
