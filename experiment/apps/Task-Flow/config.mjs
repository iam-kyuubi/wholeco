import { APP, Browser, insist, must, rows, uid } from '../../help.mjs'
const spaces = {}
export default {
  name: 'Task-Flow', gateway: 'stripe', cwd: `${APP}/apps/api`, command: ['node', 'dist/server.js'], workers: 2, health: '/health', webhookPath: '/api/v1/billing/webhook',
  events: ['checkout.session.completed', 'invoice.payment_succeeded', 'invoice.payment_failed', 'customer.subscription.updated', 'customer.subscription.deleted'],
  prices: { price_pro: { currency: 'usd', unit_amount: 900, recurring: { interval: 'month' } } },
  // One proxy in front, as in the app's production default, so each customer has an own address for its rate limiter.
  env: ({ app }) => ({ DIRECT_URL: process.env.DATABASE_URL, JWT_SECRET: 'a'.repeat(40), JWT_REFRESH_SECRET: 'b'.repeat(40), STRIPE_PRICE_ID: 'price_pro', CLIENT_URL: app, TRUST_PROXY: '1', REDIS_HOST: '127.0.0.1', LOG_LEVEL: 'warn' }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    spaces[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), id = uid(), headers = { 'x-forwarded-for': `10.${[0, 0, 0].map(() => Math.random() * 250 | 0).join('.')}` }
      const { workspace } = must(await b.go('/api/v1/auth/register', { headers, json: { name: 'Owner', email: `${id}@example.com`, password: 'Long-password-1', workspaceName: `Team ${id.slice(0, 8)}` } }), 'register').body
      spaces[app].push(workspace.id)
      const open = () => insist(() => b.go('/api/v1/billing/checkout', { headers, json: { workspaceId: workspace.id } }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // Limits are lifted when Workspace.plan is PRO.
  orders: async ({ app }) => (await rows(`select id, plan from "Workspace" where id in (${spaces[app].map(i => `'${i}'`)})`)).map(w => ({ ref: w.id, total: 900, status: w.plan === 'PRO' ? 'paid' : 'pending' })),
}
