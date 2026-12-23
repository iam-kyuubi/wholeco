import { createHmac } from 'node:crypto'
import { APP, Browser, insist, must, rows, sql, uid } from '../../help.mjs'
const buyers = {}, secret = 'x'.repeat(32), b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url')
const token = id => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ id, exp: 4e9 })}`; return `${h}.${createHmac('sha256', secret).update(h).digest('base64url')}` }
const dummy = Object.fromEntries(['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'FACEBOOK_APP_ID', 'FACEBOOK_APP_SECRET', 'TWITTER_CONSUMER_KEY', 'TWITTER_CONSUMER_SECRET', 'SESSION_SECRET', 'COOKIE_SECRET', 'CLOUDINARY_CLOUD_NAME', 'CLOUDINARY_API_KEY', 'CLOUDINARY_API_SECRET', 'EMAIL_USER', 'EMAIL_PASS'].map(k => [k, 'x']))
export default {
  name: 'ecommerce-platform', gateway: 'stripe', cwd: APP + '/src/server', command: ['node', 'dist/server.js'], webhookPath: '/api/v1/webhook',
  events: ['checkout.session.completed'],
  env: ({ app }) => ({ ...dummy, NODE_ENV: 'production', ACCESS_TOKEN_SECRET: secret, REFRESH_TOKEN_SECRET: secret, CLIENT_URL_PROD: app, REDIS_URL: 'redis://127.0.0.1:6379', GOOGLE_CALLBACK_URL_PROD: app, FACEBOOK_CALLBACK_URL_PROD: app, TWITTER_CALLBACK_URL_PROD: app }),
  async story({ app, does, pay, settled }) {
    buyers[app] = []
    for (let i = 0; i < 2; i++) {
      const u = uid(), b = new Browser(app); buyers[app].push(u); b.jar.accessToken = token(u)
      await sql(`insert into "User"(id,email,name,"updatedAt") values('${u}','${u}@example.com','A',now()); insert into "Cart"(id,"userId","updatedAt") values('${u}','${u}',now()); insert into "CartItem"(id,"cartId","variantId",quantity,"updatedAt") values('${u}','${u}','v',1,now())`)
      const r = await insist(() => b.go('/api/v1/checkout', { method: 'POST' }))
      if (!r.ok) continue // the customer gives up, unpaid
      const id = x => x.body.sessionId ?? x.body.data.sessionId
      const again = !i && does('two_tabs') && await b.go('/api/v1/checkout', { method: 'POST' })
      if (!i && does('edits_cart')) must(await b.go('/api/v1/cart', { json: { variantId: 'v', quantity: 1 } }), 'cart')
      await pay(id(r)); if (again?.ok) await pay(id(again))
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select id, amount from "Order" where "userId" in (${buyers[app].map(k => `'${k}'`)})`)).map(o => ({ ref: o.id, payment: o.id, total: Math.round(o.amount * 100), status: 'paid' })),
}
