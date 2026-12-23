import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const DIR = 'food-ordering-backend', made = {}, address = { email: 'a@example.com', name: 'A', addressLine1: '1', city: 'c' }
export default {
  name: 'food-ordering', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'dist/index.js'], health: '/health', webhookPath: '/api/order/checkout/webhook',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ MONGODB_URI: 'mongodb://127.0.0.1:27017/app', JWT_SECRET_KEY: 'secret', FRONTEND_URL: app }),
  notTried: { last_item: 'the app does not track stock', cancels_first: 'a customer cannot cancel an order', two_tabs: 'each checkout is its own order', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    const { db, id } = await mongo(DIR), user = id(), shop = id(), dish = id(); made[app] = { user, prices: 0 }
    await db.collection('users').insertOne({ _id: user, email: `${user}@example.com`, password: 'x' })
    await db.collection('restaurants').insertOne({ _id: shop, user, restaurantName: 'R', city: 'c', country: 'c', deliveryPrice: 300, estimatedDeliveryTime: 1, cuisines: ['x'], menuItems: [{ _id: dish, name: 'D', price: 1000 }], imageUrl: 'x', lastUpdated: new Date() })
    const b = new Browser(app), headers = { authorization: `Bearer ${jwt({ userId: String(user) }, 'secret')}` }
    const open = quantity => insist(() => b.go('/api/order/checkout/create-checkout-session', { headers, json: { cartItems: [{ menuItemId: String(dish), name: 'D', quantity: String(quantity) }], deliveryDetails: address, restaurantId: String(shop) } }))
    for (let i = 0; i < 2; i++) {
      const r = await open(1); if (!r.ok) continue // the customer gives up, unpaid
      if (!i && does('edits_cart')) await open(2) // looks at a bigger order in another tab, then pays the first one
      await pay(r.body.url)
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo(DIR)).db.collection('orders').find({ user: made[app].user }).toArray()).map(o => ({ ref: String(o._id), total: o.totalAmount, status: o.status === 'placed' ? 'pending' : 'paid' })),
}
