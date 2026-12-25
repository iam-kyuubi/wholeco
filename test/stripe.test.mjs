import test from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { readFileSync } from 'node:fs'
import Stripe from 'stripe'
import { StripeCompany, WEBHOOK_SECRET, API_KEY, parseForm } from '../src/stripe.mjs'

// Every object we return is checked against Stripe's own published schema.
const { schemas } = JSON.parse(readFileSync(new URL('./stripe-schema.json', import.meta.url), 'utf8'))
function check(v, s, at) {
  if (s.$ref) return check(v, schemas[s.$ref], at)
  if (v === null) return s.nullable ? [] : [`${at} is null`]
  if (s.anyOf) { const tries = s.anyOf.map(x => check(v, x, at)); return tries.some(t => !t.length) ? [] : tries[0] }
  if (s.enum && !s.enum.includes(v)) return [`${at}: ${v} is not allowed`]
  const type = Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
  if (s.type && s.type !== type && !(s.type === 'number' && type === 'integer')) return [`${at} should be ${s.type}, got ${type}`]
  if (type === 'array') return v.flatMap((x, i) => check(x, s.items ?? {}, `${at}[${i}]`))
  if (type !== 'object' || !s.properties) return []
  return [...(s.required ?? []).filter(k => v[k] === undefined).map(k => `${at}.${k} is missing`), ...Object.keys(v).filter(k => v[k] !== undefined).flatMap(k => s.properties[k] ? check(v[k], s.properties[k], `${at}.${k}`) : [`${at}.${k} is not in the schema`])]
}
const valid = o => assert.deepEqual(check(JSON.parse(JSON.stringify(o)), schemas[o.object], o.object), [])
const open = async (opts = {}, client = {}) => { const c = await new StripeCompany(opts).start(), u = new URL(c.url); return { c, stripe: new Stripe(API_KEY, { host: u.hostname, port: u.port, protocol: 'http', ...client }) } }
const line = { quantity: 2, price_data: { currency: 'sar', unit_amount: 500, product_data: { name: 'Tea' } } }

