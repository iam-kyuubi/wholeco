import { APP, Browser, insist, jwt, mongo } from '../../help.mjs'
const URL_ = 'mongodb://127.0.0.1:27018/app?directConnection=true', users = {}, SECRET = 'x'.repeat(40)
const address = { fullName: 'Test Customer', phone: '01000000000', country: 'Egypt', city: 'Cairo', address: '1 Test Street', postalCode: '11564' }
export default {
  name: 'e-commerce-backend', gateway: 'stripe', cwd: APP, command: ['node', 'server.js'], workers: 2, health: '/health', webhookPath: '/payment/webhook',
  events: ['payment_intent.succeeded', 'payment_intent.payment_failed'],
  env: () => ({ NODE_ENV: 'production', MONGO_URI: URL_, JWT_SECRET: SECRET, OTP_SECRET: SECRET, CLOUDINARY_CLOUD_NAME: 'x', CLOUDINARY_API_KEY: 'x', CLOUDINARY_API_SECRET: 'x' }),
  notTried: { edits_cart: 'an order is fixed once placed; a changed cart makes a new order', refunds: 'the app cannot refund' },
  async story({ app, pay, does, stock, settled }) {
    const { db, id } = await mongo('.', URL_), product = id(), last = does('last_item'); users[app] = []; if (last) stock(1)
    await db.collection('products').insertOne({ _id: product, name: 'Test product', description: 'A test product', price: 100, stock: last ? 1 : 100, sold: 0, imageCover: 'https://example.com/x.jpg', images: [], category: id(), isActive: true })
    const waiting = []
    for (let i = 0; i < 2; i++) {
      const u = id(), token = jwt({ _id: String(u) }, SECRET), b = new Browser(app), headers = { authorization: `Bearer ${token}` }; users[app].push(u)
      await db.collection('users').insertOne({ _id: u, username: 'A', email: `${u}@example.com`, password: 'x', role: 'customer', tokens: [token] })
      const add = await insist(() => b.go('/carts/items', { headers, json: { productId: String(product), quantity: 1 } }))
      if (!add.ok) { console.error(add.status, JSON.stringify(add.body).slice(0, 300)); continue } // sold out
      const o = await insist(() => b.go('/orders', { headers, json: { shippingAddress: address, paymentMethod: 'stripe' } }))
      if (!o.ok) { console.error(o.status, JSON.stringify(o.body).slice(0, 300)); continue }
      const order = o.body.data._id, open = () => insist(() => b.go('/payment/create-payment-intent', { headers, json: { orderId: order } }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      // The customer cancels the order from their orders page while the payment form is still open.
      if (!i && does('cancels_first')) await insist(() => b.go(`/orders/my/${order}/cancel`, { method: 'PATCH', headers }))
      const finish = async () => { await pay(r.body.data.clientSecret); if (again?.ok && again.body.data.paymentIntentId !== r.body.data.paymentIntentId) await pay(again.body.data.clientSecret) }
      if (last) waiting.push(finish); else await finish()
    }
    for (const f of waiting) await f()
    await settled()
  },
  orders: async ({ app }) => (await (await mongo('.', URL_)).db.collection('orders').find({ user: { $in: users[app] } }).toArray()).map(o => ({ ref: String(o._id), payment: o.transactionId, total: Math.round(o.totalPrice * 100), status: o.paymentStatus === 'paid' && !['cancelled', 'returned'].includes(o.status) ? 'paid' : 'pending' })),
}
