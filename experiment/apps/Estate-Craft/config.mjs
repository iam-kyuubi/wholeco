import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const DIR = 'backend', URL_ = 'mongodb://127.0.0.1:27017/app', buyers = {}
// The app's sign-in secret is written into its own middleware.
const SECRET = 'mySuperSecretKey12345'
export default {
  name: 'Estate-Craft', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'index.js'], health: '/api', webhookPath: '/api/buyer/webhook',
  events: ['checkout.session.completed'],
  env: () => ({ MONGO_URI: URL_, REDIS_URL: 'redis://127.0.0.1:6379', STRIPE_KEY: 'sk_test_wholeco' }),
  notTried: { last_item: 'a property is marked sold when its checkout opens, so a second buyer is refused', two_tabs: 'the second tab is refused: the property is already marked sold', cancels_first: 'a customer cannot cancel a purchase', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    const { db, id } = await mongo(DIR, URL_), seller = id(); buyers[app] = []
    await db.collection('users').insertOne({ _id: seller, name: 'S', email: `${seller}@example.com`, password: 'x', role: 'seller' })
    for (let i = 0; i < 2; i++) {
      const u = id(), home = id(), b = new Browser(app); buyers[app].push(u)
      await db.collection('users').insertOne({ _id: u, name: 'B', email: `${u}@example.com`, password: 'x', role: 'buyer' })
      await db.collection('properties').insertOne({ _id: home, seller, userEmail: `${seller}@example.com`, title: 'Flat', location: `Town ${home}`, description: 'A flat', price: 5000, area: 90, propertyType: 'apartment', status: 'available' })
      const r = await insist(() => b.go('/api/buyer/purchase', { headers: { authorization: `Bearer ${jwt({ id: String(u), role: 'buyer' }, SECRET)}` }, json: { propertyId: String(home), price: 5000, title: 'Flat' } }))
      if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue }
      // The page Stripe returns to belongs to the separate frontend, which writes nothing.
      await pay(r.body.sessionId, { returned: async () => {} })
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo(DIR, URL_)).db.collection('purchases').find({ buyer: { $in: buyers[app] } }).toArray()).map(p => ({ ref: String(p._id), payment: p.stripeSessionId, total: p.amount * 100, status: p.status === 'completed' ? 'paid' : 'pending' })),
}
