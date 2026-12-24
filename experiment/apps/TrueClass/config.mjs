import { APP, Browser, insist, mongo, NEXT, rows, sql, uid } from '../../help.mjs'
import { createHmac } from 'node:crypto'
const buyers = {}, SECRET = 'x'.repeat(40)
const redis = (...command) => fetch('http://127.0.0.1:8079', { method: 'POST', headers: { authorization: 'Bearer x', 'content-type': 'application/json' }, body: JSON.stringify(command) }).then(async r => { if (!r.ok) throw new Error(`redis ${r.status} ${await r.text()}`) })
// The app keeps its sessions in Redis. This is what signing in leaves there and in the browser.
async function signedIn(app) {
  const b = new Browser(app), id = uid(), token = uid().replaceAll('-', ''), email = `${id.slice(0, 12)}@example.com`, at = new Date().toISOString(), until = new Date(Date.now() + 8e7).toISOString()
  await sql(`insert into "user"(id,name,email,email_verified) values('${id}','Buyer','${email}',true)`)
  await redis('SET', token, JSON.stringify({ session: { id: uid(), userId: id, token, expiresAt: until, createdAt: at, updatedAt: at, ipAddress: '', userAgent: '' }, user: { id, name: 'Buyer', email, emailVerified: true, image: null, createdAt: at, updatedAt: at } }))
  b.jar['better-auth.session_token'] = encodeURIComponent(`${token}.${createHmac('sha256', SECRET).update(token).digest('base64')}`)
  return { b, id }
}
export default {
  name: 'TrueClass', gateway: 'stripe', cwd: APP, command: NEXT, helpers: true, workers: 2, health: '/api/auth/ok', webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed'],
  env: () => ({ NODE_ENV: 'production', MONGO_URL: 'mongodb://127.0.0.1:27017/payload' }),
  notTried: { last_item: 'a course does not run out', cancels_first: 'there is no order to cancel', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, settled }) {
    const { db, id } = await mongo('.wholeco', 'mongodb://127.0.0.1:27017/payload'), course = id(), at = new Date(); buyers[app] = []
    await db.collection('courses').insertOne({ _id: course, title: 'Algebra', slug: `algebra-${course}`, price: 49, _status: 'published', createdAt: at, updatedAt: at })
    for (let i = 0; i < 2; i++) {
      const { b, id: user } = await signedIn(app); buyers[app].push(user)
      const open = () => insist(() => b.go('/api/stripe/create-checkout', { json: { courseId: String(course) } }))
      const r = await open(); if (!r.body?.url) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      // A second tab, opened before the first one is paid.
      const again = !i && does('two_tabs') && await open()
      // The page Stripe returns to only shows a message, and its address was fixed when the app was built.
      await pay(r.body.url, { returned: async () => {} })
      if (again?.body?.url) await pay(again.body.url, { returned: async () => {} })
    }
    await settled()
  },
  // The app writes an enrollment only once it hears of the payment, one per customer here.
  orders: async ({ app }) => (await rows(`select user_id, amount, status, stripe_payment_intent_id p from enrollment where user_id in (${buyers[app].map(u => `'${u}'`)})`)).map(o => ({ ref: o.user_id, payment: o.p, total: Math.round(Number(o.amount) * 100), status: o.status === 'completed' ? 'paid' : 'pending' })),
}
