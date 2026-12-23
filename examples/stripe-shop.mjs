// A shop written with the official Stripe library and nothing specific to wholeco. FRAGILE=1 has common mistakes.
import http from 'node:http'
import Stripe from 'stripe'
const { PORT, APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, FRAGILE } = process.env
const stripe = new Stripe(STRIPE_SECRET_KEY), orders = new Map()
const ship = order => { order.status = 'paid'; order.fulfilled++ }
async function fulfil(sessionId) {
  const session = await stripe.checkout.sessions.retrieve(sessionId), order = orders.get(session.client_reference_id)
  if (!order || session.payment_status !== 'paid') return
  order.intent = session.payment_intent
  if (FRAGILE) {
    const already = order.fulfilled
    await stripe.checkout.sessions.listLineItems(sessionId) // time passes between the check and the delivery
    if (!already) ship(order)
  } else if (!order.fulfilled) ship(order)
}
http.createServer(async (q, s) => {
  let raw = ''; for await (const c of q) raw += c
  const end = (code, body = {}) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(body)) }, url = new URL(q.url, APP_URL)
  try {
    if (url.pathname === '/checkout') {
      const { ref, total } = JSON.parse(raw), order = { ref, total, status: 'pending', fulfilled: 0 }
      orders.set(ref, order)
      const session = await stripe.checkout.sessions.create({ mode: 'payment', client_reference_id: ref, success_url: `${APP_URL}/success?session={CHECKOUT_SESSION_ID}`, line_items: [{ quantity: 1, price_data: { currency: 'sar', unit_amount: total, product_data: { name: 'Order ' + ref } } }] })
      order.session = session.id
      return end(201, { url: session.url })
    }
    if (url.pathname === '/success') { await fulfil(url.searchParams.get('session')); return end(200) }
    if (url.pathname === '/webhooks') {
      let event; try { event = stripe.webhooks.constructEvent(raw, q.headers['stripe-signature'], STRIPE_WEBHOOK_SECRET) } catch { return end(400) }
      if (/^checkout\.session\.(completed|async_payment_succeeded)$/.test(event.type)) await fulfil(event.data.object.id)
      const o = event.type === 'charge.refunded' && event.data.object.refunded && [...orders.values()].find(o => o.intent === event.data.object.payment_intent)
      if (o && !FRAGILE) o.status = 'returned'
      return end(200)
    }
    if (url.pathname === '/return') {
      const { ref, amount } = JSON.parse(raw), order = orders.get(ref)
      await stripe.refunds.create({ payment_intent: order.intent, amount }, FRAGILE ? {} : { idempotencyKey: 'return-' + ref })
      order.status = 'returned'
      return end(200)
    }
    if (url.pathname === '/reconcile') { if (!FRAGILE) for (const o of orders.values()) if (!o.fulfilled && o.session) await fulfil(o.session); return end(200) }
    if (url.pathname === '/orders') return end(200, [...orders.values()])
    end(200)
  } catch (e) { end(502, { error: String(e) }) }
}).listen(PORT, '127.0.0.1')
