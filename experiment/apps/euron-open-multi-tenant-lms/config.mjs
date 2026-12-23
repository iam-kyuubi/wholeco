import { APP, Browser, FENCE, insist, jwt, rows, sql, uid } from '../../help.mjs'
const DIR = `${APP}/apps/learner-api`, SECRET = 'x'.repeat(40), who = {}, url = new URL(process.env.DATABASE_URL), wait = ms => new Promise(r => setTimeout(r, ms))
const list = app => who[app].map(m => `'${m}'`)
export default {
  name: 'euron-lms', gateway: 'stripe', cwd: DIR, command: ['node', '--import', FENCE, 'dist/index.js'], helpers: true, workers: 2, webhookPath: '/api/v1/webhooks/stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'checkout.session.expired'],
  env: ({ app }) => ({ NODE_ENV: 'development', JWT_SECRET: SECRET, ROOT_DOMAIN: 'lvh.me', REDIS_URL: 'redis://127.0.0.1:6379', BULLMQ_PREFIX: `b${new URL(app).port}`, CACHE_BUS_PREFIX: `c${new URL(app).port}:`, PG_DATABASE_HOST: url.hostname, PG_DATABASE_PORT: url.port, PG_DATABASE_USER: url.username, PG_DATABASE_PASSWORD: url.password, PG_DATABASE: url.pathname.slice(1) }),
  notTried: { last_item: 'a course does not run out', cancels_first: 'a learner cannot cancel an order', edits_cart: 'buying one course has no cart', refunds: 'refunds are made by staff in another program of this project' },
  async story({ app, pay, does, settled }) {
    const t = uid().slice(0, 26), course = uid().slice(0, 26), keys = JSON.stringify({ cipher: JSON.stringify({ secret_key: 'sk_test_wholeco', webhook_secret: 'whsec_wholeco_test' }) }); who[app] = []
    await sql(`begin; set local session_replication_role=replica;
      insert into tenants(id,name,slug,owner_user_id,status,updated_at) values('${t}','T','${t}','o','ACTIVE',now());
      insert into billing_providers(id,name,created_at,updated_at) values('stripe','STRIPE',now(),now()) on conflict do nothing;
      insert into tenant_gateway_connections(id,tenant_id,provider_id,mode,credentials_encrypted,is_active,is_verified,connected_at,status,updated_at) select '${t}','${t}',id,'SELF_MANAGED','${keys}',true,true,now(),'ACTIVE',now() from billing_providers where name='STRIPE';
      insert into courses(id,tenant_id,title,slug,status,mode,purchase_mode,price_usd,created_at,updated_at) values('${course}','${t}','C','${course}','PUBLISHED','SELF_PACED','PAID',49,now(),now()); commit`)
    for (let i = 0; i < 2; i++) {
      const m = uid().slice(0, 26), b = new Browser(app); who[app].push(m)
      await sql(`insert into tenant_members(id,tenant_id,email,name,status,email_verified,created_at,updated_at) values('${m}','${t}','${m}@example.com','L','ACTIVE',true,now(),now())`)
      const headers = { 'x-tenant-host': `${t}.lvh.me`, authorization: `Bearer ${jwt({ id: m, tenantId: t, email: `${m}@example.com`, type: 'learner' }, SECRET)}` }
      const open = () => insist(() => b.go('/api/v1/checkout/create-order', { headers, json: { order_type: 'COURSE', item_id: course, currency: 'USD' } }))
      const finish = r => pay(r.body.data.gateway_order_id, { returned: () => b.go('/api/v1/checkout/verify-payment', { headers, json: { order_id: r.body.data.order_id, gateway_order_id: r.body.data.gateway_order_id, gateway_payment_id: '', signature: '' } }) })
      const r = await open(); if (!r.ok) { if (!i) console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      const again = !i && does('two_tabs') && await open()
      await finish(r); if (again?.ok) await finish(again)
    }
    await settled()
  },
  // Courses are handed over by a background worker, so give it time to finish.
  async settle({ app }) { for (let i = 0; i < 25 && +(await sql(`select count(*) from payment_orders where tenant_member_id in (${list(app)}) and status='PAID' and metadata->>'fulfilled' is distinct from 'true'`)); i++) await wait(200) },
  orders: async ({ app }) => (await rows(`select m.id, (select json_agg(p.gateway_order_id) from payment_orders p where p.tenant_member_id=m.id) pays, exists(select 1 from enrollments e where e.tenant_member_id=m.id and e.status='ACTIVE') has from tenant_members m where m.id in (${list(app)})`)).map(o => ({ ref: o.id, payment: o.pays ?? [], total: 4900, status: o.has ? 'paid' : 'pending' })),
}
