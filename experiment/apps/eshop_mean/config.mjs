import { APP, Browser, insist, jwt, must, rows } from '../../help.mjs'
const placed = {}, x = Object.fromEntries(['CLOUDINARY_NAME', 'CLOUDINARY_KEY', 'CLOUDINARY_SECRET', 'GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'RECAPTCHA_SERVER_KEY', 'GEO_LOCATION_API_KEY', 'FE_STRIPE_PUBLISHABLE_KEY', 'FE_TINYMCE_API_KEY', 'FE_RECAPTCHA_CLIENT_KEY'].map(k => [k, 'x']))
const lang = { lang: 'en' }
export default {
  name: 'eshop_mean', gateway: 'stripe', cwd: APP, command: ['node', 'server/dist/main'], health: '/api/cart', webhookPath: '/api/payments/webhook',
  events: ['payment_intent.succeeded', 'charge.refunded'],
  env: ({ app }) => ({ ...x, NODE_ENV: 'production', STRIPE_SECRETKEY: 'sk_test_wholeco', SERVER_URL: app, ORIGIN: app, JWT_SECRET: 'secret', JWT_EXPIRATION: '1h', COOKIE_KEY: 'x', ADMIN_EMAILS: '', RESEND_API_KEY: '', EMAIL_FROM: 'a@example.com', RATE_LIMIT_PER_MINUTE: '10000', NG_ALLOWED_HOSTS: 'localhost' }),
  async story({ app, pay, accepted, settled }) {
    placed[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app)
      must(await b.go('/api/cart/add?id=11111111-1111-4111-8111-111111111111', { headers: lang }), 'cart')
      const r = await insist(() => b.go('/api/payments/intent', { headers: lang, json: { email: 'a@example.com', addresses: [{ line1: 'a', city: 'b', zip: '1', country: 'c' }] } }))
      if (!r.ok) continue // the customer gives up, unpaid
      const { body } = r
      placed[app].push(body.orderId)
      const back = () => b.go('/api/payments/complete', { headers: lang, json: { orderId: body.orderId } })
      await pay(body.clientSecret, { returned: back })
    }
    await settled()
    const admin = new Browser(app), id = placed[app][1]
    if (!id) return
    const back = await insist(() => admin.go(`/api/admin/orders/${id}/refund`, { json: { amount: 5 }, headers: { authorization: `Bearer ${jwt({ email: 'admin@example.com' }, 'secret')}` } }))
    if (back.ok) accepted(id, 500)
  },
  orders: async ({ app }) => (await rows(`select order_number, status, amount, amount_refunded from orders where order_number in (${placed[app].map(i => `'${i}'`)})`)).map(o => ({ ref: o.order_number, total: Math.round(o.amount * 100), refunded: Math.round((o.amount_refunded ?? 0) * 100), status: /PAID|SHIPPING|COMPLETED/.test(o.status) ? 'paid' : o.status === 'REFUNDED' ? 'returned' : 'pending' })),
}
