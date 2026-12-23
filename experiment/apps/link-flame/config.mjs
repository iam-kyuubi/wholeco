import { APP, authJs, Browser, insist, must, NEXT, rows, sql, uid } from '../../help.mjs'
import { createHmac } from 'node:crypto'
const guests = {}, SECRET = 'x'.repeat(40)
// The page gets this token from the app when it opens.
const csrf = b => { const t = 'a'.repeat(64), until = Date.now() + 8e7; b.jar.csrf_token = `${t}:${until}:${createHmac('sha256', SECRET).update(`${t}:${until}`).digest('hex')}`; return { 'x-csrf-token': t } }
export default {
  name: 'link-flame', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/auth/csrf', webhookPath: '/api/webhook',
  events: ['checkout.session.completed', 'checkout.session.expired'],
  env: ({ app }) => ({ NODE_ENV: 'production', NEXTAUTH_SECRET: SECRET, AUTH_SECRET: SECRET, NEXTAUTH_URL: app, NEXT_PUBLIC_APP_URL: app, RATE_LIMIT_STRICT_MAX_REQUESTS: '1000', DIRECT_URL: process.env.DATABASE_URL }),
  notTried: { cancels_first: 'a customer cannot cancel an order', two_tabs: 'each checkout is its own order' },
  async story({ app, pay, does, stock, accepted, settled }) {
    const p = uid(), admin = uid(), last = does('last_item'), waiting = [], n = last ? 1 : 2; guests[app] = []; if (last) stock(1)
    await sql(`insert into "Product"(id,title,price,image,inventory,"updatedAt") values('${p}','P',100,'https://images.unsplash.com/x',${last ? 1 : 100},now()); insert into "User"(id,email,role,"updatedAt") values('${admin}','${admin}@example.com','ADMIN',now())`)
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), g = `guest_${uid()}`; guests[app].push(g); b.jar.guest_session_id = g
      await sql(`insert into "CartItem"(id,"userId","productId",quantity,"updatedAt") values('${g}','${g}','${p}',${n},now())`)
      const r = await insist(() => b.go('/api/checkout', { headers: csrf(b), json: { email: 'a@example.com', firstName: 'A', lastName: 'B' } })); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      if (!i && does('edits_cart')) await sql(`update "CartItem" set quantity=5 where id='${g}'`)
      const [o] = await rows(`select "stripeSessionId" s from "Order" where "userId"='${g}' order by "createdAt" desc limit 1`), finish = () => pay(o.s)
      if (last) waiting.push(finish); else await finish()
    }
    for (const f of waiting) await f()
    await settled()
    if (last) return
    // The first customer sends one of the two back, and the shop's admin refunds it.
    const [o] = await rows(`select o.id, i.id item, o.status from "Order" o join "OrderItem" i on i."orderId"=o.id where o."userId"='${guests[app][0]}'`); if (o?.status !== 'paid') return
    const a = new Browser(app); await authJs(a, { sub: admin, id: admin, role: 'ADMIN', email: `${admin}@example.com`, tokenVersion: 0 }, SECRET)
    const r = await insist(() => a.go(`/api/orders/${o.id}/refund`, { headers: csrf(a), json: { items: [{ orderItemId: o.item, quantity: 1 }] } }))
    if (r.ok) accepted(o.id, Math.round((r.body.refundedAmount ?? r.body.data.refundedAmount) * 100)); else console.error(r.status, JSON.stringify(r.body).slice(0, 300))
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, "stripeSessionId" s, amount, status, "refundAmount" r from "Order" where "userId" in (${guests[app].map(g => `'${g}'`)})`)).map(o => ({ ref: o.id, payment: o.s, total: Math.round(o.amount * 100), refunded: Math.round((o.r ?? 0) * 100), status: /^(paid|partially_refunded)$/.test(o.status) ? 'paid' : o.status === 'refunded' ? 'returned' : 'pending' })),
}
