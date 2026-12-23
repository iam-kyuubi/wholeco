import { APP, Browser, insist, mongo, must, NEXT, nextAuth, uid } from '../../help.mjs'
import { execFileSync } from 'node:child_process'
const URL_ = 'mongodb://127.0.0.1:27018/app?directConnection=true', mails = {}
const shell = js => JSON.parse(execFileSync('docker', ['exec', execFileSync('docker', ['ps', '-q', '--filter', 'publish=27018']).toString().trim(), 'mongosh', 'app', '--quiet', '--eval', `print(JSON.stringify(${js}))`]).toString())
const item = quantity => ({ id: '0'.repeat(24), name: 'P', description: 'd', category: 'c', brand: 'b', selectedImg: { color: 'c', colorCode: '#000', image: 'x' }, quantity, price: 20 })
const shipping = { name: 'A', address: { city: 'c', country: 'US', line1: '1', line2: null, postal_code: '1', state: 's' } }
export default {
  name: 'ecommerce-nextjs-app', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/auth/csrf', webhookPath: '/api/stripe-webhook',
  events: ['charge.succeeded'],
  env: ({ app }) => ({ NODE_ENV: 'production', DATABASE_URL: URL_, NEXTAUTH_SECRET: 'x', NEXTAUTH_URL: app, GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x' }),
  notTried: { last_item: 'the app does not count stock', cancels_first: 'a customer cannot cancel an order', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    mails[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`; mails[app].push(email)
      must(await b.go('/api/register', { json: { name: 'A', email, password: 'pw' } }), 'register'); await nextAuth(b, { email, password: 'pw' })
      const open = (n, id = null) => insist(() => b.go('/api/create-payment-intent', { json: { items: [item(n)], payment_intent_id: id } }))
      const r = await open(1); if (!r.ok) continue // the customer gives up, unpaid
      const pi = r.body.paymentIntent
      // The browser remembers the open payment, so a second tab continues the same one.
      if (!i && does('two_tabs')) await open(1, pi.id)
      if (!i && does('edits_cart')) await open(2, pi.id)
      await pay(pi.client_secret, { shipping })
    }
    await settled()
  },
  orders: async ({ app }) => shell(`db.Order.find({userId:{$in:db.User.find({email:{$in:${JSON.stringify(mails[app])}}}).toArray().map(u=>u._id)}}).toArray().map(o=>({ref:o.paymentIntentId,payment:o.paymentIntentId,total:o.amount,status:o.status==='complete'?'paid':'pending'}))`),
}
