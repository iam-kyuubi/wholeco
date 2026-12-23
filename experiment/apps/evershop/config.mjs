import { readFileSync } from 'node:fs'
import { APP, Browser, insist, must, rows, uid } from '../../help.mjs'
const ids = {}, method = () => readFileSync(new URL('./method', import.meta.url), 'utf8')
const address = { recipient: 'A B', telephone: '+1 650 253 0000', address_line_1: '1 Main St', locality: 'Mountain View', administrative_area: 'US-CA', postal_code: '94043', country: 'US' }
export default {
  name: 'evershop', gateway: 'stripe', cwd: APP, command: ['node', './packages/evershop/dist/bin/start/index.js'], helpers: true, health: '/cart', webhookPath: '/api/stripe/webhook', workers: 2,
  events: ['payment_intent.succeeded', 'payment_intent.payment_failed', 'payment_intent.canceled', 'charge.refunded'],
  env: () => ({ NODE_ENV: 'production', DB_HOST: '127.0.0.1', DB_PORT: '5432', DB_USER: 'postgres', DB_PASSWORD: 'postgres', DB_NAME: 'app', DB_SSLMODE: 'disable', DB_POOL_MAX: '8' }),
  async story({ app, does, pay, accepted, settled }) {
    ids[app] = []
    let total
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app); must(await b.go('/cart'), 'cart page')
      must(await b.go('/api/cart/mine/items', { json: { sku: 'P1', qty: 1 } }), 'add')
      const cart = (await b.go('/api/graphql', { json: { query: '{ myCart { uuid } }' } })).body.data.myCart.uuid
      const r = must(await b.go(`/api/carts/${cart}/checkout`, { json: { cart_id: cart, customer: { email: `${uid()}@example.com` }, shippingAddress: address, billingAddress: address, shippingMethod: method(), shippingProvider: 'core', paymentMethod: 'stripe' } }), 'order').body.data
      ids[app].push(r.uuid); total = Number(r.grand_total)
      const i2 = await insist(() => b.go('/api/stripe/paymentIntents', { json: { cart_id: cart, order_id: r.uuid } }))
      if (!i2.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await b.go('/api/stripe/paymentIntents', { json: { cart_id: cart, order_id: r.uuid } })
      for (const p of new Set([i2.body.data.clientSecret, ...(again?.ok ? [again.body.data.clientSecret] : [])])) await pay(p, { returned: () => b.go(`/stripe/return?order_id=${r.uuid}&payment_intent=${p.split('_secret')[0]}`) })
    }
    await settled()
    const admin = new Browser(app); must(await admin.go('/admin/user/login', { json: { email: 'admin@example.com', password: 'Admin-pass-123' } }), 'login')
    const r = await insist(() => admin.go(`/api/orders/${ids[app][1]}/refunds`, { json: { amount: total } }))
    if (r.ok) accepted(ids[app][1], Math.round(total * 100))
  },
  orders: async ({ app }) => (await rows(`select uuid, grand_total, payment_status from "order" where uuid in (${ids[app].map(i => `'${i}'`)})`)).map(o => ({ ref: o.uuid, total: Math.round(o.grand_total * 100), status: { stripe_captured: 'paid', stripe_refunded: 'returned' }[o.payment_status] ?? 'pending' })),
}
