import { APP, Browser, NEXT, insist, mongo, uid } from '../../help.mjs'
const url = 'mongodb://127.0.0.1:27017/app', refs = {}
const day = n => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10)
export default {
  name: 'Dwellio', gateway: 'stripe', cwd: APP, command: NEXT, webhookPath: '/api/stripe/webhook',
  events: ['payment_intent.succeeded'],
  env: () => ({ NODE_ENV: 'production', MONGODB_URI: url, MONGODB_DB: 'app' }),
  notTried: { refunds: 'a guest cannot ask for a refund', edits_cart: 'there is no cart', cancels_first: 'a guest cannot cancel a booking' },
  async story({ app, pay, does, stock, settled }) {
    const { db, id } = await mongo()
    // Every run shares one database, so each gets its own copy of a listed home.
    const place = { ...await db.collection('properties').findOne({ price: { $gt: 0 } }), _id: id(), slug: 'home-' + uid() }
    await db.collection('properties').insertOne(place)
    refs[app] = []
    const email = [`${uid()}@example.com`, `${uid()}@example.com`]
    // The same nights in the same home can be sold once.
    const last = does('last_item'); if (last) stock(1)
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app), from = 30 + (last ? 0 : i * 10)
      const form = { propertyId: place.slug, checkIn: day(from), checkOut: day(from + 2), firstName: 'A', lastName: 'B', email: email[i], phoneNumber: '+966500000000', streetAddress: 's', city: 'c', state: 's', zipCode: '11111', country: 'SA' }
      const open = () => insist(() => b.go('/api/bookings', { json: form }))
      const go = r => pay(r.body.booking.clientSecret, { returned: () => fetch(`${app}/api/bookings/${r.body.booking.id}`).then(x => x.arrayBuffer()) })
      const r = await open(); if (!r.ok) continue // the guest gives up, unpaid
      refs[app].push(r.body.booking.id)
      const again = !i && does('two_tabs') && await open()
      if (again?.ok) refs[app].push(again.body.booking.id)
      await go(r); if (again?.ok) await go(again)
    }
    await settled()
  },
  orders: async ({ app }) => (await (await mongo()).db.collection('bookings').find({ reference: { $in: refs[app] } }).toArray()).map(o => ({ ref: o.reference, total: Math.round(o.quote.total * 100), status: o.status === 'confirmed' ? 'paid' : o.status })),
}
