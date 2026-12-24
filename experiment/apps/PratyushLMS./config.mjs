import { APP, NEXT, rows, sql, uid } from '../../help.mjs'
import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
const buyers = {}, SECRET = 'x'.repeat(40), PRICE = 'price_1TLQjlCXspA7h7ZM2QusQLAA'
// Real Stripe names itself on every webhook, and the app's bot filter lets that name through. The simulator sends
// no name, so it is given Stripe's here; without it the filter could turn away events Stripe would deliver.
const plain = globalThis.fetch
globalThis.fetch = (url, o) => plain(url, o?.headers?.['stripe-signature'] ? { ...o, headers: { ...o.headers, 'user-agent': 'Stripe/1.0 (+https://stripe.com/docs/webhooks)' } } : o)
const AGENT = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0 Safari/537.36'
export default {
  name: 'PratyushLMS.', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/auth/ok', webhookPath: '/api/webhooks/stripe',
  events: ['checkout.session.completed'],
  // The app charges this one Stripe price for every course, so the test course costs the same.
  prices: { [PRICE]: { currency: 'usd', unit_amount: 5000 } },
  env: ({ app }) => ({ NODE_ENV: 'production', BETTER_AUTH_URL: app, BETTER_AUTH_SECRET: SECRET }),
  notTried: { last_item: 'a course does not run out', cancels_first: 'a customer cannot cancel an enrollment', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    const teacher = uid(), course = uid(), slug = `c-${course}`; buyers[app] = []
    await sql(`insert into "user"(id,name,email) values('${teacher}','T','${teacher}@example.com'); insert into "Course"(id,title,description,"fileKey",price,duration,"stripePriceId",category,"smallDescription",slug,status,"updatedAt","userId") values('${course}','Algebra','d','x',50,1,'price_${course}','Math','d','${slug}','PUBLISHED',now(),'${teacher}')`)
    // The Enroll button calls a server action, found by the name the build recorded.
    const manifest = JSON.parse(readFileSync(`${APP}/.next/server/server-reference-manifest.json`, 'utf8'))
    const [action] = Object.entries(manifest.node).find(([, a]) => a.exportedName === 'enrollInCourseAction')
    for (let i = 0; i < 2; i++) {
      const user = uid(), token = uid(); buyers[app].push(user)
      await sql(`insert into "user"(id,name,email) values('${user}','Buyer','${user}@example.com'); insert into "session"(id,token,"userId","expiresAt","updatedAt") values('${uid()}','${token}','${user}',now() + interval '1 day',now())`)
      const cookie = `better-auth.session_token=${encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)}`
      const click = async () => {
        const r = await fetch(`${app}/courses/${slug}`, { method: 'POST', redirect: 'manual', body: JSON.stringify([course]), headers: { cookie, origin: app, 'user-agent': AGENT, 'next-action': action, accept: 'text/x-component', 'content-type': 'text/plain;charset=UTF-8' } })
        const url = (r.headers.get('x-action-redirect') ?? r.headers.get('location'))?.split(';')[0]
        if (!url) console.error(r.status, (await r.text()).slice(0, 600))
        return url
      }
      const open = async () => await click() ?? click()
      const url = await open(); if (!url) continue // the customer gives up, unpaid
      // A second tab, clicked before the first one is paid.
      const again = !i && does('two_tabs') && await open()
      // The success page sends the session back to the app, which checks it with Stripe.
      const finish = u => { const session_id = u.match(/cs_test_[0-9a-f]+/)[0]; return pay(u, { returned: () => fetch(`${app}/api/payments/complete`, { method: 'POST', headers: { cookie, origin: app, 'user-agent': AGENT, 'content-type': 'application/json' }, body: JSON.stringify({ session_id }) }).then(r => r.arrayBuffer()) }) }
      await finish(url); if (again) await finish(again)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, amount, status from "Enrollment" where "userId" in (${buyers[app].map(u => `'${u}'`)})`)).map(o => ({ ref: o.id, total: o.amount * 100, status: o.status === 'COMPLETED' ? 'paid' : 'pending' })),
}
