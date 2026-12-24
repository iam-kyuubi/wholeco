import { APP, Browser, insist, rows, uid } from '../../help.mjs'
const names = {}, KEY = 'x'.repeat(40)
export default {
  name: 'cod-to-card', gateway: 'stripe', cwd: APP, command: ['node', 'src/server.js'], workers: 2, health: '/health', webhookPath: '/payments/stripe/webhook',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.expired', 'charge.refunded'],
  env: ({ app }) => ({ NODE_ENV: 'production', ADMIN_API_KEY: KEY, STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', PUBLIC_URL: app, ORDER_RATE_LIMIT: '1000', RUN_MIGRATIONS: 'false' }),
  notTried: { last_item: 'the app does not track stock', cancels_first: 'a customer cannot cancel an order; only the shop owner can', edits_cart: 'there is no cart', two_tabs: 'every order gets one checkout session and there is no route to open another' },
  async story({ app, pay, accepted, settled }) {
    names[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), customer_name = uid(); names[app].push(customer_name)
      const r = await insist(() => b.go('/orders', { json: { customer_name, customer_phone: '+40 700 000 000', delivery_address: '1 Test Street', payment_method: 'card', items: [{ name: 'Item', quantity: i + 1, unit_price_minor: 2500 }] } }))
      if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      await pay(r.body.checkout_url)
    }
    await settled()
    // The first customer sends the goods back, and the shop owner refunds through the app.
    const [o] = await rows(`select o.id, o.amount_minor a, p.status from orders o join payments p on p.order_id=o.id where o.customer_name='${names[app][0]}' order by o.id desc limit 1`)
    if (o?.status !== 'paid') return
    const owner = new Browser(app)
    const r = await insist(() => owner.go(`/payments/${o.id}/refund`, { json: {}, headers: { authorization: `Bearer ${KEY}` } }))
    if (r.ok) accepted(o.id, Number(o.a)); else console.error(r.status, JSON.stringify(r.body).slice(0, 300))
    await settled()
  },
  orders: async ({ app }) => (await rows(`select o.id, o.amount_minor a, p.status, p.provider_session_id s from orders o join payments p on p.order_id=o.id where o.customer_name in (${names[app].map(n => `'${n}'`)})`)).map(o => ({ ref: String(o.id), payment: o.s ?? undefined, total: Number(o.a), refunded: o.status === 'refunded' ? Number(o.a) : 0, status: o.status === 'paid' ? 'paid' : o.status === 'refunded' ? 'returned' : 'pending' })),
}
