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
  const line = String(r.body).split('\n').find(l => l.startsWith('1:{')), body = line && JSON.parse(line.slice(2))
  return body?.success ? { ...r, ok: true, body: body.data } : { ...r, ok: false, body: body ?? r.body }
}
export default {
  name: 'saas-boilerplate', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/health', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded'],
  prices: { price_credits1000: { currency: 'usd', unit_amount: 1000 } },
  env: ({ app }) => ({ NODE_ENV: 'production', BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: app, NEXT_PUBLIC_APP_URL: app, TRUST_PROXY: 'none', STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', STRIPE_PRICE_CREDITS_1000: 'price_credits1000' }),
  notTried: { last_item: 'credits do not run out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', two_tabs: 'a second click within a minute gets the same session, and a later one is a new purchase', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    orgs[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), o = uid(), token = uid(), b = new Browser(app); orgs[app].push(o)
      await sql(`insert into "user"(id,name,email,email_verified,onboarding_completed) values('${u}','A','${u}@example.com',true,true); insert into organization(id,name,slug) values('${o}','W','${o}'); insert into organization_member(id,user_id,organization_id,role) values('${u}','${u}','${o}','owner'); insert into session(id,user_id,token,expires_at,active_organization_id) values('${u}','${u}','${token}',now()+interval '1 day','${o}')`)
      b.jar['better-auth.session_token'] = encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)
      const r = await insist(() => call(b, app, 'startPackCheckoutAction', { orgId: o, packId: 'credits-1000' }))
      if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 400)); continue } // the customer gives up, unpaid
      await pay(r.body.href)
    }
    await settled()
  },
  // A purchase is the credit line the app writes for a session; there is no order row before that.
  orders: async ({ app }) => (await rows(`select o.id, count(l.id)::int n, coalesce(array_agg(l.reference_id) filter (where l.id is not null), '{}') s from organization o left join ai_credit_ledger l on l.organization_id=o.id and l.reason='credit_pack' where o.id in (${orgs[app].map(i => `'${i}'`)}) group by o.id`)).map(x => ({ ref: x.id, ...(x.n && { payment: x.s }), total: 1000, status: x.n ? 'paid' : 'pending', fulfilled: x.n })),
}
