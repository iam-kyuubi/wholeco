import { APP, Browser, insist, must, rows, uid } from '../../help.mjs'
const spaces = {}
export default {
  name: 'team-inbox', gateway: 'stripe', cwd: APP, command: ['node', 'src/index.js'], workers: 2, health: '/api/config', webhookPath: '/stripe/webhook',
  events: ['checkout.session.completed', 'customer.subscription.created', 'customer.subscription.updated', 'customer.subscription.deleted', 'customer.subscription.paused', 'customer.subscription.resumed'],
  prices: { price_seat: { currency: 'eur', unit_amount: 2900, recurring: { interval: 'month' } } },
  // TRIAL_DAYS=0: only a subscription opens the workspace, so what is paid can be told from what is free.
  env: ({ app }) => ({ NODE_ENV: 'production', APP_URL: app, JWT_SECRET: 'j'.repeat(48), ENCRYPTION_KEY: Buffer.alloc(32).toString('base64'), SUPERADMIN_PASSWORD: 'operator-password-1', STRIPE_PRICE_ID: 'price_seat', TRIAL_DAYS: '0' }),
  notTried: { last_item: 'nothing sold here runs out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    spaces[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`
      const { token } = must(await b.go('/api/auth/signup', { json: { company: 'Shop', name: 'Owner', email, password: 'long-password-1' } }), 'sign up').body
      const headers = { authorization: `Bearer ${token}` }
      spaces[app].push((await rows(`select workspace_id id from users where email='${email}'`))[0].id)
      const open = () => insist(() => b.go('/api/billing/checkout', { json: {}, headers }))
      const r = await open(); if (!r.ok) continue // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await pay(r.body.url); if (again?.ok) await pay(again.body.url)
    }
    await settled()
  },
  // The same statuses accessState() in src/billing.js lets in.
  orders: async ({ app }) => (await rows(`select id, subscription_status s from workspaces where id in (${spaces[app]})`)).map(w => ({ ref: String(w.id), total: 2900, status: ['active', 'trialing', 'past_due'].includes(w.s) ? 'paid' : w.s ? 'cancelled' : 'pending' })),
}
