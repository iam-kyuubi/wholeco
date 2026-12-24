import { readdirSync, readFileSync } from 'node:fs'
import { APP, Browser, FENCE, NEXT, insist, must, sql, uid } from '../../help.mjs'
const users = {}
// The id the browser sends to run a server action, read from the build the way the browser gets it.
const ids = {}
const action = name => ids[name] ??= (() => {
  const all = JSON.parse(readFileSync(`${APP}/.next/server/server-reference-manifest.json`, 'utf8')).node
  const known = Object.keys(all).find(k => all[k].exportedName === name)
  if (known) return known
  for (const f of readdirSync(`${APP}/.next/static/chunks`, { recursive: true })) {
    if (!f.endsWith('.js')) continue
    const m = new RegExp(`"([0-9a-f]{40,44})",[^"]{0,120}"${name}"`).exec(readFileSync(`${APP}/.next/static/chunks/${f}`, 'utf8'))
    if (m) return m[1]
  }
  throw new Error(`no server action ${name}`)
})()
export default {
  name: 'cisco_chemical', gateway: 'stripe', cwd: APP, command: ['node', '--import', FENCE, ...NEXT.slice(1)], webhookPath: '/api/webhooks/stripe',
  events: ['payment_intent.succeeded'],
  env: () => ({ NODE_ENV: 'production', DATABASE_URI: process.env.DATABASE_URL, PAYLOAD_SECRET: 'x', RESEND_API_KEY: 're_x' }),
  notTried: { refunds: 'the app cannot refund', edits_cart: 'an order is taken from what the payment was opened with', cancels_first: 'a customer cannot cancel an order', two_tabs: 'each checkout is its own order' },
  async story({ app, pay, does, stock, settled }) {
    const last = does('last_item'); if (last) stock(1)
    const tag = uid()
    const category = await sql(`insert into categories(name) values('${tag}') returning id`)
    const image = await sql(`insert into media(alt,filename,url) values('a','${tag}.png','/x.png') returning id`)
    const product = Number(await sql(`insert into products(name,category_id,stock,price,main_image_id,slug) values('P',${category.split('\n')[0]},${last ? 1 : 100},100,${image.split('\n')[0]},'${tag}') returning id`).then(x => x.split('\n')[0]))
    users[app] = []
    const waiting = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), email = `${uid()}@example.com`
      const me = must(await b.go('/api/users', { json: { email, password: 'Passw0rd!x9', name: 'Buyer', role: 'user' } }), 'sign-up').body.doc
      must(await b.go('/api/users/login', { json: { email, password: 'Passw0rd!x9' } }), 'login')
      users[app].push(me.id)
      // What the browser does when a page calls a server action.
      const call = async (name, args, key) => {
        const r = await b.go('/checkout', { method: 'POST', body: JSON.stringify(args), headers: { 'next-action': action(name), 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: app, cookie: Object.entries(b.jar).map(([k, v]) => `${k}=${v}`).join('; ') } })
        const value = new RegExp(`"${key}":"?([^",}]+)`).exec(String(r.body))?.[1]
        return { ...r, ok: r.ok && !!value, value }
      }
      const r = await insist(() => call('createPaymentIntentAction', [{ items: [{ id: String(product), quantity: 1 }], currency: 'USD' }], 'clientSecret'))
      if (!r.ok) { if (!i) throw new Error(`no checkout: ${r.status} ${String(r.body).slice(0, 600)}`); continue }
      const intent = r.value.split('_secret_')[0]
      // The payment form calls the action once, in the page. A refresh afterwards only reloads the success page.
      let sent
      const finish = () => pay(r.value, { returned: () => sent ? b.go('/checkout/success') : (sent = call('createOrderAction', [intent], 'id')) })
      // For the last unit, both buyers reach the payment form before either pays.
      if (last) waiting.push(finish); else await finish()
    }
    for (const finish of waiting) await finish()
    await settled()
  },
  orders: async ({ app }) => JSON.parse(await sql(`select coalesce(json_agg(t),'[]') from (select id::text as ref, payment_intent_id as payment, round(total*100)::int as total, case status::text when 'processing' then 'paid' else status::text end as status from orders where user_id in (${users[app]}) order by id) t`)),
}
