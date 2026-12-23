import { APP, Browser, insist, must, rows, uid } from '../../help.mjs'
const buyers = {}
export default {
  name: 'ai-clipping-generator', gateway: 'stripe', cwd: APP, command: ['node', 'node_modules/next/dist/bin/next', 'start'], health: '/api/auth/csrf', webhookPath: '/api/webhook/stripe',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ NODE_ENV: 'production', NEXTAUTH_URL: app, WEBHOOK_URL: app, NEXTAUTH_SECRET: 'x'.repeat(32), GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x' }),
  async story({ app, pay, settled }) {
    buyers[app] = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), apiKey = 'k' + uid(); buyers[app].push(apiKey)
      const { csrfToken } = (await b.go('/api/auth/csrf')).body
      await b.go('/api/auth/callback/credentials', { form: { csrfToken, apiKey, json: 'true' } })
      const r = must(await insist(() => b.go('/api/checkout', { json: { planId: 'default' } })), 'checkout')
      await pay(r.body.url)
    }
    await settled()
  },
  // The account's credit balance is the only record of a purchase. One purchase is 50 credits for 9.00.
  orders: async ({ app }) => (await rows(`select id, credits from "User" where "customApiKey" in (${buyers[app].map(k => `'${k}'`)})`)).map(u => ({ ref: u.id, total: 900, status: u.credits > 0 ? 'paid' : 'pending', fulfilled: u.credits / 50 })),
}
