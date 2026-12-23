import { copyFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { APP, Browser, FENCE, insist, jwt, must, uid } from '../../help.mjs'
const file = app => `${APP}/../out/run-${new URL(app).port}.db`, ids = {}
const db = (app, fn) => { const d = new DatabaseSync(file(app)); try { d.exec('pragma busy_timeout=5000'); return fn(d) } finally { d.close() } }
const auth = u => ({ authorization: `Bearer ${jwt({ sub: u, email: 'a@example.com' }, 'secret')}` })
export default {
  name: 'Airbnb-Full-Clone', gateway: 'stripe', cwd: `${APP}/apps/api-gateway`, command: ['node', '--import', FENCE, 'dist/main.js'], health: '/api/properties', webhookPath: '/api/payments/webhook',
  events: ['payment_intent.succeeded', 'charge.refunded'],
  env: ({ app }) => { copyFileSync(`${APP}/../out/base.db`, file(app)); return { HARD_PORT: '3001', DATABASE_URL: `file:${file(app)}`, JWT_SECRET: 'secret' } },
  async story({ app, does, pay, accepted, settled }) {
    ids[app] = [uid(), uid()]; const now = Date.now()
    db(app, d => {
      for (const u of ['guest', 'host']) d.prepare('insert into users(id,email,password,name,updatedAt) values(?,?,?,?,?)').run(u, u, 'x', u, now)
      d.prepare("insert into properties(id,title,description,price,maxGuests,bedrooms,bathrooms,propertyType,address,city,country,latitude,longitude,hostId,amenities,images,updatedAt) values('p','P','d',100,2,1,1,'HOUSE','a','c','c',0,0,'host','[]','[]',?)").run(now)
      for (const id of ids[app]) d.prepare("insert into bookings(id,propertyId,guestId,checkIn,checkOut,guests,totalPrice,status,updatedAt) values(?,'p','guest',?,?,1,200,'CONFIRMED',?)").run(id, now, now, now)
    })
    const b = new Browser(app), pays = []
    for (const bookingId of ids[app]) {
      const { ok, body } = await insist(() => b.go('/api/payments/create-intent', { json: { bookingId }, headers: auth('guest') }))
      if (!ok) { pays.push(null); continue } // the guest gives up, unpaid
      pays.push(body.payment.id)
      const again = bookingId === ids[app][0] && does('two_tabs') && await b.go('/api/payments/create-intent', { json: { bookingId }, headers: auth('guest') })
      await pay(body.clientSecret, { returned: () => b.go('/api/payments/confirm', { json: { bookingId, paymentIntentId: body.paymentIntentId }, headers: auth('guest') }) })
      if (again?.ok) await pay(again.body.clientSecret, { returned: () => b.go('/api/payments/confirm', { json: { bookingId, paymentIntentId: again.body.paymentIntentId }, headers: auth('guest') }) })
    }
    await settled()
    if (!pays[1]) return
    const r = await insist(() => b.go(`/api/payments/${pays[1]}/refund`, { method: 'POST', headers: auth('host') }))
    if (r.ok) accepted(ids[app][1], 20000)
  },
  orders: ({ app }) => db(app, d => d.prepare('select bookingId, amount, status, stripePaymentIntentId pi from payments').all()).map(o => ({ ref: o.bookingId, payment: o.pi, total: Math.round(o.amount * 100), status: { COMPLETED: 'paid', REFUNDED: 'returned' }[o.status] ?? 'pending' })),
}
