// A membership written with the official Stripe library. FRAGILE=1 never takes access away, not even after a lost dispute. TRIAL=1 starts with 14 free days.
// BUG=adds_days counts days per invoice event, and BUG=cuts_off removes access whenever the subscription changes.
import http from 'node:http'
import Stripe from 'stripe'
const { PORT, APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, FRAGILE, TRIAL, BUG } = process.env
const stripe = new Stripe(STRIPE_SECRET_KEY), members = new Map()
async function activate(sessionId) {
  const s = await stripe.checkout.sessions.retrieve(sessionId), m = members.get(s.client_reference_id)
  if (!m || !['paid', 'no_payment_required'].includes(s.payment_status)) return
  const sub = await stripe.subscriptions.retrieve(s.subscription)
  if (sub.status === 'active' || sub.status === 'trialing') Object.assign(m, { status: 'paid', subscription: sub.id, customer: sub.customer, paid_until: Math.max(m.paid_until ?? 0, sub.items.data[0].current_period_end) })
}
http.createServer(async (q, s) => {
  let raw = ''; for await (const c of q) raw += c
  const end = (code, body = {}) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(body)) }, url = new URL(q.url, APP_URL)
  try {
    if (url.pathname === '/join') {
      const { ref } = JSON.parse(raw), m = members.get(ref) ?? { ref, total: 3000, status: 'pending' }
      members.set(ref, m)
      if (!m.url) m.url = (await stripe.checkout.sessions.create({ mode: 'subscription', client_reference_id: ref, success_url: `${APP_URL}/success?session={CHECKOUT_SESSION_ID}`, ...(TRIAL && { subscription_data: { trial_period_days: 14 } }), line_items: [{ quantity: 1, price_data: { currency: 'sar', unit_amount: 3000, recurring: { interval: 'month' }, product_data: { name: 'Membership' } } }] })).url
      return end(201, { url: m.url })
    }
    if (url.pathname === '/success') { await activate(url.searchParams.get('session')); return end(200) }
    if (url.pathname === '/webhooks') {
      let event; try { event = stripe.webhooks.constructEvent(raw, q.headers['stripe-signature'], STRIPE_WEBHOOK_SECRET) } catch { return end(400) }
      if (event.type === 'checkout.session.completed') await activate(event.data.object.id)
      if (event.type === 'customer.subscription.deleted' && !FRAGILE) for (const m of members.values()) if (m.subscription === event.data.object.id) m.status = 'cancelled'
      if (event.type === 'customer.subscription.updated' && BUG === 'cuts_off') for (const m of members.values()) if (m.subscription === event.data.object.id) m.status = 'pending'
      const dispute = event.data.object
      if (event.type === 'charge.dispute.closed' && dispute.status === 'lost' && !FRAGILE) {
        const { customer } = await stripe.paymentIntents.retrieve(dispute.payment_intent)
        for (const m of members.values()) if (m.customer === customer) m.status = 'cancelled'
      }
      if (event.type === 'invoice.paid' && event.data.object.billing_reason === 'subscription_cycle') {
        const invoice = event.data.object
        for (const m of members.values()) if (m.subscription === invoice.parent.subscription_details.subscription) {
          // The end of the paid time is on the invoice line. Setting it twice changes nothing.
          m.paid_until = BUG === 'adds_days' ? m.paid_until + 30 * 86400 : Math.max(m.paid_until, invoice.lines.data[0].period.end)
        }
      }
      return end(200)
    }
    if (url.pathname === '/members') return end(200, [...members.values()])
    end(200)
  } catch (e) { end(502, { error: String(e) }) }
}).listen(PORT, '127.0.0.1')
