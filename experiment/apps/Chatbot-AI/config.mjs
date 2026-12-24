import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const DIR = 'server', URL_ = 'mongodb://127.0.0.1:27017', users = {}, SECRET = 'x'.repeat(40)
const db_ = () => mongo(DIR, URL_ + '/quickgpt')
export default {
  name: 'Chatbot-AI', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'server.js'], webhookPath: '/api/stripe',
  events: ['checkout.session.completed'],
  env: () => ({ MONGODB_URI: URL_, JWT_SECRET: SECRET, GEMINI_API_KEY: 'x', TAVILY_API_KEY: 'x', IMAGEKIT_PUBLIC_KEY: 'x', IMAGEKIT_PRIVATE_KEY: 'x', IMAGEKIT_URL_ENDPOINT: 'https://example.com/x', EXCHANGE_RATE_API_KEY: 'x' }),
  notTried: { last_item: 'credits do not run out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', two_tabs: 'buying twice adds credits twice, as it should', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    const { db, id } = await db_(); users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = id(), b = new Browser(app), authorization = `Bearer ${jwt({ id: String(u) }, SECRET)}`; users[app].push(u)
      await db.collection('users').insertOne({ _id: u, name: 'A', email: `${u}@example.com`, password: 'x', credits: 0, lastCreditReset: new Date() })
      const r = await insist(() => b.go('/api/credit/purchase', { headers: { authorization, origin: app }, json: { planId: 'basic' } }))
      if (!r.body?.url) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      // The success page (client/src/pages/Loading.jsx) waits three seconds, then asks the server to verify.
      // Reloading it restarts that wait, so one visit and a reload still make one request.
      let page
      const returned = () => page ??= (async () => {
        const t = await db.collection('transactions').findOne({ userId: u }, { sort: { _id: -1 } })
        await new Promise(ok => setTimeout(ok, 3000))
        await b.go('/api/credit/verify', { headers: { authorization }, json: { transactionId: String(t._id) } })
      })()
      await pay(r.body.url, { returned })
    }
    await settled()
  },
  // Each customer buys 100 credits once, so 200 credits means the goods were handed over twice.
  // The plan costs 2.5 dollars, charged in rupees at the app's fallback rate of 84.
  async orders({ app }) {
    const { db } = await db_(), all = await db.collection('transactions').find({ userId: { $in: users[app] } }).toArray(), who = await db.collection('users').find({ _id: { $in: users[app] } }).toArray()
    return all.map(t => ({ ref: String(t._id), total: Math.round(t.amount * 84) * 100, status: t.status ? 'paid' : 'pending', fulfilled: t.status ? who.find(u => String(u._id) === String(t.userId)).credits / 100 : 0 }))
  },
}
