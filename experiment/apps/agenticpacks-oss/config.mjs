import { APP, Browser, insist, nextAuth, NEXT, rows, uid } from '../../help.mjs'
const users = {}
export default {
  name: 'agenticpacks-oss', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed', 'invoice.payment_succeeded', 'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted'],
  env: ({ app }) => ({ NODE_ENV: 'production', AUTH_SECRET: 'x'.repeat(40), AUTH_URL: app, STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', STRIPE_APP_ID: 'agenticpacks-oss' }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`, password = 'Passw0rd!x'; users[app].push(email)
      await insist(() => b.go('/api/auth/register', { json: { name: 'Ann', email, password }, headers: { origin: app } }))
      await nextAuth(b, { email, password })
      const open = () => insist(() => b.go('/api/stripe/checkout', { json: { planId: 'pro' }, headers: { origin: app } }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 400)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.data.url); if (again?.ok) await pay(again.body.data.url)
    }
    await settled()
  },
  // Pro credits are spent only while the plan is pro and the subscription is not past due (services/stripe/subscription.ts).
  orders: async ({ app }) => (await rows(`select id, email, plan, "subscriptionStatus" status, "stripeSubscriptionId" sub from "User" where email in (${users[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 1900, status: x.plan === 'pro' && x.status === 'ACTIVE' ? 'paid' : 'pending' })),
}
