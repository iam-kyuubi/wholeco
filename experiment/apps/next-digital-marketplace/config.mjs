import { createHash } from 'node:crypto'
import { createRequire } from 'node:module'
import { APP, Browser, FENCE, insist, jwt, must } from '../../help.mjs'
const need = createRequire(APP + '/package.json'), url = 'mongodb://127.0.0.1:27017/app', buyers = {}
let db; const mongo = async () => { if (db) return db; const m = createRequire(need.resolve('@payloadcms/db-mongodb'))('mongoose'); const c = await m.createConnection(url).asPromise(); return db = { id: () => new m.Types.ObjectId(), at: n => c.db.collection(n) } }
const secret = createHash('sha256').update('x').digest('hex').slice(0, 32)
export default {
  // Its receipt email fails in the background after an order is marked paid. A host would restart the server; here it is only logged.
  name: 'next-digital-marketplace', gateway: 'stripe', cwd: APP, command: ['node', '--trace-exit', '--unhandled-rejections=warn', '--import', FENCE, 'dist/server.js'], webhookPath: '/api/webhooks/stripe',
  events: ['checkout.session.completed'], prices: { price_item: { unit_amount: 2000, currency: 'eur' }, price_fee: { unit_amount: 100, currency: 'eur' } },
  env: ({ app }) => ({ NODE_ENV: 'production', PAYLOAD_CONFIG_PATH: 'dist/payload.config.js', MONGODB_URL: url, PAYLOAD_SECRET: 'x', RESEND_API_KEY: 'x', STRIPE_PRODUCT_KEY: 'price_fee', NEXT_PUBLIC_SERVER_URL: app }),
  async story({ app, pay, settled }) {
    const m = await mongo(); buyers[app] = []
    for (let i = 0; i < 2; i++) {
      const user = m.id(), item = m.id(), photo = m.id(), now = new Date(), b = new Browser(app); buyers[app].push(user)
      await m.at('users').insertOne({ _id: user, email: `${user}@example.com`, role: 'user', _verified: true, products: [], product_files: [], loginAttempts: 0, createdAt: now, updatedAt: now })
      await m.at('media').insertOne({ _id: photo, user, filename: `${photo}.png`, mimeType: 'image/png', filesize: 1, width: 1, height: 1, createdAt: now, updatedAt: now })
      await m.at('products').insertOne({ _id: item, user, name: 'P', price: 20, category: 'ui_kits', priceId: 'price_item', stripeId: 'prod_x', images: [{ id: String(m.id()), image: photo }], approvedForSale: 'approved', createdAt: now, updatedAt: now })
      b.jar['payload-token'] = jwt({ id: String(user), collection: 'users', email: `${user}@example.com` }, secret)
      const ask = async () => { const r = await b.go('/api/trpc/payment.createSession', { json: { productIds: [String(item)] } }); const to = r.body?.result?.data?.url; return { ...r, ok: r.ok && !!to, to } }
      const r = await insist(ask)
      if (r.ok) await pay(r.to) // otherwise the customer gives up, unpaid
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo()).at('orders').find({ user: { $in: buyers[app].flatMap(u => [u, String(u)]) } }).toArray()).map(o => ({ ref: String(o._id), total: 2100, status: o._isPaid ? 'paid' : 'pending' })),
}
