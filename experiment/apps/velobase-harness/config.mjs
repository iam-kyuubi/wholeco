import { readFileSync } from 'node:fs'
import { APP, Browser, insist, must, rows } from '../../help.mjs'
let next = 0
const who = {}, S = '0123456789abcdef0123456789abcdef'
export default {
  name: 'velobase-harness', gateway: 'stripe', cwd: APP, command: ['node', '-e', "process.argv=[process.argv[0],'next','start','--hostname','127.0.0.1','--port',process.env.PORT];require(process.cwd()+'/node_modules/next/dist/bin/next')"], health: '/api/auth/csrf', webhookPath: '/api/webhooks/stripe', workers: 2,
  events: ['payment_intent.succeeded', 'payment_intent.payment_failed', 'checkout.session.completed', 'checkout.session.expired', 'charge.succeeded', 'charge.refunded'],
  env: ({ app }) => ({ NODE_ENV: 'production', AUTH_SECRET: S, AUTH_URL: app, APP_URL: app, COOKIE_SECURE: 'false', SKIP_ENV_VALIDATION: 'true', REDIS_HOST: '127.0.0.1', REDIS_PORT: '6379', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_x', OTEL_ENABLED: 'false', BILLING_TENANT_ID: 'default', BILLING_PROJECT_ID: 'default', REDIS_DB: '0' }),
  async story({ app, pay, accepted, settled }) {
    who[app] = []; let last
    const cookies = JSON.parse(readFileSync(APP + '/wholeco-cookies.json', 'utf8'))
    const visit = b => async (path, json) => { const r = await b.go('/api/trpc/' + path, { json: { json }, headers: { origin: app } }); return { ...r, d: r.body.result?.data?.json } }
    for (let i = 0; i < 2; i++) { // two customers
      const n = next++, b = new Browser(app), call = visit(b); who[app].push(`u${n + 1}`); b.jar['next-auth.session-token'] = cookies[n]
      const r = await insist(() => call('order.checkout', { productId: 'pack', successUrl: app + '/payment/success', cancelUrl: app + '/' })), { d } = r
      if (!r.ok) continue // the customer gives up, unpaid
      if (!d?.url) throw new Error('no checkout url: ' + JSON.stringify(d))
      // Its success page asks the server to confirm the payment.
      await pay(d.url, { returned: () => call('order.confirmPayment', { paymentId: d.paymentId }) })
      if (i) last = { call, d }
    }
    await settled()
    if (!last) return
    const r = await insist(() => last.call('order.refundPayment', { paymentId: last.d.paymentId })) // the second customer wants the money back
    if (r.ok) accepted((await rows(`select order_id id from payments where id='${last.d.paymentId}'`))[0].id, 2000)
  },
  orders: async ({ app }) => (await rows(`select o.id, o.amount, o.status, p.status pay from orders o left join payments p on p.order_id=o.id where o.user_id in (${who[app].map(u => `'${u}'`)})`)).map(o => ({ ref: o.id, total: o.amount, status: o.pay === 'REFUNDED' ? 'returned' : o.status === 'FULFILLED' ? 'fulfilled' : 'pending' })),
}
