// A Stripe-compatible gateway for one-time payments, built from Stripe's MIT-licensed OpenAPI description and public docs.
// Anything outside this list answers 501 and is reported, so an unsimulated call can never count as a pass.
import { createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Company, sleep } from './company.mjs'

const SHAPES = JSON.parse(readFileSync(new URL('./stripe-shapes.json', import.meta.url), 'utf8'))
export const WEBHOOK_SECRET = 'whsec_wholeco_test', API_KEY = 'sk_test_wholeco'
export const EVENTS = ['checkout.session.completed', 'payment_intent.succeeded', 'charge.refunded']
const PREFIX = { payment_intent: 'pi_', 'checkout.session': 'cs_test_', charge: 'ch_', refund: 're_', customer: 'cus_', product: 'prod_', price: 'price_', event: 'evt_', item: 'li_', payment_method: 'pm_' }
// Real API calls take time. With instant answers, two handlers never overlap and double deliveries stay hidden.
const LATENCY_MS = 40
const INSTANT = new Set(['card', 'link', 'paypal', 'cashapp', 'alipay', 'amazon_pay', 'revolut_pay', 'klarna', 'affirm', 'afterpay_clearpay', 'ideal', 'bancontact', 'eps', 'p24', 'blik', 'wechat_pay', 'grabpay', 'twint', 'mobilepay'])
const now = () => Math.floor(Date.now() / 1000)
const newId = kind => PREFIX[kind] + randomBytes(12).toString('hex')
const make = (kind, values) => ({ ...structuredClone(SHAPES.objects[kind]), id: newId(kind), created: now(), ...values })
// What Stripe itself sends, so an app that filters unknown clients treats these the same way.
const USER_AGENT = 'Stripe/1.0 (+https://stripe.com/docs/webhooks)'
export const stripeSign = (body, t = now(), secret = WEBHOOK_SECRET) => `t=${t},v1=${createHmac('sha256', secret).update(`${t}.${body}`).digest('hex')}`

class StripeError extends Error { constructor(status, message, extra = {}) { super(message); Object.assign(this, { status, body: { type: 'invalid_request_error', message, ...extra } }) } }
const fail = (message, param, code, status = 400) => { throw new StripeError(status, message, { ...(param && { param }), ...(code && { code }) }) }

// a[b][0][c]=1  ->  { a: { b: { 0: { c: '1' } } } }
export function parseForm(text) {
  const out = Object.create(null)
  for (const [key, value] of new URLSearchParams(text)) {
    const path = key.replace(/\]/g, '').split('['); let at = out
    path.forEach((k, i) => {
      if (k === '') k = String(Object.keys(at).length)
      if (i === path.length - 1) at[k] = value
      else at = at[k] && typeof at[k] === 'object' ? at[k] : (at[k] = Object.create(null))
    })
  }
  return out
}
const list = x => x ? Object.values(x) : [], yes = x => x === 'true' || x === true, plain = x => ({ ...x })
const int = (v, name) => { if (!/^\d+$/.test(String(v))) fail(`Invalid integer: ${v}`, name, 'parameter_invalid_integer'); return Number(v) }

