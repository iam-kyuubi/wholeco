import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const DIR = 'backend', URL_ = 'mongodb://127.0.0.1:27017', SECRET = 'x'.repeat(40), users = {}
const db_ = () => mongo(DIR, URL_ + '/restro')
export default {
  name: 'Restaurant', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'build/src/index.js'], workers: 2, health: '/api/v1/restaurant', webhookPath: '/api/v1/webhook/stripe/confirm-order',
  events: ['checkout.session.completed', 'checkout.session.expired', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed'],
  env: ({ app }) => ({ NODE_ENV: 'production', DB_NAME: 'restro', MONGODB_CONNECTION_STRING: URL_, REDIS_URL: 'redis://127.0.0.1:6379', JWT_ACCESS_SECRET: SECRET, JWT_REFRESH_SECRET: SECRET, FRONTEND_URLS: app, EMAIL_USER: 'shop@example.com', EMAIL_PASSWORD: 'x', STRIPE_PUBLISHABLE_KEY: 'pk_test_x', STRIPE_WEBHOOK_ENDPOINT_SECRET: 'whsec_wholeco_test', SUPER_ADMIN_EMAIL: 'admin@example.com', SUPER_ADMIN_PASSWORD: 'x'.repeat(16) }),
  notTried: { last_item: 'the menu has no stock', cancels_first: 'a customer cannot cancel an order', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    const { db, id } = await db_(), shop = id(), item = id(); users[app] = []
    await db.collection('restaurants').insertOne({ _id: shop, name: 'R', isBlocked: false, usesDefaultTiming: true, weeklyTiming: [], holidays: [], usesDefaultFeatures: true })
    await db.collection('menus').insertOne({ _id: item, name: 'P', description: 'd', price: 100, imageUrl: 'https://example.com/x.png', restaurantId: shop, cuisineId: id(), isGlobal: false, isClosed: false, featured: false })
    for (let i = 0; i < 2; i++) {
      // A signed-in customer: the account and the session the app's sign-in would have made.
      const u = id(), sid = String(id()), b = new Browser(app); users[app].push(u)
      await db.collection('users').insertOne({ _id: u, name: 'A', email: `${u}@example.com`, role: 'user', isVerified: true, isBlocked: false })
      await db.collection('sessions').insertOne({ userId: u, userType: 'customer', role: 'user', sessionId: sid, deviceId: sid, deviceName: 'browser', isActive: true, revokedAt: null, lastActiveAt: new Date(), expiresAt: new Date(Date.now() + 864e5) })
      b.jar.jwtAccessToken = jwt({ userId: String(u), role: 'user', userType: 'customer', sessionId: sid }, SECRET)
      const added = await insist(() => b.go('/api/v1/cart', { json: { itemId: String(item), restaurantId: String(shop) } }))
      const [line] = await db.collection('carts').find({ userId: u }).toArray()
      if (!line) { console.error('cart', added.status, JSON.stringify(added.body).slice(0, 300)); continue }
      const open = async () => { const r = await insist(() => b.go('/api/v1/order/payment/checkout', { headers: { origin: app }, json: { restaurantId: String(shop) } })); if (!r.ok) console.error('checkout', r.status, JSON.stringify(r.body).slice(0, 300)); return r.body?.data?.stripePaymentUrl }
      const url = await open(); if (!url) continue // the customer gives up, unpaid
      const other = !i && does('two_tabs') ? await open() : undefined
      // The cart changes while the payment page is open, and the customer pays on the page already there.
      if (!i && does('edits_cart')) await insist(() => b.go(`/api/v1/cart/quantity/${line._id}`, { method: 'PATCH', json: { quantity: 3 } }))
      // The success page asks the app to check the payment.
      const finish = u_ => pay(u_, { returned: () => b.go(`/api/v1/order/payment/verify/${u_.match(/cs_test_[0-9a-f]+/)[0]}`) })
      await finish(url)
      // The second tab holds the same page unless the app made a new one.
      if (other && other !== url) await finish(other).catch(e => console.error(e.message))
    }
    await settled()
  },
  orders: async ({ app }) => (await (await db_()).db.collection('orders').find({ userId: { $in: users[app] } }).toArray()).map(o => ({ ref: String(o._id), payment: [o.stripeSessionId, o.stripePaymentIntentId].filter(Boolean), total: Math.round(o.totalAmount * 100), status: o.paymentStatus === 'paid' ? 'paid' : 'pending' })),
}
