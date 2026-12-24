import { APP, Browser, insist, NEXT, rows, sql, uid } from '../../help.mjs'
const users = {}
export default {
  name: 'Micro-SaaS-Starter-Kit', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/pricing', webhookPath: '/api/webhooks/stripe',
  events: ['checkout.session.completed', 'invoice.payment_succeeded', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: { price_pro: { currency: 'usd', unit_amount: 2900, recurring: { interval: 'month', interval_count: 1 } } },
  env: ({ app }) => ({ NODE_ENV: 'production', NEXTAUTH_SECRET: 'x'.repeat(40), NEXTAUTH_URL: app, NEXT_PUBLIC_APP_URL: app, STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', STRIPE_PRICE_ID_BASIC: 'price_basic', STRIPE_PRICE_ID_PRO: 'price_pro' }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), token = uid(), b = new Browser(app); users[app].push(u)
      // Sign-in is by Google or GitHub only, so the session row it would leave is written directly.
      await sql(`insert into "User"(id,email,name,"updatedAt") values('${u}','${u}@example.com','A',now()); insert into "Session"(id,"sessionToken","userId",expires) values('${uid()}','${token}','${u}',now()+interval '1 day')`)
      b.jar['next-auth.session-token'] = token
      const open = () => insist(() => b.go('/api/stripe/create-checkout-session', { json: { priceId: 'price_pro' }, headers: { origin: app } }))
      const r = await open(); if (!r.ok || !r.body?.url) { console.error(r.status, JSON.stringify(r.body).slice(0, 400)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // Paid access is a price of a paid plan and a period that has not ended (lib/subscription.ts).
  orders: async ({ app }) => (await rows(`select id, "stripePriceId" price, "stripeSubscriptionId" sub, ("stripeCurrentPeriodEnd" is not null and "stripeCurrentPeriodEnd" + interval '1 day' > now() at time zone 'utc') live from "User" where id in (${users[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 2900, status: x.price && [true, 't'].includes(x.live) ? 'paid' : 'pending' })),
}
