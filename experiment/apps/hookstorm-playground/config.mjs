import { APP, Browser, insist, rows, sql, uid } from '../../help.mjs'
const buyers = {}
export default {
  name: 'hookstorm-playground', gateway: 'stripe', cwd: APP, command: ['node', 'dist/main.js'], webhookPath: '/webhooks/stripe',
  events: ['payment_intent.succeeded', 'charge.refunded'],
  env: () => ({ HOOKSTORM: '0', EMAIL_API_URL: '' }),
  notTried: { two_tabs: 'each checkout is its own order', edits_cart: 'there is no cart', cancels_first: 'there is nothing to cancel: checkout pays at once', forged_events: 'the shop pays by itself at checkout' },
  async story({ app, does, stock, accepted, settled }) {
    const p = uid(), last = does('last_item'); buyers[app] = []; if (last) stock(1)
    await sql(`insert into products(id,name,price,stock) values('${p}','Ticket',1500,${last ? 1 : 100})`)
    const buy = async () => {
      const b = new Browser(app), email = `${uid()}@example.com`; buyers[app].push(email)
      const r = await insist(() => b.go('/checkout', { json: { productId: p, quantity: 1, email } }))
      if (!r.ok) console.error(r.status, JSON.stringify(r.body).slice(0, 300))
      return { b, r }
    }
    // Two people press Buy on the last ticket at the same moment.
    if (last) { await Promise.all([buy(), buy()]); return settled() }
    const first = await buy(); await buy(); await settled()
    if (!first.r.ok) return
    const x = await insist(() => first.b.go(`/orders/${first.r.body.id}/refund`, { json: {} }))
    if (x.ok) accepted(first.r.body.id, first.r.body.amount); else console.error(x.status, JSON.stringify(x.body).slice(0, 300))
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, amount, status, payment_intent_id p from orders where customer_email in (${buyers[app].map(e => `'${e}'`)})`)).map(o => ({ ref: o.id, payment: o.p, total: o.amount, status: o.status === 'paid' ? 'paid' : o.status === 'refunded' ? 'returned' : 'pending' })),
}
