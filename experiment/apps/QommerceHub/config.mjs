import { APP, Browser, insist, jwt, mailbox, must, rows, sql, uid } from '../../help.mjs'
const DIR = 'backend', tenants = {}, SECRET = 'x'.repeat(40)
mailbox()
export default {
  name: 'QommerceHub', gateway: 'stripe', cwd: `${APP}/${DIR}`, command: ['node', 'server.js'], health: '/health', webhookPath: '/api/payments/webhook',
  events: ['payment_intent.succeeded', 'payment_intent.payment_failed'],
  env: () => ({ DATABASE_URL: '', DB_HOST: '127.0.0.1', DB_PORT: '5432', DB_USER: 'postgres', DB_PASSWORD: 'postgres', DB_NAME: 'app', JWT_SECRET: SECRET, SMTP_HOST: '127.0.0.1', SMTP_PORT: '2525', SMTP_USER: 'x', SMTP_PASS: 'x' }),
  notTried: { last_item: 'stock is taken when the order is created, under a row lock', edits_cart: 'an order is fixed once created', refunds: 'no page of the app offers a refund' },
  async story({ app, pay, does, settled }) {
    const email = `${uid()}@example.com`
    // The signup route cannot be used on a fresh database: the first migration requires columns it never writes.
    const tenant = Number((await sql(`insert into tenants(name,email,password,password_hash,store_name,role) values('Shop','${email}','x','x','Shop','owner') returning id`)).split('\n')[0]); tenants[app] = tenant
    const staff = new Browser(app), headers = { authorization: `Bearer ${jwt({ tenantId: tenant, email, role: 'owner' }, SECRET)}` }
    const post = async (path, json) => must(await insist(() => staff.go(path, { headers, json })), path).body
    const item = await post('/api/inventory', { name: 'Mug', sku: uid().slice(0, 20), quantity: 100, price: 25 })
    const item_id = item.id ?? item.item.id
    const status = (order, value) => insist(() => staff.go(`/api/orders/${order}/status`, { method: 'PUT', headers, json: { status: value } }))
    for (let i = 0; i < 2; i++) {
      const buyer = `${uid()}@example.com`, c = await post('/api/customers', { name: 'Buyer', email: buyer })
      const o = await post('/api/orders', { customer_id: c.id ?? c.customer.id, items: [{ inventory_id: item_id, quantity: 1, price: 25 }] })
      // The shop's Orders page: Process Payment, confirm the card, then mark the order as processing.
      const open = () => insist(() => staff.go('/api/payments/create-intent', { headers, json: { amount: 25, orderId: o.id, customerEmail: buyer } }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      if (!i && does('cancels_first')) await status(o.id, 'cancelled')
      const finish = x => pay(x.body.clientSecret, { returned: async () => {
        const s = await staff.go(`/api/payments/status/${x.body.paymentIntentId}`, { headers })
        if (s.body?.status === 'succeeded') await status(o.id, 'processing')
      } })
      await finish(r); if (again?.ok) await finish(again)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, total_amount, status from orders where tenant_id=${tenants[app]}`)).map(o => ({ ref: String(o.id), total: Math.round(o.total_amount * 100), status: /^(processing|completed)$/.test(o.status) ? 'paid' : 'pending' })),
}
