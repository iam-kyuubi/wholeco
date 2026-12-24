import { APP, Browser, insist, NEXT, rows, sql, uid } from '../../help.mjs'
const users = {}
export default {
  name: 'distill', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/pricing', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed', 'customer.subscription.updated', 'customer.subscription.deleted'],
  // What the app's own "stripe:sync" script provisions (lib/pricing.ts).
  prices: { price_pro: { currency: 'usd', unit_amount: 1900, recurring: { interval: 'month', interval_count: 1 }, lookup_key: 'distill_pro_monthly' } },
  env: ({ app }) => ({ NODE_ENV: 'production', NEXTAUTH_SECRET: 'x'.repeat(40), NEXTAUTH_URL: app, NEXT_PUBLIC_APP_URL: app, STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test' }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), token = uid(), b = new Browser(app); users[app].push(u)
      // Sign-in is by GitHub only, so the session row it would leave is written directly.
      await sql(`insert into "User"(id,email,name) values('${u}','${u}@example.com','A'); insert into "Session"(id,"sessionToken","userId",expires) values('${uid()}','${token}','${u}',now()+interval '1 day')`)
      b.jar['next-auth.session-token'] = token
      const open = () => insist(() => b.go('/api/stripe/checkout', { json: { plan: 'pro' }, headers: { origin: app } }))
      const r = await open(); if (!r.ok || !r.body?.url) { console.error(r.status, JSON.stringify(r.body).slice(0, 400)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // The plan column sets the monthly limit (lib/pricing.ts getPlan, used by lib/usage.ts).
  orders: async ({ app }) => (await rows(`select id, plan, "stripeSubscriptionId" sub from "User" where id in (${users[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 1900, status: x.plan === 'free' ? 'pending' : 'paid' })),
}