const HANDLED = {
  'checkout.session': 'mode line_items success_url cancel_url return_url ui_mode shipping_options client_reference_id customer customer_email metadata payment_intent_data expand payment_method_types shipping_address_collection locale submit_type automatic_tax billing_address_collection customer_creation currency expires_at',
  payment_intent: 'amount currency customer description metadata confirm capture_method payment_method automatic_payment_methods payment_method_types receipt_email return_url off_session expand setup_future_usage error_on_requires_action use_stripe_sdk statement_descriptor statement_descriptor_suffix shipping',
  'payment_intent.update': 'amount currency customer description metadata payment_method receipt_email expand', 'payment_intent.confirm': 'payment_method return_url expand client_secret off_session receipt_email', 'payment_intent.capture': 'amount_to_capture expand', 'payment_intent.cancel': 'cancellation_reason expand', 'checkout.session.expire': 'expand',
  refund: 'payment_intent charge amount reason metadata expand', customer: 'email name phone description metadata expand', product: 'name description metadata active images expand', price: 'currency unit_amount product product_data metadata nickname active lookup_key expand',
}
const POSTS = [
  [/^\/v1\/checkout\/sessions$/, 'checkout.session', 'createSession'], [/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/, 'checkout.session.expire', 'expireSession'],
  [/^\/v1\/payment_intents$/, 'payment_intent', 'createIntent'], [/^\/v1\/payment_intents\/([^/]+)\/confirm$/, 'payment_intent.confirm', 'confirmIntent'], [/^\/v1\/payment_intents\/([^/]+)\/capture$/, 'payment_intent.capture', 'captureIntent'], [/^\/v1\/payment_intents\/([^/]+)\/cancel$/, 'payment_intent.cancel', 'cancelIntent'], [/^\/v1\/payment_intents\/([^/]+)$/, 'payment_intent.update', 'updateIntent'],
  [/^\/v1\/refunds$/, 'refund', 'createRefund'], [/^\/v1\/customers$/, 'customer', 'createCustomer'], [/^\/v1\/products$/, 'product', 'createProduct'], [/^\/v1\/prices$/, 'price', 'createPrice'],
]
const LISTS = { '/v1/checkout/sessions': ['checkout.session', ['payment_intent', 'customer', 'status']], '/v1/payment_intents': ['payment_intent', ['customer']], '/v1/refunds': ['refund', ['payment_intent', 'charge']], '/v1/charges': ['charge', ['payment_intent', 'customer']], '/v1/customers': ['customer', ['email']], '/v1/products': ['product', ['active']], '/v1/prices': ['price', ['product', 'active']], '/v1/events': ['event', ['type']] }
const GETS = [/^\/v1\/(?:checkout\/sessions|payment_intents|refunds|charges|customers|products|prices|events|payment_methods)\/([^/]+)$/]
const KINDS = {
  request: ['lost_reply', 'lost_request', 'error_500', 'offline'],
  webhook: ['early', 'duplicate', 'burst', 'overlap', 'overlap_later', 'repeat', 'late', 'drop'],
  hook: ['race', 'duplicate', 'burst', 'overlap', 'overlap_later', 'repeat', 'late', 'drop'],
  forger: ['forged'],
  customer: ['closed_tab', 'refresh'],
  bank: ['delayed_ok', 'delayed_fail'],
  owner: ['dashboard_refund'],
}

export class StripeCompany extends Company {
  constructor({ events = EVENTS, prices = {}, ...rest } = {}) {
    super(rest)
    Object.assign(this, { events, objects: new Map(), lines: new Map(), unsupported: new Set(), ignored: new Set(), saved: new Map(), known: new Set(), dark: new Map(), outside: new Set() })
    for (const [id, p] of Object.entries(prices)) { const product = this.put(make('product', { name: id })); this.put(make('price', { type: 'one_time', product: product.id, ...p, id, unit_amount_decimal: String(p.unit_amount) })) }
  }
  kinds(point) { return KINDS[point.split(' ')[0]] }
  headers(id, payload) { return { 'content-type': 'application/json', 'user-agent': USER_AGENT, 'stripe-signature': stripeSign(payload) } }
  put(o) { this.objects.set(o.id, o); return o }
  all(kind) { return [...this.objects.values()].filter(o => o.object === kind).reverse() }
  get(id, kind) {
    const o = this.objects.get(id)
    if (!o || (kind && o.object !== kind)) fail(`No such ${(kind ?? 'object').replace('checkout.', '')}: '${id}'`, 'id', 'resource_missing', 404)
    return o
  }

