import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const DIR = 'server', URL_ = 'mongodb://127.0.0.1:27017', users = {}, SECRET = 'x'.repeat(40)
export default {
  name: 'QuickGPT', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'server.js'], webhookPath: '/api/stripe',
  events: ['payment_intent.succeeded'],
  env: () => ({ MONGODB_URI: URL_, JWT_SECRET: SECRET, GEMINI_API_KEY: 'x', IMAGEKIT_PUBLIC_KEY: 'x', IMAGEKIT_PRIVATE_KEY: 'x', IMAGEKIT_URL_ENDPOINT: 'https://example.com/x' }),
  notTried: { last_item: 'credits do not run out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', two_tabs: 'buying twice adds credits twice, as it should', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    const { db, id } = await mongo(DIR, URL_ + '/quickgpt'); users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = id(), b = new Browser(app); users[app].push(u)
      await db.collection('users').insertOne({ _id: u, name: 'A', email: `${u}@example.com`, password: 'x', credits: 0 })
      const r = await insist(() => b.go('/api/credit/purchase', { headers: { authorization: jwt({ id: String(u) }, SECRET), origin: app }, json: { planId: 'basic' } }))
      if (!r.body?.url) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      await pay(r.body.url)
    }
    await settled()
  },
  // Each customer buys 100 credits once, so 200 credits means the goods were handed over twice.
  async orders({ app }) {
    const { db } = await mongo(DIR, URL_ + '/quickgpt'), all = await db.collection('transactions').find({ userId: { $in: users[app] } }).toArray(), who = await db.collection('users').find({ _id: { $in: users[app] } }).toArray()
    return all.map(t => ({ ref: String(t._id), total: t.amount * 100, status: t.isPaid ? 'paid' : 'pending', fulfilled: who.find(u => String(u._id) === String(t.userId)).credits / 100 }))
  },
}
