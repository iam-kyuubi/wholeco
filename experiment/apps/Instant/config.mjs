import { APP, Browser, insist, jwt, mailbox, mongo } from '../../help.mjs'
const DIR = 'Backend', users = {}, paths = Object.fromEntries(['USER_AUTH', 'USER', 'USER_MUSIC', 'USER_POST', 'USER_CHAT', 'USER_SUBSCRIPTION', 'USER_SEARCH_HISTORY', 'USER_STORY', 'ADMIN', 'ADMIN_AUTH', 'ADMIN_USER', 'ADMIN_MUSIC', 'ADMIN_SUBSCRIPTION', 'ADMIN_POST'].map(k => ['API_' + k, '/api/' + k.toLowerCase()]))
mailbox()
export default {
  name: 'Instant', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'build/presentation/settings/server.js'], webhookPath: '/api/webhook',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ ...paths, API_WEBHOOK: '/api/webhook', MONGO_URL: 'mongodb://127.0.0.1:27017/app', JWT_SECRET: 'secret', JWT_REFRESH_SECRET: 'x', JWT_SECRET_2: 'x', CORS_ORIGIN: app, SUCCESS_URL: app, CANCEL_URL: app, STRIPE_WEBHOOK_SECRECT_KEY: 'whsec_wholeco_test', AWS_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: 'x', AWS_SECRET_ACCESS_KEY: 'x', SMTP_HOST: '127.0.0.1', SMTP_PORT: '2525', MAILER_EMAIL: 'shop@example.com', MAILER_PASSWORD: 'x' }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    const { db, id } = await mongo(DIR), plan = { _id: id(), period: 'Monthly', price: 100, offer: 0, isListed: true }; users[app] = []
    await db.collection('subscriptions').insertOne(plan)
    for (let i = 0; i < 2; i++) {
      const u = id(), now = new Date(), b = new Browser(app), headers = { authorization: `Bearer ${jwt({ userId: String(u), role: 'user' }, 'secret')}` }; users[app].push(u)
      await db.collection('users').insertOne({ _id: u, fullname: 'A', username: String(u), email: `${u}@example.com`, password: 'x', profilePicture: 'https://example.com/a.png', isBlock: false, isVerified: { status: false, paymentId: '', createdAt: now, expireAt: now } })
      const open = () => insist(() => b.go('/api/user_subscription/create-checkout-session', { headers, json: { ...plan, _id: String(plan._id) } }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.id); if (again?.ok) await pay(again.body.id)
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo(DIR)).db.collection('users').find({ _id: { $in: users[app] } }).toArray()).map(u => ({ ref: String(u._id), total: 10000, status: u.isVerified.status ? 'paid' : 'pending' })),
}
