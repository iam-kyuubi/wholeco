import { execFileSync } from 'node:child_process'
import { APP, Browser, NEXT, insist, rows, sql, uid } from '../../help.mjs'
const dbs = {}, refs = {}
export default {
  name: 'opencalendar', gateway: 'stripe', cwd: APP, command: NEXT, webhookPath: '/api/stripe/webhook',
  events: ['checkout.session.completed', 'payment_intent.succeeded'],
  env: ({ app }) => {
    // A calendar slot can be booked once, so every run gets its own copy of the seeded database.
    const name = 'run_' + uid().replaceAll('-', ''), url = process.env.DATABASE_URL.replace(/\/app$/, '/' + name)
    execFileSync('psql', [process.env.DATABASE_URL, '-qc', `create database ${name} template seeded`])
    dbs[app] = url
    return { NODE_ENV: 'production', DATABASE_URL: url, DIRECT_URL: url, BOOKKIT_CALENDAR: 'memory', BOOKKIT_E2E: '1', ADMIN_PASSWORD: 'x', CRON_SECRET: 'x', NEXT_PUBLIC_APP_URL: app, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY: 'pk_test_x' }
  },
  notTried: { cancels_first: 'a booking can only be cancelled once it is confirmed', edits_cart: 'there is no cart' },
  async story({ app, pay, does, stock, accepted, settled }) {
    const day = n => new Date(Date.now() + n * 86400_000).toISOString().slice(0, 10)
    const { slots } = (await new Browser(app).go(`/api/availability?slug=intro-call&tz=UTC&from=${day(1)}&to=${day(12)}`)).body
    refs[app] = []
    // A time can be sold once.
    const last = does('last_item'); if (last) stock(1)
    const paid = []
    for (let i = 0; i < 2; i++) {
      const b = new Browser(app)
      const form = { slug: 'intro-call', name: 'Buyer', email: `${uid()}@example.com`, timezone: 'UTC', startTime: slots[last ? 0 : i * 6], elapsedMs: 5000 }
      const open = () => insist(() => b.go('/api/bookings', { json: form }))
      // The booking page asks for the status every 1.5 seconds until it is confirmed.
      const go = ({ body }) => pay(body.payment.clientSecret, { returned: async () => {
        for (let n = 0; n < 10; n++) {
          const s = await b.go(`/api/bookings/${body.booking.id}?t=${body.booking.manageToken}`)
          if (s.body?.booking?.status !== 'PENDING_PAYMENT') return
          await new Promise(r => setTimeout(r, 1500))
        }
      } })
      const r = await open(); if (!r.ok) continue // the invitee gives up, unpaid
      refs[app].push(r.body.booking.id)
      const again = !i && does('two_tabs') && await open()
      if (again?.ok) refs[app].push(again.body.booking.id)
      await go(r); if (again?.ok) await go(again)
      paid.push({ b, booking: r.body.booking })
    }
    await settled()
    // One invitee cancels through the link in their confirmation.
    const last_one = paid.at(-1)
    if (last_one) {
      const r = await insist(() => last_one.b.go('/api/bookings/cancel', { json: { token: last_one.booking.manageToken } }))
      if (r.ok && r.body.cancelled) accepted(last_one.booking.id, 5000)
    }
    await settled()
  },
  // The app retries failed refunds from its scheduler. Bring each waiting retry forward and run the scheduler, as the following hours would.
  async settle({ app }) {
    for (let i = 0; i < 15; i++) {
      const due = await sql(`update "Job" set "runAt"=now(), "lockedUntil"=null where kind::text='refund' and "doneAt" is null and "deadAt" is null returning id`, dbs[app])
      if (!due) return
      await fetch(`${app}/api/cron/tick`, { headers: { authorization: 'Bearer x' } }).then(r => r.arrayBuffer())
    }
  },
  orders: async ({ app }) => (await rows(`select id, status::text as status from "Booking" where id in (${refs[app].map(r => `'${r}'`)})`, dbs[app])).map(o => ({ ref: o.id, total: 5000, status: o.status === 'CONFIRMED' ? 'paid' : o.status === 'PENDING_PAYMENT' ? 'pending' : o.status.toLowerCase() })),
}
