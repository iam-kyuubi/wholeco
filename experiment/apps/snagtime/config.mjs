import { copyFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { APP, Browser, insist, must, uid } from '../../help.mjs'
const file = app => `${APP}/../out/run-${new URL(app).port}.db`, ids = {}, S = '0123456789abcdef'
export default {
  // It refuses to run in production mode without its own hosted-style PostgreSQL logins, so this uses its documented local mode.
  name: 'snagtime', gateway: 'stripe', cwd: `${APP}/apps/web`, health: '/api/health/live', webhookPath: '/api/webhooks/stripe', workers: 2,
  command: ['node', '-e', "process.argv=[process.argv[0],'next','start','--hostname','127.0.0.1','--port',process.env.PORT];require(process.cwd()+'/../../node_modules/next/dist/bin/next')"],
  events: ['checkout.session.completed', 'checkout.session.expired', 'refund.created', 'refund.updated', 'refund.failed'],
  env: ({ app }) => { copyFileSync(`${APP}/../out/base.db`, file(app)); return { NODE_ENV: 'development', NEXT_TELEMETRY_DISABLED: '1', DATABASE_PROVIDER: 'sqlite', DATABASE_URL: `file:${file(app)}`, DEMO_MODE: 'true', AUTH_SECRET: S + S, BOOKING_CAPABILITY_KEY_ID: 'booking-capability-v1', BOOKING_CAPABILITY_SECRET: S + S + 'x', EMAIL_TOKEN_SECRET: S + S + 'y', TOKEN_ENCRYPTION_KEY: S.repeat(4), NEXT_PUBLIC_APP_URL: app, CALENDAR_PROVIDER: 'local', EMAIL_PROVIDER: 'local', PAYMENTS_PROVIDER: 'stripe', OUTBOX_WORKER_ENABLED: 'true', OUTBOX_POLL_INTERVAL_MS: '1000' } },
  async story({ app, pay, accepted, settled }) {
    const b = new Browser(app), slug = '/api/public/paid-strategy-session', headers = { origin: 'http://127.0.0.1:3000' }; ids[app] = []
    // It only accepts changes from the address its build fixed.
    // Development mode compiles a route on first use, so visit them once first.
    await fetch(app + '/api/webhooks/stripe', { method: 'POST', body: '{}' }); await b.go('/api/bookings/none', { method: 'DELETE', headers, body: '{}' })
    const type = must(await b.go(slug), 'event').body, event = type.data ?? type
    const from = new Date(Date.now() + 864e5).toISOString(), to = new Date(Date.now() + 14 * 864e5).toISOString()
    const s = must(await b.go(`${slug}/slots?from=${from}&to=${to}&timeZone=UTC`), 'slots').body, slots = s.data ?? s
    for (const i of [0, 8]) {
      const key = uid(), json = { startAt: slots[i].start, inviteeName: 'Test Person', inviteeEmail: 'a@example.com', inviteeTimeZone: 'UTC', answers: (event.questions ?? []).filter(q => q.required).map(q => ({ questionId: q.id, value: 'x' })) }
      const ask = async () => { const r = await b.go(`${slug}/bookings`, { json, headers: { ...headers, 'idempotency-key': key } }); const d = r.body.data ?? r.body; return { ...r, ok: r.ok && !!d.checkoutUrl, d } }
      const r = await insist(ask), { d } = r
      if (d?.bookingId) ids[app].push(d.bookingId)
      if (!r.ok) continue // the customer gives up, unpaid
      // The build fixed its own address, so go back to the same page at the address of this run.
      await pay(d.checkoutUrl, { returned: () => b.go(`/book/paid-strategy-session/confirmation?booking=${d.bookingId}&payment=success`) })
    }
    await settled()
    if (!ids[app][1]) return
    // Its page confirms the booking cookie before it offers to cancel.
    await b.go(`/api/bookings/${ids[app][1]}/manage-session`, { method: 'PATCH', headers })
    const r = await insist(() => b.go(`/api/bookings/${ids[app][1]}`, { method: 'DELETE', body: '{}', headers: { ...headers, 'content-type': 'application/json' } }))
    if ([400, 401, 403, 404, 422].includes(r.status)) throw new Error('cancel refused: ' + JSON.stringify(r.body) + ' cookies: ' + Object.keys(b.jar))
    if (r.ok) accepted(ids[app][1], 14900)
  },
  // Its own background worker finishes refunds and waits minutes between tries. Let that time pass at once.
  settle: async ({ app }) => {
    for (let i = 0; i < 8; i++) {
      await new Promise(r => setTimeout(r, 1500))
      const d = new DatabaseSync(file(app))
      try {
        d.exec('pragma busy_timeout = 5000')
        if (!d.prepare("select count(*) n from IntegrationOutbox where kind = 'STRIPE_REFUND' and status in ('PENDING', 'RETRY', 'PROCESSING')").get().n) return
        d.exec("update IntegrationOutbox set nextAttemptAt = 0 where status = 'RETRY'")
      } finally { d.close() }
    }
  },
  orders: ({ app }) => { const d = new DatabaseSync(file(app)); try { return d.prepare('select id, status, priceCents, refundStatus from Booking').all().map(o => ({ ref: o.id, total: o.priceCents, status: o.status === 'CONFIRMED' ? 'paid' : o.status === 'CANCELLED' ? (o.refundStatus === 'REFUNDED' ? 'returned' : 'cancelled') : 'pending' })) } finally { d.close() } },
}
