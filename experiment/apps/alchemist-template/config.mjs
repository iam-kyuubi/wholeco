import { APP, Browser, insist, jwt, rows, sql, uid } from '../../help.mjs'
import { fileURLToPath } from 'node:url'
const orgs = {}, SECRET = 'x'.repeat(40)
// Deno ignores NODE_OPTIONS, so the same redirect of stripe.com is loaded with --preload.
const redirect = fileURLToPath(new URL('../../../src/redirect.mjs', import.meta.url))
export default {
  name: 'alchemist-template', gateway: 'stripe', cwd: APP, command: ['deno', 'run', '--preload', redirect, '--allow-all', 'main.ts'], helpers: true, workers: 2, health: '/api/billing/webhook', webhookPath: '/api/billing/webhook',
  events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'invoice.paid', 'charge.refunded'],
  prices: { price_month: { currency: 'usd', unit_amount: 2000, recurring: { interval: 'month', interval_count: 1 } } },
  env: ({ app }) => ({ NODE_ENV: 'production', APP_URL: app, WEB_APP_URL: app, JWT_SECRET: SECRET, SESSION_SECRET: SECRET, STRIPE_PRICE_MONTHLY: 'price_month', STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', JOBS_ENABLED: '0' }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    orgs[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), o = uid(), b = new Browser(app); orgs[app].push(o)
      await sql(`insert into organizations(id,name,slug) values('${o}','W','${o}'); insert into users(id,email,name,role,organization_id,email_verified) values('${u}','${u}@example.com','A','owner','${o}',true)`)
      b.jar.session_id = jwt({ sub: u, email: `${u}@example.com`, organizationId: o, role: 'owner', iat: Math.floor(Date.now() / 1000) }, SECRET)
      const open = () => insist(() => b.go('/api/billing/checkout', { json: { priceId: 'price_month' }, headers: { origin: app } }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 500)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // The organization's tier is the record of the paid plan (api/routes/billing/index.ts, plan-tier path).
  orders: async ({ app }) => (await rows(`select id, subscription_tier tier, stripe_subscription_id sub from organizations where id in (${orgs[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 2000, status: x.tier !== 'FREE' ? 'paid' : 'pending' })),
}
