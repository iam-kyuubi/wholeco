import { APP, Browser, insist, mongo } from '../../help.mjs'
import { createSign } from 'node:crypto'
import { readFileSync } from 'node:fs'
const users = {}, b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url')
const token = id => { const h = `${b64({ alg: 'RS256', typ: 'JWT' })}.${b64({ id, iat: 17e8, exp: 4e9 })}`; return `${h}.${createSign('RSA-SHA256').update(h).sign(readFileSync(`${APP}/keys/private.key`), 'base64url')}` }
export default {
  name: 'E-Fashion', gateway: 'stripe', cwd: APP, command: ['node', 'start.cjs'], webhookPath: '/stripe-webhook',
  events: ['payment_intent.succeeded'],
  env: () => ({ NODE_ENV: 'production', MONGODB_URI: 'mongodb://127.0.0.1:27017/app', ACCESS_TOKEN_PRIVATE_KEY: 'keys/private.key', ACCESS_TOKEN_PUBLIC_KEY: 'keys/public.key', REFRESH_TOKEN_PRIVATE_KEY: 'keys/private.key', REFRESH_TOKEN_PUBLIC_KEY: 'keys/public.key', ACCESS_TOKEN_EXP: '600s', REFRESH_TOKEN_EXP: '30d', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', ENCRYPTION_KEY: 'x'.repeat(32), STRIPE_PUBLIC_KEY: 'pk_test_x', STRIPE_PRIVATE_KEY: 'sk_test_wholeco', STRIPE_ENDPOINT_SECRET: 'whsec_wholeco_test', EMAIL_SENDER: 'a@example.com', EMAIL_SENDER_PASSWORD: 'x' }),
  notTried: { last_item: 'the app does not check stock when selling', cancels_first: 'a customer cannot cancel an order', two_tabs: 'the project has no pages of its own', edits_cart: 'the project has no pages of its own', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    const { db, id } = await mongo(), p = id(); users[app] = []
    await db.collection('products').insertOne({ _id: p, title: 'P', description: 'd', price: 100, stock: 100, gender: 1, imagesURL: [], tags: [] })
    for (let i = 0; i < 2; i++) {
      const u = id(), cart = id(), address = id(), b = new Browser(app); users[app].push(u)
      await db.collection('carts').insertOne({ _id: cart, totalQuantity: 1, items: [{ _id: id(), product: p, quantity: 1, size: 'M', color: 'c' }] })
      await db.collection('addresses').insertOne({ _id: address, longitude: 1, latitude: 1, isPrimary: true })
      await db.collection('users').insertOne({ _id: u, email: `${u}@example.com`, password: 'x', fullName: 'A', phoneNumber: '1', provider: 'LOCAL', cart, address, banned: false, isVerified: true })
      const r = await insist(() => b.go('/api/order/create-payment-intent?type=cart', { headers: { authorization: `Bearer ${token(String(u))}` }, json: {} })), secret = JSON.stringify(r.body).match(/pi_\w+_secret_\w+/)?.[0]
      if (!secret) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      await pay(secret)
    }
    await settled()
  },
  // The app answers the event first and makes the order after, so give it a moment.
  settle: () => new Promise(r => setTimeout(r, 500)),
  // An order does not say which payment made it, so a customer's orders are counted against the one thing they bought.
  orders: async ({ app }) => { const all = await (await mongo()).db.collection('orders').find({ user: { $in: users[app] } }).toArray(); return users[app].map(u => { const mine = all.filter(o => String(o.user) === String(u)); return { ref: String(u), total: 10300, status: mine.length ? 'paid' : 'pending', fulfilled: mine.length } }) },
}
