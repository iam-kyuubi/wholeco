import { readdirSync, readFileSync } from 'node:fs'
import { APP, Browser, insist, must, NEXT, rows, sql, uid } from '../../help.mjs'
const users = {}, SECRET = 'x'.repeat(40)
// The id the browser sends to run a server action, read from the script the build gives the browser.
const action = name => {
  const dir = `${APP}/.next/static/chunks`
  for (const f of readdirSync(dir, { recursive: true }).filter(f => f.endsWith('.js'))) {
    const id = new RegExp(`"([0-9a-f]{40,44})",[\\w$.]+,void 0,[\\w$.]+,"${name}"`).exec(readFileSync(`${dir}/${f}`, 'utf8'))?.[1]
    if (id) return id
  }
  throw new Error(`no server action ${name}`)
}
// What the action returned is the second line of the answer.
const call = async (b, app, path, name, ...args) => {
  const r = await b.go(path, { method: 'POST', body: JSON.stringify(args), headers: { 'next-action': action(name), 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: app } })
  return { ...r, result: String(r.body).split('\n').find(l => l.startsWith('1:'))?.slice(2) ?? '' }
}
export default {
  name: 'bewear', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/auth/ok', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ NODE_ENV: 'production', BETTER_AUTH_SECRET: SECRET, BETTER_AUTH_URL: app, NEXT_PUBLIC_APP_URL: app, GOOGLE_CLIENT_ID: 'x', GOOGLE_CLIENT_SECRET: 'x' }),
  notTried: { last_item: 'the app does not count stock', cancels_first: 'a customer cannot cancel an order', edits_cart: 'the order is fixed and the cart emptied before payment', two_tabs: 'the cart is emptied with the order, so a second tab cannot open another payment', refunds: 'the app cannot refund' },
  async story({ app, pay, settled }) {
    users[app] = []
    const cat = uid(), product = uid(), variant = uid()
    await sql(`insert into category(id,name,slug) values('${cat}','C','${cat}'); insert into product(id,category_id,name,slug,description) values('${product}','${cat}','P','${product}','d'); insert into product_variant(id,product_id,name,slug,color,price_in_cents,image_url) values('${variant}','${product}','V','${variant}','black',5000,'https://example.com/x.png')`)
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`
      users[app].push(must(await b.go('/api/auth/sign-up/email', { headers: { origin: app }, json: { name: 'A', email, password: 'password123' } }), 'sign up').body.user.id)
      must(await insist(() => call(b, app, '/', 'addProductToCart', { productVariantId: variant, quantity: 1 })), 'add to cart')
      const address = must(await insist(() => call(b, app, '/cart/identification', 'createShippingAddress', { email, fullName: 'A', cpf: '529.982.247-25', phone: '(11) 99999-9999', zipCode: '01001-000', address: 'Rua 1', number: '1', neighborhood: 'n', city: 'c', state: 'SP' })), 'address')
      must(await insist(() => call(b, app, '/cart/identification', 'updateCartShippingAddress', { shippingAddressId: /"id":"([^"]+)"/.exec(address.result)?.[1] })), 'choose address')
      // The button makes the order, then opens the payment for it.
      const made = await insist(() => call(b, app, '/cart/confirmation', 'finishOrder'))
      const orderId = /"orderId":"([^"]+)"/.exec(made.result)?.[1]; if (!orderId) { console.error('order', made.status, String(made.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const r = await insist(() => call(b, app, '/cart/confirmation', 'createCheckoutSession', { orderId }))
      const session = /"id":"(cs_test_[0-9a-f]+)"/.exec(r.result)?.[1]; if (!session) { console.error('checkout', r.status, String(r.body).slice(0, 300)); continue }
      await pay(session)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, total_price_in_cents total, status from "order" where user_id in (${users[app].map(u => `'${u}'`)})`)).map(o => ({ ref: o.id, total: o.total, status: o.status === 'paid' ? 'paid' : 'pending' })),
}