  async handle(req, res) {
    let raw = ''; for await (const c of req) raw += c
    const url = new URL(req.url, 'http://x'), path = url.pathname, requestId = 'req_' + randomBytes(7).toString('hex')
    const send = (status, body, extra = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'request-id': requestId, 'stripe-version': SHAPES.version, ...extra }); res.end(JSON.stringify(body)) }
    await sleep(LATENCY_MS)
    await this.atGate()
    try {
      const auth = req.headers.authorization ?? '', key = auth.startsWith('Basic ') ? Buffer.from(auth.slice(6), 'base64').toString().split(':')[0] : auth.replace(/^Bearer /, '')
      if (!/^(sk|rk)_test_/.test(key)) fail(/_live_/.test(key) ? 'wholeco accepts test keys only' : 'Invalid API Key provided', null, null, 401)
      if (req.method === 'GET') return send(200, this.read(path, parseForm(url.search.slice(1))))
      const route = req.method === 'POST' && POSTS.find(([re]) => re.test(path))
      if (!route) this.missing(`${req.method} ${path.replace(/\/(pi|cs|ch|re|cus|prod|price|evt|sub|in|si)_[^/]+/g, '/{id}')}`)
      return await this.write(route, path, raw, req, send)
    } catch (e) {
      if (!(e instanceof StripeError)) throw e
      send(e.status, { error: e.body })
    }
  }
  missing(what) { this.unsupported.add(what); fail(`wholeco does not simulate ${what}`, null, null, 501) }

  async write([re, op, method], path, raw, req, send) {
    const p = parseForm(raw), key = req.headers['idempotency-key']
    const before = key && this.saved.get(key)
    if (before && (before.path !== path || before.raw !== raw)) throw new StripeError(400, 'Keys for idempotent requests can only be used with the same parameters they were first used with.', { type: 'idempotency_error' })
    // A retry with the same key is the same request, so it is not a new place to inject a failure.
    const first = !key || !this.known.has(key); if (key) this.known.add(key)
    const kind = first ? this.point(`request ${op}`) : undefined
    const hide = () => { const n = this.dark.get(key); if (n) this.dark.set(key, n - 1); return n > 0 }
    if (kind === 'lost_request') return req.socket.destroy()
    if (before) return hide() ? req.socket.destroy() : send(before.status, before.body, { 'idempotent-replayed': 'true', 'stripe-should-retry': 'false' })
    const save = (status, body) => { body = structuredClone(body); if (key) this.saved.set(key, { path, raw, status, body }); return body }
    if (kind === 'error_500') return send(500, save(500, { error: { type: 'api_error', message: 'An unknown error occurred' } }), { 'stripe-should-retry': 'false' })
    for (const name of Object.keys(p)) {
      // The newest API version dropped this one, but apps pinned to an older version still send it.
      if (!SHAPES.params[op].includes(name) && name !== 'payment_method_types') fail(`Received unknown parameter: ${name}`, name, 'parameter_unknown')
      if (!HANDLED[op].split(' ').includes(name)) this.ignored.add(`${op}.${name}`)
    }
    const events = []; let status = 200, body
    try { body = this.expand(this[method](p, path.match(re)[1], events), p.expand) } catch (e) {
      if (!(e instanceof StripeError)) throw e
      status = e.status; body = { error: e.body }
    }
    if (status < 300 || status === 402) body = save(status, body)
    this.log.push({ what: op, code: status, id: body.id ?? null })
    await this.emit(events, 'webhook')
    // offline: Stripe did the work but every automatic retry is lost too, so the app sees a failure.
    if (kind === 'offline' && key) this.dark.set(key, 2)
    if (kind === 'lost_reply' || kind === 'offline') return req.socket.destroy()
    send(status, body)
  }

  // Checkout events normally wait until the customer is back, so overlap happens only when it is injected.
  // Returns once events marked "early" are handled. The rest arrive on their own.
  async emit(events, prefix) {
    const during = [], after = []
    for (const [type, object] of events) {
      const event = this.put(make('event', { type, api_version: SHAPES.version, data: { object: structuredClone(object) }, pending_webhooks: 1, request: { id: null, idempotency_key: null } }))
      if (!this.events.includes(type)) continue
      const hook = this.point(`${prefix} ${type}`), go = () => this.deliver(type, event, hook)
      // A placed overlap happens before the customer is back, so nothing else calls the gateway meanwhile.
      if (hook === 'early' || (prefix === 'hook' && hook?.startsWith('overlap'))) await go()
      else if (hook === 'race') during.push(go)
      else if (prefix === 'hook') after.push(() => this.later(hook === 'late' ? 150 : 10, go))
      else this.later(hook === 'late' ? 150 : 25, go)
    }
    return { during, after }
  }
  payload(event, data) { return JSON.stringify(data) }

  read(path, q) {
    const items = path.match(/^\/v1\/checkout\/sessions\/([^/]+)\/line_items$/)
    if (items) { this.get(items[1], 'checkout.session'); return this.page(path, this.lines.get(items[1]), q) }
    if (LISTS[path]) {
      const [kind, filters] = LISTS[path]
      for (const k of Object.keys(q)) if (![...filters, 'limit', 'expand', 'starting_after'].includes(k)) this.missing(`GET ${path}?${k}`)
      return this.page(path, this.all(kind).filter(o => filters.every(f => q[f] === undefined || String(o[f]) === q[f])), q)
    }
    const id = GETS.map(re => path.match(re)?.[1]).find(Boolean)
    if (!id) this.missing(`GET ${path.replace(/\/[a-z]+_[^/]+/g, '/{id}')}`)
    return this.expand(this.get(id), q.expand)
  }
  page(url, all, q) {
    const limit = q.limit ? int(q.limit, 'limit') : 10, from = q.starting_after ? all.findIndex(o => o.id === q.starting_after) + 1 : 0
    const inner = list(q.expand).map(e => e.replace(/^data\./, ''))
    return { object: 'list', url, has_more: all.length > from + limit, data: all.slice(from, from + limit).map(o => this.expand(o, inner)) }
  }
  expand(o, paths) {
    o = structuredClone(o)
    for (const path of list(paths)) {
      let at = o
      for (const k of path.split('.')) {
        if (at && k === 'line_items' && at.object === 'checkout.session') at.line_items ??= this.page(`/v1/checkout/sessions/${at.id}/line_items`, this.lines.get(at.id), {})
        else if (at && k === 'refunds' && at.object === 'charge') at.refunds ??= this.page(`/v1/charges/${at.id}/refunds`, this.all('refund').filter(r => r.charge === at.id), {})
        else if (at && typeof at[k] === 'string') { if (this.objects.has(at[k])) at[k] = structuredClone(this.objects.get(at[k])); else this.missing(`expand ${path}`) }
        else if (at && !(k in at)) this.missing(`expand ${path}`)
        at = at?.[k]
      }
    }
    return o
  }

  createCustomer(p) { return this.put(make('customer', { email: p.email ?? null, name: p.name ?? null, phone: p.phone ?? null, description: p.description ?? null, metadata: plain(p.metadata) })) }
  createProduct(p) { if (!p.name) fail('Missing required param: name.', 'name', 'parameter_missing'); return this.put(make('product', { name: p.name, description: p.description ?? null, metadata: plain(p.metadata), images: list(p.images) })) }
  createPrice(p) {
    if (p.recurring) this.missing('recurring prices')
    if (!p.currency) fail('Missing required param: currency.', 'currency', 'parameter_missing')
    if (p.unit_amount === undefined) this.missing('prices without unit_amount')
    const product = p.product ? this.get(p.product, 'product') : this.createProduct(p.product_data ?? {})
    return this.put(make('price', { type: 'one_time', currency: p.currency, product: product.id, unit_amount: int(p.unit_amount, 'unit_amount'), unit_amount_decimal: String(p.unit_amount), nickname: p.nickname ?? null, lookup_key: p.lookup_key ?? null, metadata: plain(p.metadata) }))
  }
  createSession(p) {
    if ((p.mode ?? 'payment') !== 'payment') this.missing(`checkout mode=${p.mode}`)
    // These change what the customer pays, so ignoring them would make every amount wrong.
    for (const k of ['discounts', 'optional_items']) if (p[k]) this.missing(`checkout ${k}`)
    if (p.payment_intent_data?.transfer_data) this.missing('payment_intent_data.transfer_data')
    const hosted = !p.ui_mode || /^hosted/.test(p.ui_mode)
    if (hosted && !p.success_url) fail('Missing required param: success_url.', 'success_url', 'parameter_missing')
    if (!list(p.line_items).length) fail('Missing required param: line_items.', 'line_items', 'parameter_missing')
    if (p.customer) this.get(p.customer, 'customer')
    const lines = list(p.line_items).map(l => {
      const price = l.price ? this.get(l.price, 'price') : this.createPrice(l.price_data ?? {}), quantity = int(l.quantity ?? 1, 'line_items[quantity]')
      const amount = price.unit_amount * quantity
      return make('item', { description: this.get(price.product).name, currency: price.currency, price, quantity, amount_subtotal: amount, amount_total: amount, created: undefined })
    })
    if (new Set(lines.map(l => l.currency)).size > 1) fail('All line items must use the same currency.', 'line_items')
    // Tax is worked out as zero, which is what Stripe does for a shop with no tax registration.
    // The customer takes the first way of shipping.
    const ship = list(p.shipping_options)[0]
    if (ship && !ship.shipping_rate_data?.fixed_amount) this.missing('saved shipping rates')
    const shipping = ship ? int(ship.shipping_rate_data.fixed_amount.amount, 'shipping_options') : 0
    const goods = lines.reduce((a, l) => a + l.amount_total, 0), total = goods + shipping, id = newId('checkout.session')
    this.lines.set(id, lines)
    const s = this.put(make('checkout.session', {
      id, amount_subtotal: goods, amount_total: total, currency: lines[0].currency, status: 'open', payment_status: total ? 'unpaid' : 'no_payment_required', mode: 'payment', success_url: p.success_url ?? null, cancel_url: p.cancel_url ?? null, client_reference_id: p.client_reference_id ?? null, customer: p.customer ?? null, customer_email: p.customer_email ?? null, metadata: plain(p.metadata), expires_at: p.expires_at ? int(p.expires_at, 'expires_at') : now() + 86400,
      ...(yes(p.automatic_tax?.enabled) && { automatic_tax: { enabled: true, liability: null, provider: 'stripe', status: 'requires_location_inputs' } }),
      ui_mode: p.ui_mode ?? 'hosted_page', url: hosted ? `${this.url}/pay/${id}` : null, client_secret: hosted ? null : id + '_secret_test', custom_text: { after_submit: null, shipping_address: null, submit: null, terms_of_service_acceptance: null }, total_details: { amount_discount: 0, amount_shipping: shipping, amount_tax: 0 },
    }))
    s.return_url = p.return_url; if (s.return_url === undefined) delete s.return_url
    this.slow(id, p); this.intentData ??= new Map(); this.intentData.set(id, { ...p.payment_intent_data, askAddress: p.billing_address_collection === 'required' || !!p.shipping_address_collection })
    return s
  }
  expireSession(p, id, events) {
    const s = this.get(id, 'checkout.session')
    if (s.status !== 'open') fail('Only Checkout Sessions with a status in ["open"] can be expired.')
    s.status = 'expired'; s.url = null; events.push(['checkout.session.expired', s]); return s
  }
  createIntent(p, _, events) {
    for (const k of ['transfer_data', 'application_fee_amount', 'on_behalf_of']) if (p[k]) this.missing(`payment_intent ${k}`)
    if (p.amount === undefined) fail('Missing required param: amount.', 'amount', 'parameter_missing')
    if (!p.currency) fail('Missing required param: currency.', 'currency', 'parameter_missing')
    const amount = int(p.amount, 'amount'); if (!amount) fail('This value must be greater than or equal to 1.', 'amount', 'parameter_invalid_integer')
    if (p.customer) this.get(p.customer, 'customer')
    const id = newId('payment_intent')
    const pi = this.put(make('payment_intent', { id, client_secret: `${id}_secret_${randomBytes(8).toString('hex')}`, amount, amount_received: 0, amount_capturable: 0, currency: p.currency, customer: p.customer ?? null, description: p.description ?? null, receipt_email: p.receipt_email ?? null, metadata: plain(p.metadata), capture_method: p.capture_method === 'manual' ? 'manual' : p.capture_method ?? 'automatic', confirmation_method: 'automatic', payment_method_types: p.payment_method_types ? list(p.payment_method_types) : ['card'], status: p.payment_method ? 'requires_confirmation' : 'requires_payment_method', payment_method: p.payment_method ?? null }))
    this.slow(id, p); events.push(['payment_intent.created', { ...pi }])
    return yes(p.confirm) ? this.confirmIntent(p, id, events) : pi
  }
  // A payment that takes days (bank debit, voucher) can only happen where the app did not limit itself to cards.
  slow(id, p) {
    const types = list(p.payment_method_types)
    if (p.capture_method === 'manual' || p.payment_intent_data?.capture_method === 'manual') return
    if (types.length ? types.some(t => !INSTANT.has(t)) : id.startsWith('cs_') || yes(p.automatic_payment_methods?.enabled)) (this.canWait ??= new Set()).add(id)
  }
  updateIntent(p, id) {
    const pi = this.get(id, 'payment_intent')
    if (['succeeded', 'canceled', 'requires_capture'].includes(pi.status)) fail(`This PaymentIntent could not be updated because it has a status of ${pi.status}.`, null, 'payment_intent_unexpected_state')
    if (p.amount !== undefined) pi.amount = int(p.amount, 'amount')
    for (const k of ['currency', 'customer', 'description', 'receipt_email', 'payment_method']) if (p[k] !== undefined) pi[k] = p[k]
    if (p.metadata) pi.metadata = Object.fromEntries(Object.entries({ ...pi.metadata, ...p.metadata }).filter(([, v]) => v !== ''))
    return pi
  }
  confirmIntent(p, id, events) {
    const pi = this.get(id, 'payment_intent'), pm = p.payment_method ?? pi.payment_method
    if (!['requires_payment_method', 'requires_confirmation'].includes(pi.status)) fail(`You cannot confirm this PaymentIntent because it has a status of ${pi.status}.`, null, 'payment_intent_unexpected_state')
    if (!pm) fail('You cannot confirm this PaymentIntent because it is missing a payment method.', null, 'payment_intent_unexpected_state')
    if (/declined/i.test(pm)) { pi.status = 'requires_payment_method'; events.push(['payment_intent.payment_failed', { ...pi }]); throw new StripeError(402, 'Your card was declined.', { type: 'card_error', code: 'card_declined', decline_code: 'generic_decline' }) }
    return this.charge(pi, events)
  }
  charge(pi, events) {
    const manual = pi.capture_method === 'manual', method = this.put(make('payment_method', { type: 'card', customer: pi.customer }))
    const ch = this.put(make('charge', { amount: pi.amount, amount_captured: manual ? 0 : pi.amount, captured: !manual, currency: pi.currency, customer: pi.customer, metadata: { ...pi.metadata }, payment_intent: pi.id, payment_method: method.id, ...(pi.shipping && { shipping: pi.shipping }) }))
    Object.assign(pi, { payment_method: method.id, latest_charge: ch.id, status: manual ? 'requires_capture' : 'succeeded', amount_received: manual ? 0 : pi.amount, amount_capturable: manual ? pi.amount : 0 })
    if (manual) events.push(['payment_intent.amount_capturable_updated', pi], ['charge.succeeded', ch])
    else { this.payments.push({ id: ch.id, intent: pi.id, amount: ch.amount_captured }); events.push(['payment_intent.succeeded', pi], ['charge.succeeded', ch]) }
    return pi
  }
  captureIntent(p, id, events) {
    const pi = this.get(id, 'payment_intent')
    if (pi.status !== 'requires_capture') fail(`This PaymentIntent could not be captured because it has a status of ${pi.status}.`, null, 'payment_intent_unexpected_state')
    const amount = p.amount_to_capture === undefined ? pi.amount : int(p.amount_to_capture, 'amount_to_capture'), ch = this.get(pi.latest_charge)
    if (!amount || amount > pi.amount) fail('The amount to capture must be between 1 and the authorized amount.', 'amount_to_capture', 'amount_too_large')
    Object.assign(ch, { captured: true, amount_captured: amount }); Object.assign(pi, { status: 'succeeded', amount_received: amount, amount_capturable: 0 })
    this.payments.push({ id: ch.id, intent: pi.id, amount }); events.push(['charge.captured', ch], ['payment_intent.succeeded', pi]); return pi
  }
  cancelIntent(p, id, events) {
    const pi = this.get(id, 'payment_intent')
    if (['succeeded', 'canceled'].includes(pi.status)) fail(`You cannot cancel this PaymentIntent because it has a status of ${pi.status}.`, null, 'payment_intent_unexpected_state')
    Object.assign(pi, { status: 'canceled', canceled_at: now(), cancellation_reason: p.cancellation_reason ?? null, amount_capturable: 0 }); events.push(['payment_intent.canceled', pi]); return pi
  }
  createRefund(p, _, events) {
    if (!p.payment_intent && !p.charge) fail('One of the following params should be provided for this request: payment_intent or charge.', null, 'parameter_missing')
    const chargeId = p.charge ?? this.get(p.payment_intent, 'payment_intent').latest_charge
    if (!chargeId) fail('This PaymentIntent does not have a successful charge to refund.', 'payment_intent', 'payment_intent_unexpected_state')
    const ch = this.get(chargeId, 'charge'), left = ch.amount_captured - ch.amount_refunded
    if (!ch.captured) this.missing('refunding an uncaptured charge')
    if (!left) fail(`Charge ${ch.id} has already been refunded.`, null, 'charge_already_refunded')
    const amount = p.amount === undefined ? left : int(p.amount, 'amount')
    if (!amount || amount > left) fail(`Refund amount (${amount}) is greater than unrefunded amount on charge (${left})`, 'amount')
    const r = this.put(make('refund', { amount, charge: ch.id, payment_intent: ch.payment_intent, currency: ch.currency, reason: p.reason ?? null, metadata: plain(p.metadata), status: 'succeeded' }))
    this.refunds.push({ id: r.id, payment_id: ch.id, amount })
    ch.amount_refunded += amount; ch.refunded = ch.amount_refunded === ch.amount_captured
    events.push(['refund.created', r], ['charge.refunded', ch]); return r
  }

  // The customer pays on the hosted page (session URL or ID) or in the page (client secret or PaymentIntent ID), then returns to the shop.
  // `reload: false` says `returned` is something the page does once, not a page a customer can refresh.
  async pay(what, { returnUrl, returned, shipping, reload = true } = {}) {
    const id = String(what).match(/(cs_test_|pi_)[0-9a-f]+/)?.[0]; if (!id) throw new Error(`pay() needs a Checkout Session or PaymentIntent, got: ${what}`)
    const events = []; let back = returnUrl, waiting
    // Someone who never pays sends the app a "paid" event signed with the wrong secret.
    if (this.point('forger payment') === 'forged') return this.forge(id, returned, returnUrl)
    if (shipping && id.startsWith('pi_')) this.get(id, 'payment_intent').shipping = shipping
    const wait = this.canWait?.has(id) ? this.point('bank payment') : undefined
    if (id.startsWith('pi_') && wait) { const pi = this.get(id, 'payment_intent'); if (pi.status !== 'requires_payment_method') throw new Error(`PaymentIntent is ${pi.status}`); pi.status = 'processing'; waiting = pi; events.push(['payment_intent.processing', pi]) }
    else if (id.startsWith('pi_')) this.confirmIntent({ payment_method: 'pm_card_visa' }, id, events)
    else {
      const s = this.get(id, 'checkout.session'), d = this.intentData.get(id)
      if (s.status !== 'open') throw new Error(`Checkout Session is ${s.status}`)
      if (s.amount_total) {
        const pi = this.createIntent({ amount: s.amount_total, currency: s.currency, customer: s.customer ?? undefined, metadata: d.metadata, description: d.description, capture_method: d.capture_method }, null, [])
        if (wait) { pi.status = 'processing'; waiting = pi } else this.charge(pi, events)
        s.payment_intent = pi.id; s.payment_status = pi.status === 'succeeded' ? 'paid' : 'unpaid'
      }
      const address = d.askAddress && { city: 'Riyadh', country: 'SA', line1: '1 Test Street', line2: null, postal_code: '11564', state: null }
      s.customer_details = { address: address || { city: null, country: null, line1: null, line2: null, postal_code: null, state: null }, email: s.customer_email ?? 'customer@example.com', name: 'Test Customer', phone: null, tax_exempt: 'none', tax_ids: [], business_name: null, individual_name: null }
      s.status = 'complete'; s.url = null; events.push(['checkout.session.completed', s])
      back = (s.success_url ?? s.return_url)?.replaceAll('{CHECKOUT_SESSION_ID}', id)
    }
    // The bank answers after the customer has left.
    if (waiting) this.later(400, () => this.bankAnswers(waiting, wait === 'delayed_ok', id))
    const { during, after } = await this.emit(events, 'hook')
    if (!back && !returned) { await Promise.all(during.map(f => f())); after.forEach(f => f()); return }
    // Only the app under test may be visited, never an outside address.
    if (!returned && new URL(back).origin !== new URL(this.webhookUrl).origin) throw new Error(`Return address is outside the app: ${new URL(back).origin}. Point the app's base URL at the "app" address in your config.`)
    const kind = this.point('customer return'), visit = returned ?? (() => fetch(back).then(r => r.arrayBuffer()))
    await Promise.all([...during.map(f => f()), ...(kind === 'closed_tab' ? [] : kind === 'refresh' && reload ? [visit(), visit()] : [visit()])])
    after.forEach(f => f())
  }

  async forge(id, returned, returnUrl) {
    const s = id.startsWith('cs_') && this.get(id, 'checkout.session')
    const pi = s ? { ...this.intentData.get(id), object: 'payment_intent', id: newId('payment_intent'), amount: s.amount_total, amount_received: s.amount_total, currency: s.currency, customer: s.customer, metadata: this.intentData.get(id)?.metadata ?? {} } : this.get(id, 'payment_intent')
    const fakes = [['payment_intent.succeeded', { ...pi, status: 'succeeded', amount_received: pi.amount }]]
    if (s) fakes.unshift(['checkout.session.completed', { ...s, status: 'complete', payment_status: 'paid', payment_intent: pi.id, url: null }])
    for (const [type, object] of fakes) {
      if (!this.events.includes(type)) continue
      const event = { id: newId('event'), object: 'event', type, api_version: SHAPES.version, created: now(), livemode: false, pending_webhooks: 1, request: { id: null, idempotency_key: null }, data: { object } }
      const body = JSON.stringify(event)
      try {
        const r = await fetch(this.webhookUrl, { method: 'POST', body, signal: AbortSignal.timeout(2000), headers: { 'content-type': 'application/json', 'user-agent': USER_AGENT, 'stripe-signature': stripeSign(body, now(), 'whsec_someone_else') } })
        this.log.push({ what: 'forged webhook', event: type, answer: r.status })
      } catch { this.log.push({ what: 'forged webhook', event: type, answer: 'none' }) }
    }
    // And opens the "thank you" page without having paid. Only the app under test may be visited.
    const back = returnUrl ?? (s && (s.success_url ?? s.return_url)?.replaceAll('{CHECKOUT_SESSION_ID}', id))
    if (returned) await returned().catch(() => {})
    else if (back && new URL(back).origin === new URL(this.webhookUrl).origin) await fetch(back).then(r => r.arrayBuffer()).catch(() => {})
  }

  async bankAnswers(pi, ok, id) {
    const events = [], s = id.startsWith('cs_') && this.get(id)
    if (pi.status !== 'processing') return
    if (ok) this.charge(pi, events)
    else { pi.status = 'requires_payment_method'; events.push(['payment_intent.payment_failed', pi]) }
    if (s) { if (ok) s.payment_status = 'paid'; events.push([`checkout.session.async_payment_${ok ? 'succeeded' : 'failed'}`, s]) }
    await this.emit(events, 'webhook')
  }
  // Once the story is over, the owner may refund someone straight from the Stripe Dashboard, outside the app.
  async afterStory() {
    const p = this.payments.find(p => !this.refunded(p.id))
    if (!p || this.point('owner refund') !== 'dashboard_refund') return
    const events = []; this.createRefund({ charge: p.id }, null, events); this.outside.add(p.id)
    await this.emit(events, 'webhook')
  }

  // Link each payment to an order by whatever the app stored: a session, a PaymentIntent, metadata or a reference.
  resolve(orders) {
    for (const p of this.payments) {
      const pi = this.get(p.intent), s = this.all('checkout.session').find(s => s.payment_intent === pi.id)
      const ids = [p.id, pi.id, s?.id].filter(Boolean), refs = [s?.client_reference_id, ...Object.values(s?.metadata ?? {}), ...Object.values(pi.metadata ?? {})].filter(Boolean).map(String)
      const order = orders.find(o => o.payment && [].concat(o.payment).some(x => ids.includes(x))) ?? orders.find(o => refs.includes(String(o.ref)))
      p.order_ref = order ? String(order.ref) : refs[0] ?? pi.id
    }
  }
}
