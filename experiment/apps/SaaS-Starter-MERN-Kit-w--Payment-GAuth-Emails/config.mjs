import { APP, Browser, insist, mongo, must, uid } from '../../help.mjs'
const users = {}, DB = 'mongodb://127.0.0.1:27017/app'
export default {
  name: 'saas-starter-mern', gateway: 'stripe', cwd: `${APP}/server`, command: ['node', 'dist/server.js'], workers: 2, health: '/api/subscriptions/status', webhookPath: '/webhook',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: Object.fromEntries([['price_std_m', 599, 'month'], ['price_std_y', 5988, 'year'], ['price_pro_m', 1499, 'month'], ['price_pro_y', 14988, 'year']].map(([id, unit_amount, interval]) => [id, { currency: 'usd', unit_amount, recurring: { interval } }])),
  // Development mode, as in the README's local setup: production mode wants HTTPS for its session cookie.
  env: ({ app }) => ({ APP_PORT: new URL(app).port, DB_STRING: DB, FRONT_END_URL: app, EXPRESS_SESSION_SECRET: 's'.repeat(40), EMAIL_PROVIDER: 'smtp', SMTP_HOST: '127.0.0.1', MAILGUN_API_KEY: 'x', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', GOOGLE_CALLBACK_URL: `${app}/api/auth/google/callback`, STRIPE_STANDARD_MONTHLY_PRICE_ID: 'price_std_m', STRIPE_STANDARD_ANNUAL_PRICE_ID: 'price_std_y', STRIPE_PRO_MONTHLY_PRICE_ID: 'price_pro_m', STRIPE_PRO_ANNUAL_PRICE_ID: 'price_pro_y' }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app)
      const { user } = must(await b.go('/api/auth/signup', { json: { name: 'Buyer', email: `${uid().slice(0, 12)}@example.com`, password: 'Long-Passw0rd!', confirmPassword: 'Long-Passw0rd!' } }), 'sign up').body
      users[app].push(user._id)
      const open = () => insist(() => b.go('/api/subscriptions/create-checkout-session', { json: { priceId: 'price_std_m', isAnnual: false } }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.sessionUrl); if (again?.ok) await pay(again.body.sessionUrl)
    }
    await settled()
  },
  // ensureStandard() and /status: a Subscription with status "active".
  orders: async ({ app }) => {
    const { db, id } = await mongo('server', DB)
    return Promise.all(users[app].map(async u => { const all = await db.collection('subscriptions').find({ userId: id(u) }).toArray(); return { ref: u, total: 599, status: all.some(s => s.status === 'active') ? 'paid' : all.length ? 'cancelled' : 'pending' } }))
  },
}
