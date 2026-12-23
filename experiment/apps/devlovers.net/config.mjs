import { createHmac } from 'node:crypto'
import { APP, Browser, insist, jwt, must, rows, uid } from '../../help.mjs'
const placed = {}, S = '0123456789abcdef0123456789abcdef', item = '11111111-1111-4111-8111-111111111111'
const csrf = p => { const body = Buffer.from(JSON.stringify({ p, iat: Math.floor(Date.now() / 1000), exp: Math.floor(Date.now() / 1000) + 3600, n: 'x' })).toString('base64url'); return `${body}.${createHmac('sha256', S).update(body).digest('base64url')}` }
export default {
  // Its shop refuses test keys in production mode, so the production build runs with NODE_ENV=test.
  name: 'devlovers.net', gateway: 'stripe', cwd: `${APP}/frontend`, health: '/api/shop/catalog', webhookPath: '/api/shop/webhooks/stripe', workers: 2,
  command: ['node', '-e', "process.argv=[process.argv[0],'next','start','--hostname','127.0.0.1','--port',process.env.PORT];require(process.cwd()+'/node_modules/next/dist/bin/next')"],
  events: ['payment_intent.succeeded', 'payment_intent.payment_failed', 'payment_intent.canceled', 'charge.refunded', 'charge.refund.updated'],
  env: ({ app }) => ({ NODE_ENV: 'test', GMAIL_USER: 'x@example.com', GMAIL_APP_PASSWORD: 'x', EMAIL_FROM: 'x@example.com', NEXT_TELEMETRY_DISABLED: '1', APP_ENV: 'local', DATABASE_URL: '', DATABASE_URL_LOCAL: process.env.DATABASE_URL, AUTH_SECRET: S, SHOP_STATUS_TOKEN_SECRET: S, CSRF_SECRET: S, INTERNAL_SECRET: S, PAYMENTS_ENABLED: 'true', STRIPE_PAYMENTS_ENABLED: 'true', STRIPE_MODE: 'test', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_' + S, APP_ORIGIN: app, APP_URL: app, NEXT_PUBLIC_SITE_URL: app, SHOP_BASE_URL: app, RATE_LIMIT_DISABLED: '1', ENABLE_ADMIN_API: 'true', SHOP_TERMS_VERSION: 'terms-v1', SHOP_PRIVACY_VERSION: 'privacy-v1' }),
  async story({ app, pay, accepted, settled }) {
    const b = new Browser(app), headers = { origin: app }, items = [{ productId: item, quantity: 1 }]; placed[app] = []
    for (let i = 0; i < 2; i++) {
      const cart = must(await b.go('/api/shop/cart/rehydrate', { headers, json: { items } }), 'cart').body, key = uid()
      const ask = async () => { const r = await b.go('/api/shop/checkout', { headers: { ...headers, 'idempotency-key': key }, json: { items, paymentProvider: 'stripe', paymentMethod: 'stripe_card', pricingFingerprint: (cart.summary ?? cart.data?.summary)?.pricingFingerprint, legalConsent: { termsAccepted: true, privacyAccepted: true, termsVersion: 'terms-v1', privacyVersion: 'privacy-v1' } } }); return { ...r, ok: r.ok && !!r.body.clientSecret } }
      placed[app].push(key)
      const r = await insist(ask)
      if (!r.ok) continue // the customer gives up, unpaid
      await pay(r.body.clientSecret)
    }
    await settled()
    const [o] = await rows(`select id, total_amount_minor total from orders where idempotency_key='${placed[app][1]}' and payment_status='paid'`)
    if (!o) return
    const staff = new Browser(app); staff.jar.auth_session = jwt({ userId: 'admin', role: 'admin', email: 'staff@example.com' }, S)
    const r = await insist(() => staff.go(`/api/shop/admin/orders/${o.id}/refund`, { method: 'POST', headers: { ...headers, 'x-csrf-token': csrf('admin:orders:refund') } }))
    if ([401, 403].includes(r.status)) throw new Error('refund refused: ' + JSON.stringify(r.body))
    if (r.ok) accepted(o.id, o.total)
  },
  orders: async ({ app }) => (await rows(`select id, payment_intent_id pi, total_amount_minor total, payment_status, status from orders where idempotency_key in (${placed[app].map(k => `'${k}'`)})`)).map(o => ({ ref: o.id, payment: o.pi, total: o.total, status: o.payment_status === 'paid' && !/CANCEL/.test(o.status) ? 'paid' : o.payment_status === 'refunded' ? 'returned' : 'pending' })),
}
