import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const DIR = 'backend', users = {}
export default {
  name: 'nelami', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'server.js'], workers: 1, health: '/health', webhookPath: '/api/v1/payment/stripe/webhook',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ NODE_ENV: 'production', DB_URI: 'mongodb://127.0.0.1:27017/app', JWT_SECRET: 'secret', FRONTEND_URL: app, STRIPE_WEBHOOK_SECRET_PROD: 'whsec_wholeco_test', CLOUDINARY_NAME: 'x', CLOUDINARY_API_KEY: 'x', CLOUDINARY_API_SECRET: 'x' }),
  notTried: { last_item: 'a package does not run out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    const { db, id } = await mongo(DIR); users[app] = []
    await db.collection('datas').updateOne({ _id: id('62ea446ef91380cf34601403') }, { $setOnInsert: { packages: [['Free', 0], ['Gold', 1000], ['Platinum', 2000]].map(([name, price]) => ({ name, price, productsAllowed: 1, description: 'd' })), totalRevenue: 0 } }, { upsert: true })
    for (let i = 0; i < 2; i++) {
      const u = id(), b = new Browser(app); users[app].push(u); b.jar.token = jwt({ id: String(u) }, 'secret')
      await db.collection('users').insertOne({ _id: u, userPackage: 'Free', name: 'Seller', email: `${u}@example.com`, password: 'x'.repeat(10), role: 'seller', avatar: { public_id: 'x', url: 'x' }, productsPosted: 0, wishlist: [], paymentDetails: [] })
      const open = () => insist(() => b.go('/api/v1/payment/process', { json: { paymentData: { id: 2 } } }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.sessionUrl); if (again?.ok) await pay(again.body.sessionUrl)
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo(DIR)).db.collection('users').find({ _id: { $in: users[app] } }).toArray()).map(u => ({ ref: String(u._id), total: 100000, status: u.userPackage === 'Gold' ? 'paid' : 'pending' })),
}