test('the checker itself rejects wrong objects', () => { assert.ok(check({ object: 'refund', amount: 'x' }, schemas.refund, 'r').length > 1) })
test('objects match the published schema, before and after payment', async () => {
  const { c, stripe } = await open()
  try {
    const customer = await stripe.customers.create({ email: 'a@example.com', metadata: { n: '1' } }), product = await stripe.products.create({ name: 'Tea' }), price = await stripe.prices.create({ currency: 'sar', unit_amount: 700, product: product.id })
    let s = await stripe.checkout.sessions.create({ mode: 'payment', customer: customer.id, success_url: 'http://127.0.0.1/ok', line_items: [line, { price: price.id, quantity: 1 }], shipping_options: [{ shipping_rate_data: { display_name: 'Post', type: 'fixed_amount', fixed_amount: { amount: 200, currency: 'sar' } } }], payment_intent_data: { metadata: { order_id: '9' } } })
    assert.equal(s.amount_total, 1900); [customer, product, price, s].forEach(valid)
    c.webhookUrl = null; await c.pay(s.id).catch(() => {})
    s = await stripe.checkout.sessions.retrieve(s.id, { expand: ['payment_intent.latest_charge', 'line_items'] })
    assert.equal(s.payment_status, 'paid'); assert.equal(s.payment_intent.metadata.order_id, '9'); assert.equal(s.line_items.data.length, 2)
    const pi = await stripe.paymentIntents.retrieve(s.payment_intent.id), ch = await stripe.charges.retrieve(pi.latest_charge), refund = await stripe.refunds.create({ payment_intent: pi.id, amount: 300 })
    const done = await stripe.checkout.sessions.retrieve(s.id), items = await stripe.checkout.sessions.listLineItems(s.id), after = await stripe.charges.retrieve(ch.id)
    assert.equal(after.amount_refunded, 300); [pi, ch, refund, done, after, ...items.data, ...(await stripe.events.list({ limit: 50 })).data.filter(e => valid(e.data.object) ?? true)].forEach(valid)
    const all = []; for await (const e of stripe.events.list({ limit: 1 })) all.push(e.id); assert.equal(new Set(all).size, all.length)
  } finally { await c.stop() }
})
test('money rules: capture, cancel, refund limits, declines, unknown parameters', async () => {
  const { c, stripe } = await open(), refuses = (p, code) => assert.rejects(p, e => e.code === code || assert.fail(`${e.code}: ${e.message}`))
  try {
    const pi = await stripe.paymentIntents.create({ amount: 900, currency: 'sar', capture_method: 'manual', confirm: true, payment_method: 'pm_card_visa' }); valid(pi)
    assert.equal(pi.status, 'requires_capture'); assert.equal(c.payments.length, 0)
    assert.equal((await stripe.paymentIntents.capture(pi.id, { amount_to_capture: 800 })).amount_received, 800)
    await stripe.refunds.create({ payment_intent: pi.id }); await refuses(stripe.refunds.create({ payment_intent: pi.id }), 'charge_already_refunded')
    await refuses(stripe.paymentIntents.cancel(pi.id), 'payment_intent_unexpected_state')
    await refuses(stripe.paymentIntents.create({ amount: 900, currency: 'sar', confirm: true, payment_method: 'pm_card_chargeDeclined' }), 'card_declined')
    await refuses(stripe.customers.create({ nope: 1 }), 'parameter_unknown'); await refuses(stripe.paymentIntents.retrieve('pi_0'), 'resource_missing')
    await assert.rejects(stripe.payouts.list(), /does not simulate/); assert.equal(c.unsupported.size, 1)
  } finally { await c.stop() }
})
test('retries: one key means one refund, a changed body is refused, a saved 500 stays a 500', async () => {
  const { c, stripe } = await open({ faults: [{ point: 'request payment_intent#1', kind: 'lost_reply' }, { point: 'request payment_intent#3', kind: 'error_500' }] })
  try {
    const p = { amount: 100, currency: 'sar', confirm: true, payment_method: 'pm_card_visa' }
    await stripe.paymentIntents.create(p); assert.equal(c.payments.length, 1, 'the library retries a lost reply safely')
    const a = await stripe.paymentIntents.create(p, { idempotencyKey: 'k' }), b = await stripe.paymentIntents.create(p, { idempotencyKey: 'k' }); assert.equal(a.id, b.id)
    await assert.rejects(stripe.paymentIntents.create({ ...p, amount: 200 }, { idempotencyKey: 'k' }), e => e.type === 'StripeIdempotencyError')
    for (let i = 0; i < 2; i++) await assert.rejects(stripe.paymentIntents.create(p, { idempotencyKey: 'z' }), e => e.statusCode === 500)
    assert.equal(c.payments.length, 2)
  } finally { await c.stop() }
})
test('webhooks pass the official signature check and retry with the same event ID', async () => {
  const got = [], srv = http.createServer(async (q, s) => { let raw = ''; for await (const x of q) raw += x; if (q.url === '/hook') got.push(Stripe.webhooks.constructEvent(raw, q.headers['stripe-signature'], WEBHOOK_SECRET)); s.writeHead(got.length === 1 ? 500 : 200); s.end() })
  await new Promise(r => srv.listen(0, '127.0.0.1', r)); const { c, stripe } = await open()
  try {
    const app = `http://127.0.0.1:${srv.address().port}`; c.webhookUrl = app + '/hook'
    const s = await stripe.checkout.sessions.create({ success_url: app + '/ok', line_items: [line] }); await c.pay(s.url); await c.settled()
    const mine = got.filter(e => e.type === 'checkout.session.completed'), retried = got.filter(e => e.id === got[0].id)
    assert.equal(mine[0].data.object.id, s.id); assert.equal(retried.length, 2)
    const out = await stripe.checkout.sessions.create({ success_url: 'https://example.com/ok', line_items: [line] }); await assert.rejects(c.pay(out.url), /outside the app/)
  } finally { await c.settled(); await c.stop(); srv.close() }
})
test('live keys are refused', async () => { const { c } = await open(); try { const r = await fetch(c.url + '/v1/customers', { headers: { authorization: 'Bearer ' + ['sk', 'live', 'x'].join('_') } }); assert.equal(r.status, 401) } finally { await c.stop() } })
test('form parser', () => { assert.equal(JSON.stringify(parseForm('a[0][b]=1&a[1][b]=2&c[]=x&c[]=y')), '{"a":{"0":{"b":"1"},"1":{"b":"2"}},"c":{"0":"x","1":"y"}}'); parseForm('__proto__[x]=1'); assert.equal({}.x, undefined) })
test('coupons and tax rates change the total the way the schema describes them', async () => {
  const { c, stripe } = await open({ coupons: { TEN: { percent_off: 10 } } })
  try {
    const vat = await stripe.taxRates.create({ display_name: 'VAT', percentage: 15, inclusive: false }), incl = await stripe.taxRates.create({ display_name: 'VAT in', percentage: 15, inclusive: true })
    const off = await stripe.coupons.create({ amount_off: 100, currency: 'sar' }); [vat, incl, off].forEach(valid)
    const make = (rate, coupon) => stripe.checkout.sessions.create({ mode: 'payment', success_url: 'http://127.0.0.1/ok', line_items: [{ ...line, tax_rates: [rate] }], discounts: [{ coupon }] })
    const a = await make(vat.id, 'TEN'), b = await make(incl.id, off.id); [a, b].forEach(valid)
    assert.deepEqual([a.amount_total, a.total_details.amount_discount, a.total_details.amount_tax], [1035, 100, 135])
    assert.deepEqual([b.amount_total, b.total_details.amount_tax], [900, 117])
  } finally { await c.stop() }
})
test('a subscription: created by checkout, updated, cancelled, and matching the schema', async () => {
  const { c, stripe } = await open({ events: ['customer.subscription.deleted'] })
  try {
    const s = await stripe.checkout.sessions.create({ mode: 'subscription', success_url: 'http://127.0.0.1/ok', subscription_data: { metadata: { order: '1' } }, line_items: [{ quantity: 1, price_data: { currency: 'sar', unit_amount: 3000, recurring: { interval: 'month' }, product_data: { name: 'Pro' } } }] })
    c.webhookUrl = null; await c.pay(s.id).catch(() => {})
    const done = await stripe.checkout.sessions.retrieve(s.id, { expand: ['subscription.latest_invoice'] }), sub = await stripe.subscriptions.retrieve(done.subscription.id), invoice = await stripe.invoices.retrieve(sub.latest_invoice)
    assert.deepEqual([done.payment_status, sub.status, sub.metadata.order, invoice.status, c.payments.length], ['paid', 'active', '1', 'paid', 1]);[sub, invoice, ...sub.items.data].forEach(valid)
    assert.equal((await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true })).cancel_at_period_end, true)
    const gone = await stripe.subscriptions.cancel(sub.id); valid(gone); assert.equal(gone.status, 'canceled')
  } finally { await c.stop() }
})
test('an older pinned API version gets the older subscription shape; prices are found by lookup key', async () => {
  const { c, stripe } = await open({ prices: { price_pro: { currency: 'sar', unit_amount: 3000, recurring: { interval: 'month' }, lookup_key: 'pro' } } }, { apiVersion: '2024-06-20' })
  try {
    assert.deepEqual((await stripe.prices.list({ lookup_keys: ['pro'] })).data.map(p => p.id), ['price_pro'])
    const s = await stripe.checkout.sessions.create({ mode: 'subscription', success_url: 'http://127.0.0.1/ok', line_items: [{ price: 'price_pro', quantity: 1 }] })
    c.webhookUrl = null; await c.pay(s.id).catch(() => {})
    const sub = await stripe.subscriptions.retrieve((await stripe.checkout.sessions.retrieve(s.id)).subscription), invoice = await stripe.invoices.retrieve(sub.latest_invoice)
    assert.ok(sub.current_period_end > sub.current_period_start)
    assert.deepEqual([sub.items.data[0].plan.id, invoice.subscription], ['price_pro', sub.id])
    await stripe.subscriptions.cancel(sub.id)
    assert.equal((await stripe.subscriptions.list()).data.length, 0); assert.equal((await stripe.subscriptions.list({ status: 'all' })).data.length, 1)
  } finally { await c.stop() }
})
const monthly = amount => ({ currency: 'sar', unit_amount: amount, recurring: { interval: 'month' }, product_data: { name: 'Plan' } })
const subscribed = async (stripe, c, extra = {}) => {
  const s = await stripe.checkout.sessions.create({ mode: 'subscription', success_url: 'http://127.0.0.1/ok', line_items: [{ quantity: 1, price_data: monthly(3000) }], ...extra })
  c.webhookUrl = null; await c.pay(s.id).catch(() => {})
  const done = await stripe.checkout.sessions.retrieve(s.id)
  return { done, sub: await stripe.subscriptions.retrieve(done.subscription) }
}
test('a trial charges nothing, then converts into a paid period', async () => {
  const { c, stripe } = await open({ faults: [{ point: 'subscription later#1', kind: 'renews' }] })
  try {
    const { done, sub } = await subscribed(stripe, c, { subscription_data: { trial_period_days: 14 } })
    assert.deepEqual([done.amount_total, done.payment_status, sub.status, sub.trial_end - sub.trial_start, c.payments.length], [0, 'no_payment_required', 'trialing', 14 * 86400, 0]); [done, sub].forEach(valid)
    valid(await stripe.invoices.retrieve(sub.latest_invoice))
    await c.laterInLife()
    const after = await stripe.subscriptions.retrieve(sub.id), invoice = await stripe.invoices.retrieve(after.latest_invoice)
    assert.deepEqual([after.status, invoice.billing_reason, invoice.amount_paid, c.payments.length, after.items.data[0].current_period_start], ['active', 'subscription_cycle', 3000, 1, sub.trial_end]); [after, invoice].forEach(valid)
    assert.deepEqual([invoice.period_end, invoice.lines.data[0].period.end], [sub.trial_end, after.items.data[0].current_period_end])
    ;(await stripe.events.list({ limit: 50 })).data.forEach(e => valid(e.data.object))
  } finally { await c.stop() }
})
test('a plan change swaps the price, and the renewal adds the proration to the new one', async () => {
  const { c, stripe } = await open({ faults: [{ point: 'subscription later#1', kind: 'renews' }] })
  try {
    const { sub } = await subscribed(stripe, c), pro = await stripe.prices.create(monthly(9000)), yearly = await stripe.prices.create({ ...monthly(9000), recurring: { interval: 'year' } })
    const item = sub.items.data[0].id
    const changed = await stripe.subscriptions.update(sub.id, { items: [{ id: item, price: pro.id }] }); valid(changed)
    assert.deepEqual([changed.items.data.length, changed.items.data[0].id, changed.items.data[0].price.id, c.payments.length], [1, item, pro.id, 1])
    await assert.rejects(stripe.subscriptions.update(sub.id, { items: [{ id: item, price: pro.id }], proration_behavior: 'always_invoice' }), /does not simulate/)
    await assert.rejects(stripe.subscriptions.update(sub.id, { items: [{ id: item, price: yearly.id }] }), /does not simulate/)
    await c.laterInLife()
    const invoice = await stripe.invoices.retrieve((await stripe.subscriptions.retrieve(sub.id)).latest_invoice); valid(invoice)
    // The new price, plus the difference for the whole period that had barely started.
    assert.equal(invoice.amount_paid, 9000 + 9000 - sub.items.data[0].price.unit_amount)
    assert.equal(invoice.lines.data.filter(l => l.parent.subscription_item_details.proration).length, 2)
  } finally { await c.stop() }
})
