import { APP, Browser, insist, NEXT, rows, sql, uid } from '../../help.mjs'
import { createHmac } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
const users = {}, SECRET = 'x'.repeat(40)
// The "Become a solver" button calls a server action. Its id is written by the build.
const action = name => {
  const dir = `${APP}/web/.next`
  if (existsSync(`${dir}/static`)) for (const f of readdirSync(`${dir}/static`, { recursive: true })) {
    if (!String(f).endsWith('.js')) continue
    const found = readFileSync(`${dir}/static/${f}`, 'utf8').match(new RegExp(`\\("([0-9a-f]{30,})",[^()]{0,120}"${name}"\\)`))
    if (found) return found[1]
  }
  const all = JSON.parse(readFileSync(`${dir}/server/server-reference-manifest.json`, 'utf8')).node
  const id = Object.keys(all).find(i => all[i].exportedName === name)
  if (!id) throw new Error(`no server action ${name}`)
  return id
}
export default {
  name: 'solveit', gateway: 'stripe', cwd: `${APP}/web`, command: NEXT, helpers: true, workers: 2, health: '/', webhookPath: '/api/webhooks/stripe/platform',
  events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: { price_solver: { currency: 'usd', unit_amount: 1000, recurring: { interval: 'month', interval_count: 1 } }, price_plus: { currency: 'usd', unit_amount: 2500, recurring: { interval: 'month', interval_count: 1 } } },
  env: ({ app }) => ({ NODE_ENV: 'production', AUTH_SECRET: SECRET, BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: app, AUTH_GITHUB_ID: 'x', AUTH_GITHUB_SECRET: 'x', AUTH_GOOGLE_ID: 'x', AUTH_GOOGLE_SECRET: 'x', NEXTAUTH_URL: app, STRIPE_SOLVER_PRICE_ID: 'price_solver', STRIPE_SOLVER_PLUS_PRICE_ID: 'price_plus', STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_wholeco_connect', GMAIL_APP_PASSWORD: 'x', GMAIL_APP_EMAIL: 'a@example.com', GO_API_URL: 'http://127.0.0.1:1', PRODUCTION_URL: app, Turn_Token_ID: 'x', Turn_API_Token: 'x', REDIS_URL: 'redis://127.0.0.1:6379', TURNSTILE_SECRET_KEY: 'x', STRIPE_TEST_MODE: 'true', NEXT_PORT: new URL(app).port }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = crypto.randomUUID(), token = uid(), b = new Browser(app); users[app].push(u)
      // Signing up asks for a captcha and a mailed link, so the rows they leave are written directly (lib/auth.ts).
      await sql(`insert into users(id,name,email,email_verified) values('${u}','A','${u}@example.com',true); insert into subscription("userId",tier) values('${u}','POSTER'); insert into session(user_id,token,expires_at,created_at,updated_at) values('${u}','${token}',now()+interval '5 hours',now(),now())`)
      const cookie = `better-auth.session_token=${encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)}`
      const open = () => insist(async () => {
        const r = await fetch(`${app}/`, { method: 'POST', redirect: 'manual', body: JSON.stringify(['SOLVER']), headers: { 'next-action': action('createStripeCheckoutSession'), 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: app, referer: `${app}/`, cookie } })
        const to = r.headers.get('x-action-redirect')?.split(';')[0] ?? r.headers.get('location')
        return { ok: !!to?.includes('/pay/'), status: r.status, location: to, body: (await r.text()).slice(0, 600) }
      })
      const r = await open(); if (!r.ok) { console.error(r.status, r.location, r.body); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.location); if (again?.ok) await pay(again.location)
    }
    await settled()
  },
  // The role is what lets a user take tasks as a paying solver (webhooks/stripe/platform/route.ts).
  orders: async ({ app }) => (await rows(`select u.id, u.role, s.stripe_subscription_id sub from users u join subscription s on s."userId"=u.id where u.id in (${users[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 1000, status: x.role === 'SOLVER' ? 'paid' : 'pending' })),
}
