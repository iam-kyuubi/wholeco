import { APP, Browser, insist, rows, sql, uid } from '../../help.mjs'
import { createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import http from 'node:http'
const stores = {}, SECRET = 'x'.repeat(40)
// Object storage and search are not on the path of a subscription; the app only needs them to answer when it starts.
for (const port of [4566, 7700]) http.createServer((q, r) => { q.resume(); r.setHeader('content-type', port === 7700 ? 'application/json' : 'application/xml'); r.end(port === 7700 ? '{}' : '') }).on('error', () => {}).listen(port, '127.0.0.1').unref()
const sleep = ms => new Promise(ok => setTimeout(ok, ms))
export default {
  // One at a time: the app's queue is in Redis, and two copies of it would take each other's events.
  name: 'multitenant-ecommerce', gateway: 'stripe', cwd: APP, command: ['node', 'dist/src/main.js'], workers: 1, health: '/api/csrf-token', webhookPath: '/api/v1/webhooks/stripe',
  events: ['checkout.session.completed', 'checkout.session.expired', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed'],
  prices: { price_pro: { currency: 'usd', unit_amount: 2900, recurring: { interval: 'month', interval_count: 1 } } },
  env: ({ app }) => ({
    NODE_ENV: 'development', PORT: new URL(app).port, BASE_URL: app, BETTER_AUTH_URL: app, BETTER_AUTH_SECRET: SECRET, TRUSTED_ORIGINS: app, SWAGGER_USERNAME: 'd', SWAGGER_PASSWORD: 'd', REDIS_URL: 'redis://127.0.0.1:6379', RESEND_API_KEY: 're_test', MAIL_FROM: 'a@example.com', TYPESAFE_API_KEY: 'test', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x', GITHUB_CLIENT_ID: 'x', GITHUB_CLIENT_SECRET: 'x', AWS_REGION: 'us-east-1', AWS_ACCESS_KEY_ID: 'test', AWS_SECRET_ACCESS_KEY: 'test', AWS_S3_BUCKET_NAME: 'ecommerce', AWS_ENDPOINT: 'http://127.0.0.1:4566', MEILI_MASTER_KEY: 'x', STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', STRIPE_CONNECT_WEBHOOK_SECRET: 'whsec_wholeco_connect', STRIPE_CONNECT_ONBOARDING_RETURN_URL: app, STRIPE_CONNECT_ONBOARDING_REFRESH_URL: app, STRIPE_CHECKOUT_SUCCESS_URL: app, STRIPE_CHECKOUT_CANCEL_URL: app, STRIPE_TIMEOUT_MS: '10000', STRIPE_MAX_NETWORK_RETRIES: '2',
  }),
  notTried: { last_item: 'a plan does not run out', cancels_first: 'there is no order to cancel before paying', edits_cart: 'there is no cart', two_tabs: 'a second attempt gets the same Checkout Session, and another plan is refused while one is pending', refunds: 'the app cannot refund a subscription' },
  async story({ app, pay, settled }) {
    stores[app] = []
    const Redis = createRequire(`${APP}/package.json`)('ioredis'), redis = new (Redis.default ?? Redis)('redis://127.0.0.1:6379')
    const plan = uid(), price = uid()
    // The plan an administrator publishes before any store can subscribe.
    await sql(`delete from billing_webhook_events; delete from subscriptions; delete from subscription_checkout_attempts; delete from billing_customers; delete from plan_prices; delete from plans; insert into plans(id,name,code,limits,stripe_product_id,provisioning_status,is_active) values('${plan}','Pro','pro','{"products":10}','prod_pro','ready',true); insert into plan_prices(id,plan_id,amount,currency,interval,stripe_price_id,is_active) values('${price}','${plan}',2900,'usd','month','price_pro',true)`)
    for (let i = 0; i < 2; i++) {
      const u = uid(), org = uid(), store = uid(), token = uid().replaceAll('-', ''), b = new Browser(app); stores[app].push(store)
      const email = `${u}@example.com`, at = new Date(), until = new Date(Date.now() + 86400000)
      await sql(`insert into "user"(id,name,email,email_verified,role) values('${u}','A','${email}',true,'user'); insert into organization(id,name,slug,created_at) values('${org}','S','${org}',now()); insert into store(id,organization_id,owner_id,name,slug) values('${store}','${org}','${u}','S','${store}'); insert into member(id,organization_id,user_id,role,created_at) values('${u}','${org}','${u}','owner',now())`)
      // Sessions of this app live in Redis, so one is written there the way its sign-in writes it.
      await redis.set(token, JSON.stringify({ session: { id: uid(), userId: u, token, expiresAt: until, createdAt: at, updatedAt: at }, user: { id: u, name: 'A', email, emailVerified: true, role: 'user', banned: false, isActive: true, createdAt: at, updatedAt: at } }), 'EX', 86400)
      b.jar['mte.session_token'] = encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)
      const csrf = (await b.go('/api/csrf-token')).body.csrfToken
      const key = uid()
      const r = await insist(() => b.go('/api/v1/subscriptions/checkout', { json: { planPriceId: price, successUrl: `${app}/api/csrf-token?checkout=success`, cancelUrl: `${app}/api/csrf-token?checkout=cancel` }, headers: { 'x-csrf-token': csrf, 'idempotency-key': key, origin: app } }))
      if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 400)); continue } // the customer gives up, unpaid
      await pay((r.body.data ?? r.body).url)
    }
    redis.disconnect()
    await settled()
  },
  // Events are handled by a queue after they are answered, and a failed one is tried again after 30 seconds.
  async settle() {
    for (let i = 0; i < 300; i++) {
      await sleep(250)
      if (!Number(await sql(`select count(*) from billing_webhook_events where status not in ('completed','dead_letter')`))) return
    }
  },
  // A store may create products and take orders only while its subscription is active or trialing
  // (subscriptions/domain/plan-limit.ts, checkout/services/checkout-eligibility.service.ts).
  orders: async ({ app }) => (await rows(`select s.id, x.status, x.stripe_subscription_id sub from store s left join lateral (select status, stripe_subscription_id from subscriptions where store_id=s.id order by (status in ('active','trialing')) desc, created_at desc limit 1) x on true where s.id in (${stores[app].map(i => `'${i}'`)})`)).map(x => ({ ref: x.id, ...(x.sub && { payment: x.sub }), total: 2900, status: ['active', 'trialing'].includes(x.status) ? 'paid' : 'pending' })),
}
