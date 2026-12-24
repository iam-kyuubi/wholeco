import { fileURLToPath } from 'node:url'
export default {
  name: 'Example Python shop', gateway: 'stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded'],
  cwd: fileURLToPath(new URL('.', import.meta.url)), command: [process.platform === 'win32' ? 'python' : 'python3', 'shop.py'],
  async story({ app, pay }) {
    const r = await fetch(app + '/checkout', { method: 'POST', body: JSON.stringify({ ref: '1', total: 23000 }) })
    if (r.ok) await pay((await r.json()).url)
  },
  orders: async ({ app }) => (await fetch(app + '/orders')).json(),
}
