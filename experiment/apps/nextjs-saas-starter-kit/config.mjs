import { APP, Browser, insist, NEXT, rows, sql, uid } from '../../help.mjs'
import { createHmac } from 'node:crypto'
const users = {}, SECRET = 'x'.repeat(40)
export default {
  name: 'openstarterkit', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/auth/ok', webhookPath: '/api/webhooks/stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'charge.refunded'],
  prices: { price_life: { currency: 'usd', unit_amount: 9900 } },
  env: ({ app }) => ({ NODE_ENV: 'production', AUTH_SECRET: SECRET, NEXT_PUBLIC_APP_URL: app }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund by itself' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), token = uid(), b = new Browser(app); users[app].push(u)
      await sql(`insert into "User"(id,name,email,"updatedAt") values('${u}','A','${u}@example.com',now()); insert into "Session"(id,"userId",token,"expiresAt","updatedAt") values('${u}','${u}','${token}',now()+interval '1 day',now())`)
      b.jar['better-auth.session_token'] = encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)
      const open = () => insist(() => b.go('/api/checkout', { json: { priceId: 'price_life' } }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select u.id, count(p.id) n, count(p.id) filter (where p.status='COMPLETED') live from "User" u left join "Purchase" p on p."userId"=u.id where u.id in (${users[app].map(i => `'${i}'`)}) group by u.id`)).map(o => ({ ref: o.id, total: 9900, status: o.live ? 'paid' : o.n ? 'returned' : 'pending' })),
}
