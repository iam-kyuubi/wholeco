import { APP, Browser, insist, mongo, must, uid } from '../../help.mjs'
const DIR = 'backend', URL_ = 'mongodb://127.0.0.1:27017/becommerce', users = {}
export default {
  name: 'be-commerce', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'src/index.js'], workers: 2, health: '/', webhookPath: '/webhook/stripe',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ NODE_ENV: 'development', MONGODB_URI: URL_, JWT_SECRET: 'x'.repeat(40), SESSION_SECRET: 'x', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', CLIENT_URL: app }),
  notTried: { edits_cart: 'the order is fixed before the payment page opens', cancels_first: 'a customer cannot cancel an order', refunds: 'the app cannot refund' },
  async story({ app, pay, does, stock, settled }) {
    const { db, id } = await mongo(DIR, URL_), product = id(), last = does('last_item'), waiting = []; users[app] = []; if (last) stock(1)
    await db.collection('products').insertOne({ _id: product, user: id(), name: 'P', image: 'x.png', brand: 'b', category: 'c', description: 'd', reviews: [], rating: 0, numReviews: 0, price: 500, countInStock: last ? 1 : 100 })
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app)
      const user = must(await b.go('/api/users/signup', { json: { name: 'A', email: `${uid()}@example.com`, password: 'password123' } }), 'sign up').body
      users[app].push(id(user._id ?? user.user._id))
      const orderItems = [{ _id: String(product), name: 'P', quantity: 1, image: 'x.png', price: 500 }], sums = { itemsPrice: 500, taxPrice: 0, shippingPrice: 0, totalPrice: 500 }
      const order = await insist(() => b.go('/api/orders', { json: { orderItems, shippingAddress: { address: '1 Test Street', city: 'c', postalCode: '1', country: 'IN' }, paymentMethod: 'Stripe', ...sums } }))
      if (!order.ok) continue
      // The "Pay Now" button on the order page.
      const open = () => insist(() => b.go('/create-checkout-session', { json: { orderId: order.body._id, orderItems, paymentMethod: 'Stripe', ...sums } }))
      const r = await open(); if (!r.body?.url) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      const finish = async () => { await pay(r.body.url); if (again?.body?.url) await pay(again.body.url) }
      if (last) waiting.push(finish); else await finish()
    }
    for (const f of waiting) await f()
    await settled()
  },
  orders: async ({ app }) => (await (await mongo(DIR, URL_)).db.collection('orders').find({ user: { $in: users[app] } }).toArray()).map(o => ({ ref: String(o._id), payment: o.paymentResult?.id, total: Math.round(o.totalPrice * 100), status: o.paidAt ? 'paid' : 'pending' })),
}
