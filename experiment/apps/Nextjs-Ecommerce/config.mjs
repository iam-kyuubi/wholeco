import { APP, Browser, FENCE, insist, NEXT, rows, sql, uid } from '../../help.mjs'
const mails = {}, address = { line1: '1 St', line2: '', city: 'c', state: 'WA', postalCode: '12345', zip: '12345', country: 'US', firstName: 'A', lastName: 'B', address: '1 St', zipCode: '12345', name: 'A B' }
export default {
  name: 'Nextjs-Ecommerce', gateway: 'stripe', cwd: APP, command: [NEXT[0], '--import', FENCE, ...NEXT.slice(1)], helpers: true, workers: 2, health: '/api/auth/csrf',
  events: [], // the project says it has no webhook, its return page finishes the order
  env: ({ app }) => ({ NODE_ENV: 'production', NEXTAUTH_SECRET: 'x', NEXTAUTH_URL: app, NEXT_PUBLIC_APP_URL: app, RESEND_API_KEY: 're_x', EMAIL_FROM: 'a@example.com', GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x' }),
  notTried: { broken_events: 'the app has no webhook', cancels_first: 'no page offers to cancel an order', two_tabs: 'each checkout is its own order', refunds: 'the app cannot refund' },
  async story({ app, pay, does, stock, settled }) {
    const p = uid(), last = does('last_item'); mails[app] = []; if (last) stock(1)
    await sql(`insert into products(id,name,slug,price,status,"updatedAt") values('${p}','P','${p}',100,'PUBLISHED',now()); insert into inventory(id,quantity,available,"productId","updatedAt") values('${p}',100,${last ? 1 : 100},'${p}',now())`)
    const edits = does('edits_cart'), waiting = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), cart = uid(), email = `${uid()}@example.com`; mails[app].push(email); b.jar['cart-session'] = cart
      await sql(`insert into carts(id,"sessionId","updatedAt") values('${cart}','${cart}',now()); insert into cart_items(id,"cartId","productId",quantity,"updatedAt") values('${cart}','${cart}','${p}',1,now())`)
      const r = await insist(() => b.go('/api/door', { form: { items: JSON.stringify([{ productId: p, quantity: 1, price: 100 }]), shippingAddress: JSON.stringify(address), billingAddress: JSON.stringify(address), customerInfo: JSON.stringify({ email, firstName: 'A', lastName: 'B' }), shippingMethod: 'standard' } }))
      if (!r.ok) continue // the customer gives up, unpaid
      if (!i && edits) await sql(`update cart_items set quantity=2 where id='${cart}'`)
      const finish = () => pay(r.body.url, { returned: () => b.go(`/api/stripe/confirm?session_id=${r.body.sessionId}&orderId=${new URL(r.body.url).searchParams.get('orderId') ?? 'x'}`) })
      if (last) waiting.push(finish); else await finish()
    }
    for (const f of waiting) await f()
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, total, status::text, "stripeSessionId" s from orders where "customerEmail" in (${mails[app].map(m => `'${m}'`)})`)).map(o => ({ ref: o.id, payment: o.s, total: Math.round(o.total * 100), status: o.status === 'PENDING' ? 'pending' : o.status === 'CANCELLED' ? 'cancelled' : 'paid' })),
}
