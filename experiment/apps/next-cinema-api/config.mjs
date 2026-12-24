import { APP, Browser, insist, jwt, mongo, uid } from '../../help.mjs'
const SECRET = 'x'.repeat(40), bought = {}
export default {
  name: 'next-cinema-api', gateway: 'stripe', cwd: APP, command: ['node', 'src/server.js'], workers: 2, health: '/api-docs', webhookPath: '/api/stripe-webhook',
  events: ['checkout.session.completed', 'payment_intent.succeeded', 'payment_intent.payment_failed'],
  env: ({ app }) => ({ NODE_ENV: 'production', DB_URI: 'mongodb://127.0.0.1:27017/app', ACCESS_TOKEN_SECRET: SECRET, REFRESH_TOKEN_SECRET: SECRET, STRIPE_WEBHOOK_SECRET: 'whsec_wholeco_test', RETURN_TO_STRIPE: `${app}/api/tickets/session-status/{CHECKOUT_SESSION_ID}` }),
  notTried: { cancels_first: 'there is no order to cancel before payment', edits_cart: 'there is no cart', refunds: 'the app cannot refund' },
  async story({ app, pay, does, stock, settled }) {
    const { db, id } = await mongo(), last = does('last_item'), waiting = []; if (last) stock(1)
    // The index the app's model declares, built before anyone buys, as on a shop that has been running.
    await db.collection('tickets').createIndex({ screening: 1, 'seat.row': 1, 'seat.number': 1 }, { unique: true })
    const auditorium = id(), screening = id(); bought[app] = []
    await db.collection('auditoria').insertOne({ _id: auditorium, number: 1, capacity: 100, type: 'Standard', seatLayout: { rows: 10, seatsPerRow: 10 }, screenSize: 'l', soundSystem: 's', projection: 'p' })
    await db.collection('screenings').insertOne({ _id: screening, auditorium, movie: id(), cinema: id(), date: new Date(Date.now() + 864e5), startTime: 20, pricing: 10, language: 'en', subtitle: 'none', createdBy: id() })
    for (let i = 0; i < 2; i++) {
      const u = id(), b = new Browser(app)
      await db.collection('users').insertOne({ _id: u, username: uid(), password: 'x'.repeat(10), dateOfBirth: new Date('1990-01-01'), gender: 'Male', phoneNumber: '1', address: 'a', isAdmin: false })
      const headers = { authorization: `Bearer ${jwt({ userId: String(u) }, SECRET)}` }
      // Both customers want the same seat when only one is left.
      const seats = last ? [1] : i ? [2, 3] : [1]
      const tickets = seats.map(seatNumber => ({ totalPrice: 10, screeningId: String(screening), userId: String(u), pricingCategory: 'standard', seatRow: 1, seatNumber }))
      const open = () => insist(() => b.go('/api/tickets/create-checkout-session', { json: { tickets }, headers }))
      const r = await open(); if (!r.ok) { console.error(r.status, JSON.stringify(r.body).slice(0, 300)); continue } // the customer gives up, unpaid
      bought[app].push({ u, screening, tickets })
      const again = !i && does('two_tabs') && await open()
      const finish = async () => { await pay(r.body.data.clientSecret); if (again?.ok) await pay(again.body.data.clientSecret) }
      if (last) waiting.push(finish); else await finish()
    }
    for (const f of waiting) await f()
    await settled()
  },
  // The app keeps no order: a purchase is the tickets it wrote. Its own link to the payment is the metadata it sent.
  orders: async ({ app }) => {
    const { db } = await mongo()
    return Promise.all(bought[app].map(async ({ u, screening, tickets }) => {
      const n = await db.collection('tickets').countDocuments({ customer: u, screening, 'seat.number': { $in: tickets.map(t => t.seatNumber) } })
      return { ref: JSON.stringify(tickets), total: tickets.length * 1000, status: n === tickets.length ? 'paid' : 'pending' }
    }))
  },
}
