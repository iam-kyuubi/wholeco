import test from 'node:test'
import assert from 'node:assert/strict'
import Stripe from 'stripe'
import { StripeCompany, API_KEY } from '../src/stripe.mjs'
import { judge } from '../src/laws.mjs'
import subscription from '../examples/subscription.config.mjs'
import { run } from '../src/hunt.mjs'
import { valid, full, schemas } from './schema.mjs'

const open = async (opts = {}, client = {}) => { const c = await new StripeCompany(opts).start(), u = new URL(c.url); c.webhookUrl = null; return { c, stripe: new Stripe(API_KEY, { host: u.hostname, port: u.port, protocol: 'http', ...client }) } }
const monthly = amount => ({ currency: 'sar', unit_amount: amount, recurring: { interval: 'month' }, product_data: { name: 'Plan' } })
const events = async stripe => (await stripe.events.list({ limit: 100 })).data
const allValid = async stripe => (await events(stripe)).forEach(e => valid(e.data.object))

test('the full spec, when given, covers the new objects', { skip: !full && 'no STRIPE_SPEC' }, () => { assert.ok(schemas.dispute && schemas.promotion_code) })

test('a dispute takes the money back, and only a lost one is held against the shop', async () => {
  for (const kind of ['dispute_lost', 'dispute_won']) {
    const { c, stripe } = await open({ faults: [{ point: 'cardholder dispute#1', kind }] })
    try {
      const pi = await stripe.paymentIntents.create({ amount: 900, currency: 'sar', confirm: true, payment_method: 'pm_card_visa' })
      await c.afterStory()
      const [dispute] = (await stripe.disputes.list({ payment_intent: pi.id })).data, charge = await stripe.charges.retrieve(pi.latest_charge)
      assert.deepEqual([dispute.status, dispute.amount, charge.disputed], [kind.slice(8), 900, true]); valid(dispute); valid(charge); await allValid(stripe)
      assert.ok((await events(stripe)).some(e => e.type === 'charge.dispute.closed'))
      if (kind === 'dispute_lost') await assert.rejects(stripe.refunds.create({ payment_intent: pi.id }), e => e.code === 'charge_disputed')
      c.payments[0].order_ref = '1'
      const laws = order => judge(c, [{ ref: '1', total: 900, ...order }]).map(b => b.law)
      assert.deepEqual(laws({ status: 'paid' }), kind === 'dispute_lost' ? ['lost_dispute_ends_access'] : [])
      // Delivered goods cannot be taken back, and closing the order is right too.
      assert.deepEqual([laws({ status: 'paid', fulfilled: 1 }), laws({ status: 'cancelled' })], [[], []])
    } finally { await c.stop() }
  }
})
test('a lost dispute end to end: a shop that handles it is not blamed', async () => {
  const faults = [{ point: 'cardholder dispute#1', kind: 'dispute_lost' }]
  process.env.FRAGILE = '1'
  try {
    assert.deepEqual((await run(subscription, faults)).broken.map(b => b.law), ['lost_dispute_ends_access'])
    delete process.env.FRAGILE
    assert.deepEqual((await run(subscription, faults)).broken, [])
  } finally { delete process.env.FRAGILE }
})

test('a subscription made by the app is incomplete until its first invoice is paid, then renews', async () => {
  const { c, stripe } = await open({ faults: [{ point: 'subscription later#1', kind: 'renews' }] })
  try {
    const customer = await stripe.customers.create({ email: 'a@example.com' }), price = await stripe.prices.create(monthly(3000))
    const sub = await stripe.subscriptions.create({ customer: customer.id, items: [{ price: price.id }], payment_behavior: 'default_incomplete', metadata: { order: '7' }, expand: ['latest_invoice.confirmation_secret'] })
    assert.deepEqual([sub.status, sub.latest_invoice.status, c.payments.length], ['incomplete', 'open', 0]); valid(sub.latest_invoice)
    await c.pay(sub.latest_invoice.confirmation_secret.client_secret)
    const paid = await stripe.subscriptions.retrieve(sub.id, { expand: ['latest_invoice'] })
    assert.deepEqual([paid.status, paid.latest_invoice.status, c.payments.length], ['active', 'paid', 1]); valid({ ...paid, latest_invoice: paid.latest_invoice.id }); valid(paid.latest_invoice)
    await c.laterInLife()
    c.resolve([{ ref: '7', total: 3000 }])
    assert.deepEqual([c.payments.map(p => [p.order_ref, !!p.renewal]), c.memberships[0].renewals.length], [[['7', false], ['7', true]], 1]); await allValid(stripe)
    const atOnce = await stripe.subscriptions.create({ customer: customer.id, items: [{ price: price.id }], default_payment_method: 'pm_card_visa' }); assert.equal(atOnce.status, 'active')
    const trial = await stripe.subscriptions.create({ customer: customer.id, items: [{ price: price.id }], trial_period_days: 7 }); assert.equal(trial.status, 'trialing'); valid(trial)
    await assert.rejects(stripe.subscriptions.create({ customer: customer.id, items: [{ price: price.id }] }), e => e.code === 'resource_missing')
    await assert.rejects(stripe.subscriptions.create({ customer: customer.id, items: [{ price: price.id }], collection_method: 'send_invoice' }), /does not simulate/)
  } finally { await c.stop() }
})
test('an app pinned to an older version finds the PaymentIntent on the invoice', async () => {
  const { c, stripe } = await open({}, { apiVersion: '2024-06-20' })
  try {
    const customer = await stripe.customers.create({})
    const sub = await stripe.subscriptions.create({ customer: customer.id, items: [{ price_data: { currency: 'sar', unit_amount: 500, recurring: { interval: 'month' }, product: (await stripe.products.create({ name: 'P' })).id } }], payment_behavior: 'default_incomplete', expand: ['latest_invoice.payment_intent'] })
    await c.pay(sub.latest_invoice.payment_intent.client_secret)
    assert.equal((await stripe.subscriptions.retrieve(sub.id)).status, 'active')
  } finally { await c.stop() }
})

