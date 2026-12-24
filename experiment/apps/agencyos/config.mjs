import { APP, Browser, insist, jwt, rows, sql, uid } from '../../help.mjs'
const invoices = {}, SECRET = 'x'.repeat(40)
export default {
  name: 'agencyos', gateway: 'stripe', cwd: `${APP}/agencyos/apps/api`, command: ['node', 'dist/src/main.js'], workers: 2, health: '/api/v1/health', webhookPath: '/api/v1/billing/webhooks/stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'payment_intent.payment_failed'],
  env: ({ app }) => ({ NODE_ENV: 'production', API_PORT: new URL(app).port, WEB_URL: app, JWT_ACCESS_SECRET: SECRET, JWT_REFRESH_SECRET: SECRET, COOKIE_SECURE: 'true', STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test' }),
  notTried: { last_item: 'an invoice does not run out', cancels_first: 'a client cannot void an invoice; only the agency can', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    invoices[app] = []
    const org = uid()
    await sql(`insert into "Organization"(id,name,slug,"updatedAt") values('${org}','Agency','${org}',now())`)
    for (let i = 0; i < 2; i++) {
      const u = uid(), c = uid(), inv = uid(), b = new Browser(app); invoices[app].push(inv)
      // What the agency set up before anyone paid: a client, their login, and a sent invoice.
      await sql(`insert into "User"(id,email,name,"passwordHash","updatedAt") values('${u}','${u}@example.com','A','x',now()); insert into "Client"(id,"organizationId",name,"updatedAt") values('${c}','${org}','C',now()); insert into "Membership"(id,"organizationId","userId",role,"clientId") values('${u}','${org}','${u}','CLIENT','${c}'); insert into "Invoice"(id,"organizationId","clientId",number,status,currency,subtotal,"taxAmount",total,"dueDate","updatedAt") values('${inv}','${org}','${c}','INV-${i + 1}','SENT','USD',100,0,100,now()+interval '7 days',now())`)
      const headers = { authorization: `Bearer ${jwt({ sub: u, type: 'access' }, SECRET)}`, 'x-organization-id': org }
      const open = () => insist(() => b.go(`/api/v1/billing/invoices/${inv}/checkout`, { json: {}, headers }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      const url = x => (x.body.data ?? x.body).checkoutUrl
      await pay(url(r)); if (again?.ok) await pay(url(again))
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select i.id, i.total, i.status, i."stripeSessionId" s, coalesce((select json_agg(p."providerPaymentId") from "Payment" p where p."invoiceId"=i.id), '[]') p from "Invoice" i where i.id in (${invoices[app].map(i => `'${i}'`)})`)).map(o => ({ ref: o.id, payment: [o.s, ...o.p].filter(Boolean), total: Math.round(o.total * 100), status: o.status === 'PAID' ? 'paid' : 'pending' })),
}
