import { APP, Browser, insist, must, sql, uid } from '../../help.mjs'
const users = {}
export default {
  name: 'app', gateway: 'stripe', cwd: `${APP}/backend`, command: ['node', 'dist/main.js'], health: '/health', webhookPath: '/payments/webhook',
  events: ['payment_intent.succeeded', 'payment_intent.payment_failed'],
  env: () => ({ NODE_ENV: 'production', JWT_SECRET: 'secret', JWT_REFRESH_SECRET: 'secret2' }),
  // The storefront's checkout page is a mock-up, so a buyer goes through the shop's API: order, payment intent, pay, confirm.
  notTried: { refunds: 'the app cannot refund', edits_cart: 'an order keeps the items it was created with', cancels_first: 'the API cannot cancel an order', two_tabs: 'no page takes a payment', last_item: 'no page places an order' },
  async story({ app, pay, settled }) {
    const p = uid(); users[app] = []
    await sql(`insert into "Product"(id,slug,name,price,"stockCount","updatedAt") values('${p}','${p}','P',100,100,now())`)
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app)
      const me = must(await b.go('/auth/signup', { json: { name: 'Buyer', email: `${uid()}@example.com`, password: 'Passw0rd!x9' } }), 'sign-up').body.data
      users[app].push(me.user.id)
      const auth = { authorization: `Bearer ${me.access_token}` }
      const order = await insist(() => b.go('/orders', { json: { items: [{ productId: p, quantity: 1 }] }, headers: auth }))
      if (!order.ok) continue // the buyer gives up, unpaid
      const intent = await insist(() => b.go(`/payments/create-intent/${order.body.data.id}`, { method: 'POST', headers: auth }))
      if (!intent.ok) continue
      const { clientSecret, paymentIntentId } = intent.body.data
      await pay(clientSecret, { returned: () => b.go(`/payments/confirm/${paymentIntentId}`, { method: 'POST', headers: auth }) })
    }
    await settled()
  },
  orders: async ({ app }) => JSON.parse(await sql(`select coalesce(json_agg(t),'[]') from (select id as ref, round(total*100)::int as total, case "paymentStatus" when 'PAID' then 'paid' else lower("paymentStatus"::text) end as status from "Order" where "userId" in (${users[app].map(u => `'${u}'`)})) t`)),
}
