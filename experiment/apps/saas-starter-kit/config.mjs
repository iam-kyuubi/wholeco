import { APP, Browser, insist, must, NEXT, rows, uid } from '../../help.mjs'
const orgs = {}
export default {
  name: 'saas-starter-kit', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/login', webhookPath: '/api/billing/webhook',
  events: ['checkout.session.completed', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: { price_pro: { currency: 'usd', unit_amount: 1900, recurring: { interval: 'month' } } },
  env: ({ app }) => ({ NODE_ENV: 'production', JWT_ACCESS_SECRET: 'j'.repeat(64), STRIPE_PRICE_ID: 'price_pro', NEXT_PUBLIC_APP_URL: app }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    orgs[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`
      must(await b.go('/api/auth/signup', { json: { name: 'Owner', email, password: 'long-password-1', organizationName: `Org ${email.slice(0, 8)}` } }), 'sign up')
      orgs[app].push(must(await b.go('/api/organization'), 'organization').body.organization.id)
      const open = () => insist(() => b.go('/api/billing/checkout', { method: 'POST' }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // The billing page shows the plan as active for ACTIVE or TRIALING.
  orders: async ({ app }) => (await rows(`select id, "subscriptionStatus"::text s from "Organization" where id in (${orgs[app].map(i => `'${i}'`)})`)).map(o => ({ ref: o.id, total: 1900, status: ['ACTIVE', 'TRIALING'].includes(o.s) ? 'paid' : o.s === 'NONE' ? 'pending' : 'cancelled' })),
}
