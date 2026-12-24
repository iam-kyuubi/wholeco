import { APP, Browser, insist, jwt, mongo, uid } from '../../help.mjs'
const DIR = 'backend', URL_ = 'mongodb://127.0.0.1:27018/app?directConnection=true', SECRET = 'x'.repeat(40), users = {}
export default {
  name: 'ECom', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'server.js'], workers: 2, health: '/health', webhookPath: '/api/checkout/webhook',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'],
  env: ({ app }) => ({ NODE_ENV: 'production', HOST: '127.0.0.1', MONGODB_URI: URL_, JWT_SECRET: SECRET, FRONTEND_URL: app, STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test' }),
  notTried: { cancels_first: 'a customer cannot cancel; an order exists only after payment', refunds: 'the app cannot refund' },
  async story({ app, pay, does, stock, settled }) {
    const { db, id } = await mongo(DIR, URL_), last = does('last_item'), waiting = []; if (last) stock(1)
    const p = id(); users[app] = []
    await db.collection('products').insertOne({ _id: p, name: 'P', description: 'd', price: 1000, countInStock: last ? 1 : 100, sku: uid(), category: 'c', sizes: ['M'], colors: ['Red'], collections: 'c', images: [{ url: 'https://example.com/p.jpg' }], isPublished: true, user: id() })
    for (let i = 0; i < 2; i++) {
      const u = id(), b = new Browser(app); users[app].push(u)
      await db.collection('users').insertOne({ _id: u, name: 'A', email: `${u}@example.com`, password: 'x'.repeat(10), role: 'customer' })
      const headers = { authorization: `Bearer ${jwt({ id: String(u) }, SECRET)}` }
      const post = (path, json) => insist(() => b.go(path, { json, headers }))
      const add = () => post('/api/cart/create', { productId: String(p), quantity: 1, size: 'M', color: 'Red', userId: String(u) })
      const added = await add(); if (!added.ok) { console.error('cart', added.status, JSON.stringify(added.body).slice(0, 300)); continue }
      const cart = await db.collection('carts').findOne({ user: u })
      // What the checkout page does when "Stripe" is chosen and the button is pressed, then what its success page does.
      const open = async () => {
        const c = await post('/api/checkout/create', { checkoutItems: cart.products.map(x => ({ ...x, productId: String(x.productId) })), shippingAddress: { address: 'a', city: 'c', postalCode: 11564, country: 'SA' }, paymentMethod: 'STRIPE', totalPrice: cart.totalPrice })
        if (!c.ok) { console.error('checkout', c.status, JSON.stringify(c.body).slice(0, 300)); return }
        const checkoutId = c.body.checkout._id, s = await post('/api/checkout/stripe/session', { checkoutId })
        if (!s.ok) { console.error('session', s.status, JSON.stringify(s.body).slice(0, 300)); return }
        return () => pay(s.body.sessionId, { returned: () => b.go('/api/checkout/stripe/verify-session', { json: { checkoutId, sessionId: s.body.sessionId }, headers }) })
      }
      const first = await open(); if (!first) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      if (!i && does('edits_cart')) await add()
      const finish = async () => { await first(); if (again) await again() }
      if (last) waiting.push(finish); else await finish()
    }
    for (const f of waiting) await f()
    await settled()
  },
  orders: async ({ app }) => {
    const { db } = await mongo(DIR, URL_), mine = { user: { $in: users[app] } }
    const checkouts = await db.collection('checkouts').find(mine).toArray(), orders = await db.collection('orders').find(mine).toArray()
    // Orders carry no checkout id, so deliveries can be counted only for a customer who checked out once.
    const of = (list, u) => list.filter(x => String(x.user) === String(u))
    return checkouts.map(c => ({ ref: String(c._id), payment: c.paymentDetails?.stripeSessionId, total: Math.round(c.totalPrice * 100), status: c.isPaid ? 'paid' : 'pending', ...(of(checkouts, c.user).length === 1 && { fulfilled: of(orders, c.user).length }) }))
  },
}
