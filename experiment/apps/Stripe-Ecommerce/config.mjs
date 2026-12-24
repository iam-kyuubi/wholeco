import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const DIR = 'server', URL_ = 'mongodb://127.0.0.1:27017/', users = {}, SECRET = 'x'.repeat(40)
// The app names its database 'stripe' when it connects.
const db_ = () => mongo(DIR, URL_ + 'stripe')
export default {
  name: 'Stripe-Ecommerce', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'src/index.js'], webhookPath: '/api/orders/webhook',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ MONGO_URI: URL_, JWT_TOKEN_SECRET: SECRET, CLIENT_URL: app, GOOGLE_CLIENT_ID: 'x', GOOGLE_SECRET: 'x', CLOUD_NAME: 'x', CLOUD_API_KEY: 'x', CLOUD_API_SECRET: 'x' }),
  async story({ app, pay, settled }) {
    const { db, id } = await db_(), product = id(); users[app] = []
    await db.collection('products').insertOne({ _id: product, title: 'Bag', slug: `bag-${product}`, description: 'A bag', images: [{ public_id: 'x', url: 'https://example.com/x.jpg' }], price: 50, categories: ['bags'], stock: 100, isActive: true })
    for (let i = 0; i < 2; i++) {
      const u = id(), b = new Browser(app); users[app].push(u); b.jar.token = jwt({ id: String(u) }, SECRET)
      await db.collection('users').insertOne({ _id: u, username: 'Buyer', email: `${u}@example.com`, password: 'x', role: 'user', isVerified: true })
      await insist(() => b.go('/api/cart', { json: { productId: String(product), quantity: 1 } }))
      const r = await insist(() => b.go('/api/orders/checkout', { json: {} }))
      if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer cannot check out
      await pay(r.body.checkoutUrl)
    }
    await settled()
  },
  orders: async ({ app }) => (await (await db_()).db.collection('orders').find({ user: { $in: users[app] } }).toArray()).map(o => ({ ref: String(o._id), payment: o.stripeSessionId, total: Math.round(o.total * 100), status: o.paymentStatus === 'paid' ? 'paid' : 'pending' })),
}
