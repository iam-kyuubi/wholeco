import { APP, Browser, insist, jwt, rows, sql, uid } from '../../help.mjs'
import net from 'node:net'
const users = {}, SECRET = 'x'.repeat(64)
// The rate limiters keep their counts in Redis, which all runs here share and no real day of one shop would.
const flush = () => new Promise((ok, no) => { const c = net.connect(6379, '127.0.0.1', () => c.write('FLUSHALL\r\n')); c.once('data', () => { c.end(); ok() }); c.once('error', no) })
export default {
  name: 'FinTrack', gateway: 'stripe', cwd: `${APP}/apps/api`, command: ['node', 'dist/server.js'], workers: 2, health: '/api-docs.json', webhookPath: '/api/donations/webhook',
  events: ['checkout.session.completed', 'checkout.session.expired'],
  env: ({ app }) => ({ NODE_ENV: 'production', HOST: '127.0.0.1', REDIS_URL: 'redis://127.0.0.1:6379', DIRECT_URL: process.env.DATABASE_URL, ACCESS_TOKEN_SECRET: SECRET, CSRF_SECRET: SECRET, API_KEY_ENCRYPTION_SECRET: SECRET, TELEGRAM_BOT_TOKEN: '1:x', BOT_API_SECRET: SECRET, GOOGLE_CLIENT_ID: 'x', FRONTEND_URL: app, STRIPE_DONATION_AMOUNT: '300', STRIPE_DONATION_SUCCESS_URL: `${app}/api/donations/leaderboard`, STRIPE_DONATION_CANCEL_URL: `${app}/api/donations/leaderboard`, STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test' }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    await flush(); users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), s = uid(), b = new Browser(app); users[app].push(u)
      await sql(`insert into "User"(id,name,email,"isVerified",updated_at) values('${u}','A','${u}@example.com',true,now()); insert into "Session"("sessionId","tokenHash","familyId","expiresAt","updatedAt","userId") values('${s}','${s}','${s}',now()+interval '1 day',now(),'${u}')`)
      const headers = { authorization: `Bearer ${jwt({ id: u, email: `${u}@example.com`, telegram_id: null, role: 'USER', isVerified: true, sessionId: s }, SECRET)}` }
      const open = () => insist(() => b.go('/api/donations/checkout-session', { json: {}, headers }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.checkoutUrl); if (again?.ok) await pay(again.body.checkoutUrl)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select d.id, d."stripeCheckoutSessionId" s, d.amount, d.status, u."donationStatus" g from "DonationPayment" d join "User" u on u.id=d."userId" where d."userId" in (${users[app].map(i => `'${i}'`)})`)).map(o => ({ ref: o.id, payment: o.s, total: o.amount ?? 300, status: o.status === 'SUCCEEDED' && o.g === 'ACTIVE' ? 'paid' : 'pending' })),
}
