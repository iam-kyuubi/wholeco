import { APP, Browser, insist, jwt, rows, sql, uid } from '../../help.mjs'
const orgs = {}, SECRET = 'x'.repeat(40)
export default {
  name: 'agencyos', gateway: 'stripe', cwd: `${APP}/agencyos/apps/api`, command: ['node', 'dist/src/main.js'], workers: 2, health: '/api/v1/health', webhookPath: '/api/v1/billing/webhooks/stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'payment_intent.payment_failed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: { price_starter: { currency: 'usd', unit_amount: 4900, recurring: { interval: 'month', interval_count: 1 } } },
  env: ({ app }) => ({ NODE_ENV: 'production', API_PORT: new URL(app).port, WEB_URL: app, JWT_ACCESS_SECRET: SECRET, JWT_REFRESH_SECRET: SECRET, COOKIE_SECURE: 'true', STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', STRIPE_PRICE_ID: 'price_starter' }),
  notTried: { last_item: 'a subscription does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    orgs[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), o = uid(), b = new Browser(app); orgs[app].push(o)
      // The same rows registration writes for an owner.
      await sql(`insert into "User"(id,email,name,"passwordHash","updatedAt") values('${u}','${u}@example.com','A','x',now()); insert into "Organization"(id,name,slug,"updatedAt") values('${o}','Agency','${o}',now()); insert into "Membership"(id,"organizationId","userId",role) values('${u}','${o}','${u}','OWNER'); insert into "Subscription"(id,"organizationId",plan,status,"seatLimit","updatedAt") values('${u}','${o}','starter','TRIALING',10,now())`)
      const headers = { authorization: `Bearer ${jwt({ sub: u, type: 'access' }, SECRET)}`, 'x-organization-id': o }
      const open = () => insist(() => b.go('/api/v1/billing/subscription/checkout', { json: {}, headers }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      const url = x => (x.body.data ?? x.body).checkoutUrl
      await pay(url(r)); if (again?.ok) await pay(url(again))
    }
    await settled()
  },
  // Nothing in the app is closed to an organization without a paid subscription; the row's status is its only record of one.
  orders: async ({ app }) => (await rows(`select "organizationId" id, status, "stripeSubscriptionId" sub from "Subscription" where "organizationId" in (${orgs[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 4900, status: x.status === 'ACTIVE' ? 'paid' : 'pending' })),
}