const subscribed = async (stripe, c) => {
  const customer = await stripe.customers.create({}), price = await stripe.prices.create(monthly(3000))
  return stripe.subscriptions.create({ customer: customer.id, items: [{ price: price.id }], default_payment_method: 'pm_card_visa' })
}
test('always_invoice charges the difference at once', async () => {
  const { c, stripe } = await open()
  try {
    const sub = await subscribed(stripe, c), pro = await stripe.prices.create(monthly(9000))
    await stripe.subscriptions.update(sub.id, { items: [{ id: sub.items.data[0].id, price: pro.id }], proration_behavior: 'always_invoice' })
    const invoice = await stripe.invoices.retrieve((await stripe.subscriptions.retrieve(sub.id)).latest_invoice); valid(invoice); await allValid(stripe)
    assert.deepEqual([invoice.billing_reason, invoice.amount_paid, c.payments[1].amount, c.payments[1].renewal], ['subscription_update', 6000, 6000, true])
    c.resolve([{ ref: sub.id, payment: sub.id }])
    assert.deepEqual(judge(c, [{ ref: sub.id, total: 3000, status: 'paid' }]), [])
  } finally { await c.stop() }
})
test('a new billing interval starts a new period and bills it at once', async () => {
  const { c, stripe } = await open({ faults: [{ point: 'subscription later#1', kind: 'renews' }] })
  try {
    const sub = await subscribed(stripe, c), yearly = await stripe.prices.create({ ...monthly(30000), recurring: { interval: 'year' } })
    const changed = await stripe.subscriptions.update(sub.id, { items: [{ id: sub.items.data[0].id, price: yearly.id }] }), item = changed.items.data[0]
    assert.deepEqual([item.current_period_end - item.current_period_start, c.payments[1].amount], [365 * 86400, 27000]); valid(changed)
    c.snapshot = async () => [{ ref: sub.id, total: 3000, status: 'paid', paid_until: item.current_period_end }]
    await c.laterInLife(); c.resolve([{ ref: sub.id, payment: sub.id }])
    const after = await stripe.subscriptions.retrieve(sub.id)
    assert.equal(c.payments.at(-1).amount, 30000); await allValid(stripe)
    // A year bought by one yearly renewal is not counted twice.
    assert.deepEqual(judge(c, [{ ref: sub.id, total: 3000, status: 'paid', paid_until: after.items.data[0].current_period_end }]), [])
  } finally { await c.stop() }
})
test('a promotion code takes its coupon off, on checkout and on subscriptions', async () => {
  const { c, stripe } = await open({ coupons: { HALF: { percent_off: 50, duration: 'forever' } } })
  try {
    const code = await stripe.promotionCodes.create({ promotion: { type: 'coupon', coupon: 'HALF' }, code: 'SPRING' }); valid(code)
    assert.deepEqual((await stripe.promotionCodes.list({ code: 'SPRING' })).data.map(x => x.id), [code.id])
    const s = await stripe.checkout.sessions.create({ mode: 'payment', success_url: 'http://127.0.0.1/ok', line_items: [{ quantity: 1, price_data: { currency: 'sar', unit_amount: 1000, product_data: { name: 'Tea' } } }], discounts: [{ promotion_code: code.id }] })
    assert.equal(s.amount_total, 500); valid(s)
    const customer = await stripe.customers.create({})
    await stripe.subscriptions.create({ customer: customer.id, items: [{ price: (await stripe.prices.create(monthly(3000))).id }], discounts: [{ promotion_code: code.id }], default_payment_method: 'pm_card_visa' })
    assert.equal(c.payments[0].amount, 1500)
    await assert.rejects(stripe.promotionCodes.create({ promotion: { type: 'coupon', coupon: 'HALF' }, max_redemptions: 1 }), /does not simulate/)
  } finally { await c.stop() }
})
