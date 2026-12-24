import { APP, Browser, insist, sql, uid } from '../../help.mjs'
const users = {}
export default {
  name: 'pathfinder', gateway: 'stripe', cwd: APP, command: ['node', '--import', new URL('./lookup.mjs', import.meta.url).href, 'node_modules/next/dist/bin/next', 'start'], webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed'], prices: { price_course: { unit_amount: 14900, currency: 'usd' } },
  env: ({ app }) => ({ NODE_ENV: 'production', NEXTAUTH_URL: app, NEXTAUTH_SECRET: 'secret', NEXT_PUBLIC_APP_URL: app }),
  notTried: { refunds: 'the app cannot refund', edits_cart: 'there is no cart', cancels_first: 'there is no order to cancel', last_item: 'a course does not run out' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), token = uid(), b = new Browser(app); users[app].push(u)
      await sql(`insert into "User"(id,email) values('${u}','${u}@example.com'); insert into "Session"(id,"sessionToken","userId",expires) values('${uid()}','${token}','${u}',now()+interval '1 day')`)
      b.jar['next-auth.session-token'] = token
      const open = () => insist(() => b.go('/api/stripe/checkout', { json: { courseId: 'ship-ai-saas' } }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // A buyer with no purchase has an unpaid order; the app keeps one purchase per buyer and course.
  orders: async ({ app }) => Promise.all(users[app].map(async u => ({ ref: u, total: 14900, status: +await sql(`select count(*) from "Purchase" where "userId"='${u}'`) ? 'paid' : 'pending' }))),
}
