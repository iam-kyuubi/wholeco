import { APP, Browser, insist, mongo, must, uid } from '../../help.mjs'
const DIR = 'backend', URL_ = 'mongodb://127.0.0.1:27017/hangry', users = {}
// The app keeps prices in dong and charges in dollars at its own fixed rate.
const cents = vnd => Math.max(1, Math.round(vnd / 24000 * 100))
export default {
  name: 'Software_Hangry', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'server.js'], workers: 2, health: '/api/food/list', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed', 'payment_intent.succeeded'],
  env: ({ app }) => ({ MONGO_URI: URL_, JWT_SECRET: 'x'.repeat(40), FRONTEND_URL: app, CLIENT_URL: app }),
  notTried: { last_item: 'food does not run out', two_tabs: 'each checkout is its own order', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    const { db, id } = await mongo(DIR, URL_), food = id(); users[app] = []
    await db.collection('foods').insertOne({ _id: food, name: 'P', description: 'd', price: 240000, image: 'x.png', category: 'c', active: true })
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app)
      const reg = must(await b.go('/api/user/register', { json: { name: 'A', email: `${uid()}@example.com`, password: 'password123' } }), 'register'), headers = { token: reg.body.token }
      const userId = JSON.parse(Buffer.from(reg.body.token.split('.')[1], 'base64url')).id; users[app].push(id(userId))
      const add = () => insist(() => b.go('/api/cart/add', { headers, json: { itemId: String(food) } }))
      await add()
      // The body the checkout page sends.
      const r = await insist(() => b.go('/api/order/place', { headers, json: { items: [{ foodId: String(food), name: 'P', price: 240000, quantity: 1 }], address: { street: '1 Test Street' }, deliveryType: 'driver', subTotal: 240000, deliveryFee: 20000, total: 260000, amount: 260000 } }))
      if (!r.body?.session_url) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const orderId = r.body.orderId
      // The page the customer lands on reports the outcome from the address bar.
      const verify = success => b.go('/api/order/verify', { json: { success, orderId } })
      if (!i && does('edits_cart')) await add()
      // Back from the payment page to the shop, then forward again and pay.
      if (!i && does('cancels_first')) await verify('false')
      await pay(r.body.session_url, { returned: () => verify('true') })
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo(DIR, URL_)).db.collection('orders').find({ userId: { $in: users[app] } }).toArray()).map(o => ({ ref: String(o._id), total: o.items.reduce((n, x) => n + cents(x.price) * x.quantity, 0) + cents(o.deliveryFee), status: o.payment ? 'paid' : 'pending' })),
}
