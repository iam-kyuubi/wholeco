import { APP, authJs, Browser, insist, NEXT, rows, sql, uid } from '../../help.mjs'
const DIR = 'apps/web', users = {}, SECRET = 'x'.repeat(40)
export default {
  name: 'refhired', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: NEXT, helpers: true, workers: 2, health: '/api/auth/csrf', webhookPath: '/api/webhook',
  events: ['checkout.session.completed'], prices: { price_stars: { currency: 'usd', unit_amount: 500 } },
  env: ({ app }) => ({ NODE_ENV: 'production', AUTH_SECRET: SECRET, AUTH_URL: app, AUTH_TRUST_HOST: 'true', AUTH_RESEND_KEY: 're_x', RESEND_API_KEY: 're_x', AUTH_GOOGLE_ID: 'x', AUTH_GOOGLE_SECRET: 'x', POSTGRES_PRISMA_URL: process.env.DATABASE_URL, POSTGRES_URL_NON_POOLING: process.env.DATABASE_URL }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', two_tabs: 'buying twice adds stars twice, as it should', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), b = new Browser(app); users[app].push(u)
      await sql(`insert into "user"(id,email,user_name) values('${u}','${u}@example.com','${u}')`)
      await authJs(b, { sub: u, id: u, email: `${u}@example.com`, name: 'A', expires_at: 4e9 }, SECRET, DIR)
      const r = await insist(() => b.go('/api/stripe', { json: { planId: 'price_stars', quantity: 1, stars: 10 } })); if (!r.ok) continue // the customer gives up, unpaid
      await pay(JSON.parse(typeof r.body === 'string' ? r.body : JSON.stringify(r.body)).url)
    }
    await settled()
  },
  // There is no order table. What was bought is the number of stars on the account.
  orders: async ({ app }) => (await rows(`select id, stars from "user" where id in (${users[app].map(u => `'${u}'`)})`)).map(o => ({ ref: o.id, total: 500, status: o.stars ? 'paid' : 'pending', fulfilled: o.stars / 10 })),
}
