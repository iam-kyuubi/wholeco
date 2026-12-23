import { fileURLToPath } from 'node:url'
const post = (u, b = {}) => fetch(u, { method: 'POST', body: JSON.stringify(b) })
export default {
  name: 'Example shop',
  cwd: fileURLToPath(new URL('.', import.meta.url)),
  command: ['node', 'shop.mjs'],
  async story({ app, accepted, settled }) {
    await post(app + '/checkout', { ref: '1', total: 23000 })
    await post(app + '/checkout', { ref: '2', total: 41200 })
    await settled()
    // Only order 2 is returned: a return on order 1 would hide a payment stuck as unpaid.
    const r = await post(app + '/return', { ref: '2', amount: 8000 })
    if (r.ok) accepted('2', 8000)
  },
  settle: ({ app }) => post(app + '/reconcile'),
  orders: async ({ app }) => (await fetch(app + '/orders')).json(),
}
