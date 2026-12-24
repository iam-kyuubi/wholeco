import { APP, Browser, insist, jwt, NEXT, rows, sql, uid } from '../../help.mjs'
const orgs = {}, SECRET = 'x'.repeat(40)
export default {
  name: 'TenantCore-SaaS', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: { price_pro: { currency: 'eur', unit_amount: 2900, recurring: { interval: 'month', interval_count: 1 } } },
  env: ({ app }) => ({ NODE_ENV: 'production', AUTH_SECRET: SECRET, NEXT_PUBLIC_APP_URL: app, STRIPE_PRICE_PRO: 'price_pro' }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    orgs[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), o = uid(), b = new Browser(app); orgs[app].push(o)
      await sql(`insert into "User"(id,email,"passwordHash") values('${u}','${u}@example.com','x'); insert into "Organization"(id,name,slug) values('${o}','W','${o}'); insert into "Membership"(id,role,"userId","organizationId") values('${u}','OWNER','${u}','${o}'); insert into "Subscription"(id,"organizationId",plan,status,"updatedAt") values('${u}','${o}','FREE','ACTIVE',now())`)
      b.jar.rd_session = jwt({ userId: u }, SECRET)
      // The billing page's own "Upgrade to Pro" button: the action id is read from the page, then called as the browser calls it.
      const open = () => insist(async () => {
        const page = await b.go(`/dashboard/${o}/billing`)
        const form = String(page.body).split('<form').find(f => f.includes('Upgrade to Pro'))?.split('</form>')[0]
        const id = form?.replaceAll('&quot;', '"').match(/"id":"([0-9a-f]+)"/)?.[1]
        if (!id) return { ok: false, status: page.status, body: String(form ?? page.body).slice(0, 600) }
        const r = await fetch(`${app}/dashboard/${o}/billing`, { method: 'POST', redirect: 'manual', body: JSON.stringify([o, 'PRO']), headers: { 'next-action': id, 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: app, cookie: `rd_session=${b.jar.rd_session}` } })
        const to = r.headers.get('x-action-redirect')?.split(';')[0] ?? r.headers.get('location')
        return { ok: !!to?.includes('/pay/'), status: r.status, location: to, body: (await r.text()).slice(0, 600) }
      })
      const r = await open(); if (!r.ok) { console.error(r.status, r.location, String(r.body).slice(0, 600)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.location); if (again?.ok) await pay(again.location)
    }
    await settled()
  },
  // The paid plan is what allows more projects, whatever the status says (src/app/actions/org.ts, isWithinLimit).
  orders: async ({ app }) => (await rows(`select "organizationId" id, plan, "stripeSubscriptionId" sub from "Subscription" where "organizationId" in (${orgs[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 2900, status: x.plan === 'FREE' ? 'pending' : 'paid' })),
}
