import { APP, Browser, insist, must, rows, sql, uid } from '../../help.mjs'
const ids = {}
export default {
  name: 'kitchenasty', gateway: 'stripe', cwd: APP + '/packages/server', command: ['node', 'dist/index.js'], health: '/api/health', webhookPath: '/api/payments/webhook',
  events: ['checkout.session.completed', 'payment_intent.succeeded'],
  env: ({ app }) => ({ NODE_ENV: 'production', JWT_SECRET: 'x'.repeat(40), PUBLIC_URL: app }),
  async story({ app, does, pay, settled }) {
    const b = new Browser(app); ids[app] = [uid(), uid()]
    for (const id of ids[app]) await sql(`insert into orders(id,"orderNumber","locationId","orderType",subtotal,total,"guestEmail","updatedAt") values('${id}','${id}','l','PICKUP',20,20,'a@example.com',now())`)
    // Items need a menu; the hosted page charges line items, so this pays through the shop's own card form instead.
    for (const id of ids[app]) {
      const open = () => insist(() => b.go('/api/payments/create-intent', { json: { orderId: id } }))
      const tabs = [await open()]; if (id === ids[app][0] && does('two_tabs')) tabs.push(await open())
      for (const r of tabs) if (r.ok) await pay(r.body.data.clientSecret)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, status, total from orders where id in (${ids[app].map(i => `'${i}'`)})`)).map(o => ({ ref: o.id, total: Math.round(o.total * 100), status: o.status === 'PENDING' ? 'pending' : o.status === 'CANCELLED' ? 'cancelled' : 'paid' })),
}
