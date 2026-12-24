import { APP, Browser, insist, must, rows, sql, uid } from '../../help.mjs'
const users = {}
export default {
  name: 'fullstack-ecommerce-app', gateway: 'stripe', cwd: APP, command: ['node', 'server.js'], workers: 2, health: '/health/db', webhookPath: '/payments/webhook',
  events: ['checkout.session.completed'],
  // The app always asks for an encrypted connection; the address says the local database has none.
  env: ({ app }) => ({ NODE_ENV: 'production', DATABASE_URL: `${process.env.DATABASE_URL}?sslmode=disable`, JWT_SECRET: 'x'.repeat(40), CLIENT_ORIGIN: app }),
  notTried: { cancels_first: 'there is no order to cancel before paying', refunds: 'the app cannot refund' },
  async story({ app, pay, does, stock, settled }) {
    const last = does('last_item'), waiting = []; users[app] = []; if (last) stock(1)
    const [{ id: product }] = await rows(`select nextval('products_id_seq') id`)
    await sql(`insert into products(id,name,description,price,inventory_quantity) values(${product},'P','d',100,${last ? 1 : 100})`)
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`
      const u = must(await b.go('/auth/register', { json: { email, password: 'password123' } }), 'register').body.user.id; users[app].push(u)
      const headers = { authorization: `Bearer ${must(await b.go('/auth/login', { json: { email, password: 'password123' } }), 'login').body.token}` }
      must(await insist(() => b.go(`/cart/${u}/items`, { headers, json: { productId: product, quantity: 1 } })), 'cart')
      const open = () => insist(() => b.go(`/payments/checkout-session/${u}`, { headers, json: {} }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      if (!i && does('edits_cart')) await insist(() => b.go(`/cart/${u}/items/${product}`, { method: 'PUT', headers, json: { quantity: 3 } }))
      const finish = async () => { await pay(r.body.url); if (again?.ok) await pay(again.body.url) }
      if (last) waiting.push(finish); else await finish()
    }
    for (const f of waiting) await f()
    await settled()
  },
  // Orders do not say which payment they came from, so they are counted per customer, who buys once.
  orders: async ({ app }) => (await rows(`select user_id u, count(*) filter (where status='paid') n, coalesce(sum(total) filter (where status='paid'),0) paid, sum(total) every from orders where user_id in (${users[app].join(',')}) group by user_id`)).map(o => ({ ref: String(o.u), total: Math.round((o.n > 0 ? o.paid : o.every) * 100), status: o.n > 0 ? 'paid' : 'pending', fulfilled: Number(o.n) })),
}
