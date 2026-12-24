// A membership written with the official Stripe library. FRAGILE=1 never takes access away.
import http from 'node:http'
import Stripe from 'stripe'
const { PORT, APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, FRAGILE } = process.env
const stripe = new Stripe(STRIPE_SECRET_KEY), members = new Map()
async function activate(sessionId) {
  const s = await stripe.checkout.sessions.retrieve(sessionId), m = members.get(s.client_reference_id)
  if (!m || s.payment_status !== 'paid') return
  const sub = await stripe.subscriptions.retrieve(s.subscription)
  if (sub.status === 'active') Object.assign(m, { status: 'paid', subscription: sub.id })
}
http.createServer(async (q, s) => {
  let raw = ''; for await (const c of q) raw += c
  const end = (code, body = {}) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(body)) }, url = new URL(q.url, APP_URL)
  try {
    if (url.pathname === '/join') {
      const { ref } = JSON.parse(raw), m = members.get(ref) ?? { ref, total: 3000, status: 'pending' }
      members.set(ref, m)
      if (!m.url) m.url = (await stripe.checkout.sessions.create({ mode: 'subscription', client_reference_id: ref, success_url: `${APP_URL}/success?session={CHECKOUT_SESSION_ID}`, line_items: [{ quantity: 1, price_data: { currency: 'sar', unit_amount: 3000, recurring: { interval: 'month' }, product_data: { name: 'Membership' } } }] })).url
      return end(201, { url: m.url })
    }
    if (url.pathname === '/success') { await activate(url.searchParams.get('session')); return end(200) }
    if (url.pathname === '/webhooks') {
      let event; try { event = stripe.webhooks.constructEvent(raw, q.headers['stripe-signature'], STRIPE_WEBHOOK_SECRET) } catch { return end(400) }
      if (event.type === 'checkout.session.completed') await activate(event.data.object.id)
      if (event.type === 'customer.subscription.deleted' && !FRAGILE) for (const m of members.values()) if (m.subscription === event.data.object.id) m.status = 'cancelled'
      return end(200)
    }
    if (url.pathname === '/members') return end(200, [...members.values()])
    end(200)
  } catch (e) { end(502, { error: String(e) }) }
}).listen(PORT, '127.0.0.1')
