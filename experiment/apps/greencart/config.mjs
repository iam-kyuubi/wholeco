import { APP, Browser, insist, mongo, must, uid } from '../../help.mjs'
const DIR = 'server', users = {}
export default {
  name: 'greencart', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'server.js'], webhookPath: '/stripewebhook',
  events: ['payment_intent.succeeded', 'payment_intent.payment_failed'],
  env: () => ({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://127.0.0.1:27017/app', JWT_SECRET: 'secret', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', GOOGLE_CALLBACK_URL: '/api/user/google/callback', CLOUDINARY_NAME: 'x', CLOUDINARY_KEY: 'x', CLOUDINARY_SECRET: 'x' }),
  notTried: { refunds: 'the app cannot refund', edits_cart: 'an order keeps the items it was created with', cancels_first: 'a customer cannot cancel an order', two_tabs: 'each checkout is its own order', last_item: 'the app counts no stock' },
  async story({ app, pay, settled }) {
    const { db, id } = await mongo(DIR); users[app] = []
    const product = id(), now = new Date()
    await db.collection('products').insertOne({ _id: product, name: 'P', description: ['d'], price: 120, offerPrice: 100, image: ['x'], category: 'Fruits', inStock: true, createdAt: now, updatedAt: now })
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`
      must(await b.go('/api/user/register', { json: { name: 'Buyer', email, password: 'Passw0rd!x9' } }), 'register')
      if (!b.jar.token) must(await b.go('/api/user/login', { json: { email, password: 'Passw0rd!x9' } }), 'login')
      users[app].push((await db.collection('users').findOne({ email }))._id)
      must(await b.go('/api/address/add', { json: { address: { firstName: 'A', lastName: 'B', email, street: 's', city: 'c', state: 's', zipcode: 11111, country: 'SA', phone: '0500000000' } } }), 'address')
      const address = String((await b.go('/api/address/get')).body.addresses[0]._id)
      await b.go('/api/cart/update', { json: { cartItems: { [String(product)]: 1 } } })
      const r = await insist(() => b.go('/api/order/stripe', { json: { items: [{ product: String(product), quantity: 1 }], address }, headers: { origin: app } }))
      if (r.ok) await pay(r.body.url) // otherwise the customer gives up, unpaid
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo(DIR)).db.collection('orders').find({ userId: { $in: users[app] } }).toArray()).map(o => ({ ref: String(o._id), total: Math.round(o.amount * 100), status: o.isPaid ? 'paid' : 'pending' })),
}
