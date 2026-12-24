import { APP, Browser, insist, NEXT, rows, sql, uid } from '../../help.mjs'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
const orgs = {}, SECRET = 'x'.repeat(40)
// The "Top up" button calls a server action. Its id is written by the build.
const action = name => {
  const all = JSON.parse(readFileSync(`${APP}/.next/server/server-reference-manifest.json`, 'utf8')).node
  const found = Object.keys(all).find(id => all[id].exportedName === name)
  if (!found) throw new Error(`no server action ${name}: ${JSON.stringify(all).slice(0, 600)}`)
  return found
}
const call = async (b, app, name, input) => {
  const r = await b.go('/en/settings/billing', { method: 'POST', body: JSON.stringify([input]), headers: { 'next-action': action(name), 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: app } })
  const line = String(r.body).split('\n').find(l => /^\w+:\{"success"/.test(l)), body = line && JSON.parse(line.slice(line.indexOf(':') + 1))
  return body?.success ? { ...r, ok: true, body: body.data } : { ...r, ok: false, body: body ?? r.body }
}
export default {
  name: 'saas-boilerplate', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/health', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'invoice.paid', 'invoice.payment_failed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.trial_will_end'],
  prices: { price_ent_m: { currency: 'usd', unit_amount: 9900, recurring: { interval: 'month', interval_count: 1 } } },
  env: ({ app }) => ({ NODE_ENV: 'production', BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: app, NEXT_PUBLIC_APP_URL: app, TRUST_PROXY: 'none', STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', STRIPE_PRICE_ENTERPRISE_MONTHLY: 'price_ent_m' }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    orgs[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), o = uid(), token = uid(), b = new Browser(app); orgs[app].push(o)
      await sql(`insert into "user"(id,name,email,email_verified,onboarding_completed) values('${u}','A','${u}@example.com',true,true); insert into organization(id,name,slug) values('${o}','W','${o}'); insert into organization_member(id,user_id,organization_id,role) values('${u}','${u}','${o}','owner'); insert into session(id,user_id,token,expires_at,active_organization_id) values('${u}','${u}','${token}',now()+interval '1 day','${o}')`)
      b.jar['better-auth.session_token'] = encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)
      const open = () => insist(() => call(b, app, 'startCheckoutAction', { orgId: o, planId: 'enterprise', interval: 'monthly' }))
      const r = await open()
      if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 1500)); continue } // the customer gives up, unpaid
      // A second tab, opened more than a minute later: the app keeps one session only within the same minute.
      let again
      if (!i && does('two_tabs')) { await new Promise(ok => setTimeout(ok, 61000)); again = await open() }
      await pay(r.body.href)
      if (again?.ok && again.body.href !== r.body.href) await pay(again.body.href)
    }
    await settled()
  },
  // The plan is given by the workspace's row while its status is live (plans.ts, isLiveStatus and effectivePlan).
  orders: async ({ app }) => (await rows(`select o.id, s.status, s.plan_id plan, s.stripe_subscription_id sub from organization o left join subscription s on s.organization_id=o.id where o.id in (${orgs[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 9900, status: x.sub && x.plan !== 'free' && ['active', 'trialing', 'past_due'].includes(x.status) ? 'paid' : 'pending' })),
}
