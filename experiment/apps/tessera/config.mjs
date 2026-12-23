import net from 'node:net'
import { APP, Browser, insist, must, rows, sql, uid } from '../../help.mjs'
const ids = {}
// A mailbox that accepts everything and keeps nothing, so no mail leaves the machine.
const smtp = net.createServer(c => { let data = false; c.on('error', () => {}); c.write('220 local\r\n'); c.on('data', d => { const t = String(d); if (data) { if (t.endsWith('\r\n.\r\n')) { data = false; c.write('250 ok\r\n') } return } for (const l of t.split('\r\n').filter(Boolean)) { const w = l.slice(0, 4).toUpperCase(); if (w === 'EHLO') c.write('250-local\r\n250 AUTH PLAIN LOGIN\r\n'); else if (w === 'AUTH') c.write('235 ok\r\n'); else if (w === 'DATA') { data = true; c.write('354 go\r\n') } else if (w === 'QUIT') { c.write('221 bye\r\n'); c.end() } else c.write('250 ok\r\n') } }) }).listen(2525, '127.0.0.1')
smtp.unref()
export default {
  name: 'tessera', gateway: 'stripe', cwd: APP, command: ['node', '.next/standalone/server.js'], health: '/api/gtc', webhookPath: '/api/webhook/stripe', workers: 2,
  events: ['charge.succeeded'],
  env: ({ app }) => ({ NODE_ENV: 'production', HOSTNAME: '127.0.0.1', EMAIL_PROVIDER: '', EMAIL_HOST: '127.0.0.1', EMAIL_PORT: '2525', EMAIL_USER: 'x', EMAIL_PASS: 'x', EMAIL_SENDER: 'shop@example.com', NEXTAUTH_SECRET: 'x', NEXTAUTH_URL: app + '/api/admin/auth', NEXT_PUBLIC_SHOP_DOMAIN: app, NOTIFICATION_SECRET: 'x' }),
  async story({ app, does, pay, settled }) {
    const b = new Browser(app); ids[app] = [uid(), uid()]
    for (const id of ids[app]) {
      await sql(`insert into "User"(id,"firstName","lastName",email,address,zip,city,"countryCode","regionCode") values('${id}','A','B','a@example.com','a','1','c','DE','BE'); insert into "Order"(id,"userId","paymentType","eventDateId",shipping,locale,"idempotencyKey","cancellationSecret","invoiceNumber") values('${id}','${id}','creditcard',1,'{"type":"download","data":null}','en','${id}','s',1); insert into "Ticket"(id,"orderId","categoryId",amount,"firstName","lastName") values('${id}','${id}',1,1,'A','B')`)
      const open = () => insist(() => b.go('/api/payment_intent/stripe', { json: { order: { orderId: id, tickets: [{ categoryId: 1, amount: 1 }] } } }))
      const tabs = [await open()]; if (id === ids[app][0] && does('two_tabs')) tabs.push(await open())
      const secrets = new Set(tabs.filter(r => r.ok).map(r => r.body.client_secret)) // the same payment cannot be paid twice
      for (const s of secrets) await pay(s)
    }
    await settled()
  },
  orders: async ({ app }) => (await rows(`select o.id, o."paymentResult" is not null paid, (select count(*) from "Ticket" t where t."orderId"=o.id and coalesce(t.secret,'')<>'') sent from "Order" o where o.id in (${ids[app].map(i => `'${i}'`)})`)).map(o => ({ ref: o.id, total: 2000, status: o.paid ? 'paid' : 'pending' })),
}
