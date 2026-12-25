// Cuts the parts we need out of Stripe's MIT-licensed OpenAPI repository. Usage: node tools/build-stripe.mjs <spec3.json> <fixtures3.json>
import { readFileSync, writeFileSync } from 'node:fs'
const [spec, fix] = process.argv.slice(2).map(f => JSON.parse(readFileSync(f, 'utf8')))
const S = spec.components.schemas, OBJECTS = ['payment_intent', 'checkout.session', 'charge', 'refund', 'customer', 'product', 'price', 'event', 'item', 'payment_method', 'coupon', 'tax_rate', 'subscription', 'subscription_item', 'invoice', 'dispute', 'promotion_code']
const OPS = { 'checkout.session': '/v1/checkout/sessions', payment_intent: '/v1/payment_intents', 'payment_intent.update': '/v1/payment_intents/{intent}', 'payment_intent.confirm': '/v1/payment_intents/{intent}/confirm', 'payment_intent.capture': '/v1/payment_intents/{intent}/capture', 'payment_intent.cancel': '/v1/payment_intents/{intent}/cancel', 'checkout.session.expire': '/v1/checkout/sessions/{session}/expire', refund: '/v1/refunds', customer: '/v1/customers', product: '/v1/products', price: '/v1/prices', coupon: '/v1/coupons', tax_rate: '/v1/tax_rates', 'subscription.update': '/v1/subscriptions/{subscription_exposed_id}', subscription: '/v1/subscriptions', promotion_code: '/v1/promotion_codes' }
const params = Object.fromEntries(Object.entries(OPS).map(([k, p]) => [k, Object.keys(spec.paths[p].post.requestBody.content['application/x-www-form-urlencoded'].schema.properties)]))
// Base objects: every field Stripe marks nullable starts as null, optional fields are left out, the rest comes from Stripe's fixture.
const objects = Object.fromEntries(OBJECTS.map(k => {
  const out = {}
  for (const [f, s] of Object.entries(S[k].properties)) {
    if (s.nullable) out[f] = null
    else if (S[k].required?.includes(f)) out[f] = fix.resources[k][f]
  }
  return [k, out]
}))
writeFileSync('src/stripe-shapes.json', JSON.stringify({ source: 'github.com/stripe/openapi (MIT, Copyright (c) 2011- Stripe, Inc.)', version: spec.info.version, params, objects }))
// Schemas for the contract test. References to whole expandable objects are left as plain IDs.
const keep = {}
const cut = s => {
  if (Array.isArray(s)) return s.map(cut)
  if (!s || typeof s !== 'object') return s
  if (s['x-expansionResources']) return { type: 'string', nullable: s.nullable }
  if (s.$ref) { const n = s.$ref.split('/').pop(); if (!(n in keep)) { keep[n] = 1; keep[n] = cut(S[n]) } return { $ref: n } }
  const o = {}; for (const k of ['type', 'nullable', 'enum', 'required', 'maxLength']) if (k in s) o[k] = s[k]
  if (s.properties) o.properties = Object.fromEntries(Object.entries(s.properties).map(([k, v]) => [k, cut(v)]))
  if (s.items) o.items = cut(s.items); if (s.anyOf) o.anyOf = cut(s.anyOf)
  return o
}
for (const n of OBJECTS) cut({ $ref: '/' + n })
writeFileSync('test/stripe-schema.json', JSON.stringify({ source: 'github.com/stripe/openapi (MIT, Copyright (c) 2011- Stripe, Inc.)', version: spec.info.version, schemas: keep }))
console.log(Object.keys(keep).length, 'schemas')
