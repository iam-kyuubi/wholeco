// A small shop with one planted mistake at a time, to measure what the hunt finds. BUG=none is the correct shop.
import http from 'node:http'
import Stripe from 'stripe'
const { PORT, APP_URL, STRIPE_SECRET_KEY, STRIPE_WEBHOOK_SECRET, BUG = 'none' } = process.env
const stripe = new Stripe(STRIPE_SECRET_KEY), orders = new Map()
const ship = o => { o.status = 'paid'; o.fulfilled++ }
async function fulfil(sessionId) {
  const session = await stripe.checkout.sessions.retrieve(sessionId), o = orders.get(session.client_reference_id)
  if (!o || (BUG !== 'trusts_return' && session.payment_status !== 'paid')) return
  o.intent = session.payment_intent
  if (BUG === 'ships_every_time') return ship(o)
  if (BUG === 'check_then_act') { const done = o.fulfilled; await stripe.checkout.sessions.listLineItems(sessionId); if (!done) ship(o); return }
  if (!o.fulfilled && o.status !== 'returned') ship(o)
}
http.createServer(async (q, s) => {
  let raw = ''; for await (const c of q) raw += c
  const end = (code, body = {}) => { s.writeHead(code, { 'content-type': 'application/json' }); s.end(JSON.stringify(body)) }, url = new URL(q.url, APP_URL)
  const handle = async () => {
    if (url.pathname === '/checkout') {
      const { ref, total } = JSON.parse(raw), o = orders.get(ref) ?? { ref, total, status: 'pending', fulfilled: 0 }
      orders.set(ref, o)
      // The mistake: the order takes the new cart while the payment page still asks for the old amount.
      if (BUG === 'total_changes_after_page') o.total = total
      // The correct shop keeps one payment page per order.
      if (o.url && BUG !== 'new_page_every_time') return end(201, { url: o.url })
      const session = await stripe.checkout.sessions.create({ mode: 'payment', client_reference_id: ref, success_url: `${APP_URL}/success?session={CHECKOUT_SESSION_ID}`, line_items: [{ quantity: 1, price_data: { currency: 'sar', unit_amount: total, product_data: { name: 'Order ' + ref } } }] })
      o.session = session.id; o.url = session.url
      return end(201, { url: session.url })
    }
    if (url.pathname === '/success') { await fulfil(url.searchParams.get('session')); return end(200) }
    if (url.pathname === '/webhooks') {
      let event
      if (BUG === 'no_signature_check') event = JSON.parse(raw)
      else if (BUG === 'crashes_on_bad_signature') event = stripe.webhooks.constructEvent(raw, q.headers['stripe-signature'], STRIPE_WEBHOOK_SECRET)
      else try { event = stripe.webhooks.constructEvent(raw, q.headers['stripe-signature'], STRIPE_WEBHOOK_SECRET) } catch { return end(400) }
      const x = event.data.object
      if (/^checkout\.session\.(completed|async_payment_succeeded)$/.test(event.type) && BUG !== 'return_page_only') {
        if (BUG === 'no_signature_check') { const o = orders.get(x.client_reference_id); if (o && x.payment_status === 'paid' && !o.fulfilled) { o.intent = x.payment_intent; ship(o) } }
        else await fulfil(x.id)
      }
      if (event.type === 'charge.refunded' && x.refunded && BUG !== 'ignores_refunds') for (const o of orders.values()) if (o.intent === x.payment_intent) o.status = 'returned'
      return end(200)
    }
    if (url.pathname === '/return') {
      const { ref, amount } = JSON.parse(raw), o = orders.get(ref)
      await stripe.refunds.create({ payment_intent: o.intent, amount }, BUG === 'refund_without_key' ? {} : { idempotencyKey: 'return-' + ref })
      o.status = 'returned'
      return end(200)
    }
    if (url.pathname === '/reconcile') { for (const o of orders.values()) if (!o.fulfilled && o.session && BUG !== 'return_page_only') await fulfil(o.session); return end(200) }
    if (url.pathname === '/orders') return end(200, [...orders.values()])
    end(200)
  }
  // The mistake: an error thrown here is never caught, as with an async Express 4 handler.
  if (BUG === 'crashes_on_bad_signature') await handle()
  else await handle().catch(e => end(502, { error: String(e) }))
}).listen(PORT, '127.0.0.1')
