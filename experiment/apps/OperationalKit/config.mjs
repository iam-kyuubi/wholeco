import { APP, authJs, Browser, insist, must, NEXT, rows, sql, uid } from '../../help.mjs'
const orgs = {}, SECRET = 's'.repeat(44)
export default {
  name: 'OperationalKit', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/auth/signin', webhookPath: '/api/stripe/webhook',
  events: ['customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: { price_pro: { currency: 'usd', unit_amount: 2900, recurring: { interval: 'month' } } },
  env: ({ app }) => ({ NODE_ENV: 'production', AUTH_SECRET: SECRET, AUTH_TRUST_HOST: 'true', NEXT_PUBLIC_APP_URL: app, STRIPE_PRO_PRICE_ID: 'price_pro' }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    orgs[app] = []
    for (let i = 0; i < 2; i++) {
      // Sign-in is by GitHub or Google only: the user row is what the Prisma adapter would write, the cookie is Auth.js's own.
      const u = uid(), b = new Browser(app)
      await sql(`insert into "User"(id,name,email,"updatedAt") values('${u}','Owner','${u}@example.com',now())`)
      await authJs(b, { sub: u, name: 'Owner', email: `${u}@example.com` }, SECRET)
      const org = must(await b.go('/api/orgs', { json: { name: `Org ${u.slice(0, 8)}` } }), 'create organization').body
      orgs[app].push(org.id)
      const open = () => insist(() => b.go('/api/stripe/checkout', { json: { orgSlug: org.slug, plan: 'PRO' } }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // isOrgPro() in src/lib/limits.ts: a subscription row with status "active".
  orders: async ({ app }) => (await rows(`select o.id, count(s.id) n, count(s.id) filter (where s.status='active') live from "Organization" o left join "Subscription" s on s."organizationId"=o.id where o.id in (${orgs[app].map(i => `'${i}'`)}) group by o.id`)).map(o => ({ ref: o.id, total: 2900, status: o.live ? 'paid' : o.n ? 'cancelled' : 'pending' })),
}
