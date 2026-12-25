// A Stripe-compatible gateway for one-time payments and simple subscriptions, built from Stripe's MIT-licensed OpenAPI description and public docs.
// Anything outside this list answers 501 and is reported, so an unsimulated call can never count as a pass.
import { createHmac, randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { Company, sleep } from './company.mjs'

const SHAPES = JSON.parse(readFileSync(new URL('./stripe-shapes.json', import.meta.url), 'utf8'))
export const WEBHOOK_SECRET = 'whsec_wholeco_test', API_KEY = 'sk_test_wholeco'
export const EVENTS = ['checkout.session.completed', 'payment_intent.succeeded', 'charge.refunded', 'charge.dispute.created', 'charge.dispute.closed']
const PREFIX = { payment_intent: 'pi_', 'checkout.session': 'cs_test_', charge: 'ch_', refund: 're_', customer: 'cus_', product: 'prod_', price: 'price_', event: 'evt_', item: 'li_', payment_method: 'pm_', coupon: 'co_', tax_rate: 'txr_', subscription: 'sub_', subscription_item: 'si_', invoice: 'in_', line_item: 'il_', promotion_code: 'promo_', dispute: 'du_' }
// A month is always 30 days and a year 365 here. Real ones differ.
const DAY = 86400, LENGTH = { day: 1, week: 7, month: 30, year: 365 }
const period = price => LENGTH[price.recurring.interval] * (price.recurring.interval_count ?? 1) * DAY
const interval = item => `${item.price.recurring.interval_count ?? 1} ${item.price.recurring.interval}`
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
  'checkout.session': 'mode line_items success_url cancel_url return_url ui_mode shipping_options client_reference_id customer customer_email metadata payment_intent_data expand payment_method_types shipping_address_collection locale submit_type automatic_tax billing_address_collection customer_creation currency expires_at discounts subscription_data',
  payment_intent: 'amount currency customer description metadata confirm capture_method payment_method automatic_payment_methods payment_method_types receipt_email return_url off_session expand setup_future_usage error_on_requires_action use_stripe_sdk statement_descriptor statement_descriptor_suffix shipping',
  'payment_intent.update': 'amount currency customer description metadata payment_method receipt_email expand', 'payment_intent.confirm': 'payment_method return_url expand client_secret off_session receipt_email', 'payment_intent.capture': 'amount_to_capture expand', 'payment_intent.cancel': 'cancellation_reason expand', 'checkout.session.expire': 'expand',
  refund: 'payment_intent charge amount reason metadata expand', customer: 'email name phone description metadata expand', product: 'name description metadata active images expand', price: 'currency unit_amount product product_data metadata nickname active lookup_key expand recurring',
  coupon: 'id percent_off amount_off currency duration duration_in_months name metadata expand', tax_rate: 'display_name percentage inclusive description country state jurisdiction tax_type metadata active expand', 'subscription.update': 'cancel_at_period_end metadata expand items proration_behavior',
  subscription: 'customer items metadata payment_behavior default_payment_method trial_period_days discounts description off_session payment_settings proration_behavior expand', promotion_code: 'coupon promotion code active metadata expand',
}
const POSTS = [
  [/^\/v1\/checkout\/sessions$/, 'checkout.session', 'createSession'], [/^\/v1\/checkout\/sessions\/([^/]+)\/expire$/, 'checkout.session.expire', 'expireSession'],
  [/^\/v1\/payment_intents$/, 'payment_intent', 'createIntent'], [/^\/v1\/payment_intents\/([^/]+)\/confirm$/, 'payment_intent.confirm', 'confirmIntent'], [/^\/v1\/payment_intents\/([^/]+)\/capture$/, 'payment_intent.capture', 'captureIntent'], [/^\/v1\/payment_intents\/([^/]+)\/cancel$/, 'payment_intent.cancel', 'cancelIntent'], [/^\/v1\/payment_intents\/([^/]+)$/, 'payment_intent.update', 'updateIntent'],
  [/^\/v1\/refunds$/, 'refund', 'createRefund'], [/^\/v1\/customers$/, 'customer', 'createCustomer'], [/^\/v1\/products$/, 'product', 'createProduct'], [/^\/v1\/prices$/, 'price', 'createPrice'],
  [/^\/v1\/coupons$/, 'coupon', 'createCoupon'], [/^\/v1\/tax_rates$/, 'tax_rate', 'createTaxRate'], [/^\/v1\/subscriptions\/([^/]+)$/, 'subscription.update', 'updateSubscription'],
  [/^\/v1\/subscriptions$/, 'subscription', 'createSubscription'], [/^\/v1\/promotion_codes$/, 'promotion_code', 'createPromotionCode'],
]
const LISTS = { '/v1/subscriptions': ['subscription', ['customer', 'status']], '/v1/invoices': ['invoice', ['customer']], '/v1/checkout/sessions': ['checkout.session', ['payment_intent', 'customer', 'status']], '/v1/payment_intents': ['payment_intent', ['customer']], '/v1/refunds': ['refund', ['payment_intent', 'charge']], '/v1/charges': ['charge', ['payment_intent', 'customer']], '/v1/customers': ['customer', ['email']], '/v1/products': ['product', ['active']], '/v1/prices': ['price', ['product', 'active']], '/v1/events': ['event', ['type']], '/v1/promotion_codes': ['promotion_code', ['code', 'active']], '/v1/disputes': ['dispute', ['charge', 'payment_intent']] }
const GETS = [/^\/v1\/(?:checkout\/sessions|payment_intents|refunds|charges|customers|products|prices|events|payment_methods|coupons|tax_rates|subscriptions|invoices|promotion_codes|disputes)\/([^/]+)$/]
const KINDS = {
  request: ['lost_reply', 'lost_request', 'error_500', 'offline'],
  webhook: ['early', 'duplicate', 'burst', 'overlap', 'overlap_later', 'repeat', 'late', 'drop'],
  hook: ['race', 'duplicate', 'burst', 'overlap', 'overlap_later', 'repeat', 'late', 'drop'],
  forger: ['forged'],
  customer: ['closed_tab', 'refresh'],
  bank: ['delayed_ok', 'delayed_fail'],
  owner: ['dashboard_refund'],
  subscription: ['renewal_fails', 'cancelled_outside', 'renews', 'renews_repeat'],
  cardholder: ['dispute_lost', 'dispute_won'],
}

export class StripeCompany extends Company {
  constructor({ events = EVENTS, prices = {}, coupons = {}, ...rest } = {}) {
    super(rest)
    Object.assign(this, { events, objects: new Map(), lines: new Map(), unsupported: new Set(), ignored: new Set(), saved: new Map(), known: new Set(), dark: new Map(), outside: new Set(), ended: new Set(), renewed: [], memberships: [], prorations: new Map(), pending: new Map(), intentData: new Map() })
    for (const [id, p] of Object.entries(prices)) { const product = this.put(make('product', { name: id })); this.put(make('price', { type: p.recurring ? 'recurring' : 'one_time', product: product.id, ...p, id, unit_amount_decimal: String(p.unit_amount) })) }
    for (const [id, c] of Object.entries(coupons)) this.put(make('coupon', { duration: 'once', valid: true, times_redeemed: 0, ...c, id }))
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
    const send = (status, body, extra = {}) => { res.writeHead(status, { 'content-type': 'application/json', 'request-id': requestId, 'stripe-version': SHAPES.version, ...extra }); res.end(JSON.stringify(status < 300 ? this.legacy(body) : body)) }
    await sleep(LATENCY_MS)
    await this.atGate()
    try {
      const auth = req.headers.authorization ?? '', key = auth.startsWith('Basic ') ? Buffer.from(auth.slice(6), 'base64').toString().split(':')[0] : auth.replace(/^Bearer /, '')
      if (!/^(sk|rk)_test_/.test(key)) fail(/_live_/.test(key) ? 'wholeco accepts test keys only' : 'Invalid API Key provided', null, null, 401)
      this.clientVersion = req.headers['stripe-version'] ?? this.clientVersion
      if (req.method === 'GET') return send(200, this.read(path, parseForm(url.search.slice(1))))
      const ending = req.method === 'DELETE' && path.match(/^\/v1\/subscriptions\/([^/]+)$/)
      if (ending) { const events = [], sub = this.endSubscription(ending[1], events); await this.emit(events, 'webhook'); return send(200, sub) }
      const route = req.method === 'POST' && POSTS.find(([re]) => re.test(path))
      if (!route) this.missing(`${req.method} ${path.replace(/\/(pi|cs|ch|re|cus|prod|price|evt|sub|in|si|promo|du)_[^/]+/g, '/{id}')}`)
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
  // `forced` delivers every one of these events in one given way.
  async emit(events, prefix, forced) {
    const during = [], after = []
    for (const [type, object] of events) {
      const event = this.put(make('event', { type, api_version: SHAPES.version, data: { object: this.legacy(structuredClone(object)) }, pending_webhooks: 1, request: { id: null, idempotency_key: null } }))
      if (!this.events.includes(type)) continue
      const placed = this.point(`${prefix} ${type}`), hook = forced ?? placed, go = () => this.deliver(type, event, hook)
      // A placed overlap happens before the customer is back, so nothing else calls the gateway meanwhile.
      if (hook === 'early' || (prefix === 'hook' && hook?.startsWith('overlap'))) await go()
      else if (hook === 'race') during.push(go)
      else if (prefix === 'hook') after.push(() => this.later(hook === 'late' ? 150 : 10, go))
      else this.later(hook === 'late' ? 150 : 25, go)
    }
    return { during, after }
  }
  payload(event, data) { return JSON.stringify(data) }

  // Stripe answers in the API version the caller pins, and its libraries pin one. Before 2025-03-31 (basil)
  // the billing period sat on the subscription, items carried a plan, and an invoice named its subscription.
  legacy(value) {
    if (!(this.clientVersion < '2025-03-31')) return value
    const walk = o => {
      if (!o || typeof o !== 'object') return o
      if (Array.isArray(o)) return o.map(walk)
      const out = Object.fromEntries(Object.entries(o).map(([k, v]) => [k, walk(v)]))
      if (o.object === 'subscription') Object.assign(out, { current_period_start: o.items.data[0]?.current_period_start, current_period_end: o.items.data[0]?.current_period_end })
      if (o.object === 'subscription_item' && o.price) out.plan = { id: o.price.id, object: 'plan', active: true, amount: o.price.unit_amount, currency: o.price.currency, interval: o.price.recurring?.interval, interval_count: o.price.recurring?.interval_count ?? 1, product: o.price.product, nickname: o.price.nickname ?? null, metadata: {} }
      if (o.object === 'line_item' && o.pricing?.price_details) { const price = this.objects.get(o.pricing.price_details.price); Object.assign(out, { price, plan: price && { id: price.id, object: 'plan', amount: price.unit_amount, currency: price.currency, interval: price.recurring?.interval, product: price.product } }) }
      // The newest API versions wrap the coupon of a promotion code.
      if (o.object === 'promotion_code') out.coupon = this.objects.get(o.promotion.coupon)
      if (o.object === 'invoice') out.subscription = o.parent?.subscription_details?.subscription ?? null
      return out
    }
    return walk(value)
  }

  read(path, q) {
    const items = path.match(/^\/v1\/checkout\/sessions\/([^/]+)\/line_items$/)
    if (items) { this.get(items[1], 'checkout.session'); return this.page(path, this.lines.get(items[1]), q) }
    if (LISTS[path]) {
      const [kind, filters] = LISTS[path]
      const extra = kind === 'price' ? ['lookup_keys'] : []
      for (const k of Object.keys(q)) if (![...filters, ...extra, 'limit', 'expand', 'starting_after'].includes(k)) this.missing(`GET ${path}?${k}`)
      const keys = q.lookup_keys && list(q.lookup_keys)
      // Stripe leaves cancelled subscriptions out of a list unless the status asks for them.
      const status = o => kind !== 'subscription' || q.status === 'all' || (q.status ? o.status === q.status : o.status !== 'canceled')
      return this.page(path, this.all(kind).filter(o => status(o) && (!keys || keys.includes(o.lookup_key)) && filters.every(f => (kind === 'subscription' && f === 'status') || q[f] === undefined || String(o[f]) === q[f])), q)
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
    if (!p.currency) fail('Missing required param: currency.', 'currency', 'parameter_missing')
    if (p.unit_amount === undefined) this.missing('prices without unit_amount')
    if (p.recurring?.trial_period_days) this.missing('trials set on a price')
    const product = p.product ? this.get(p.product, 'product') : this.createProduct(p.product_data ?? {})
    return this.put(make('price', { type: p.recurring ? 'recurring' : 'one_time', ...(p.recurring && { recurring: { interval: p.recurring.interval, interval_count: Number(p.recurring.interval_count ?? 1), usage_type: 'licensed', meter: null } }), currency: p.currency, product: product.id, unit_amount: int(p.unit_amount, 'unit_amount'), unit_amount_decimal: String(p.unit_amount), nickname: p.nickname ?? null, lookup_key: p.lookup_key ?? null, metadata: plain(p.metadata) }))
  }
  createSession(p) {
    const mode = p.mode ?? 'payment'
    if (mode !== 'payment' && mode !== 'subscription') this.missing(`checkout mode=${mode}`)
    for (const k of Object.keys(p.subscription_data ?? {})) if (!['metadata', 'trial_period_days'].includes(k)) this.missing(`subscription_data.${k}`)
    const trial = p.subscription_data?.trial_period_days === undefined ? 0 : int(p.subscription_data.trial_period_days, 'subscription_data[trial_period_days]')
    if (p.subscription_data?.trial_period_days !== undefined && (mode !== 'subscription' || trial < 1 || trial > 730)) fail('trial_period_days must be between 1 and 730, in subscription mode.', 'subscription_data[trial_period_days]')
    // These change what the customer pays, so ignoring them would make every amount wrong.
    for (const k of ['optional_items']) if (p[k]) this.missing(`checkout ${k}`)
    if (p.payment_intent_data?.transfer_data) this.missing('payment_intent_data.transfer_data')
    const hosted = !p.ui_mode || /^hosted/.test(p.ui_mode)
    if (hosted && !p.success_url) fail('Missing required param: success_url.', 'success_url', 'parameter_missing')
    if (!list(p.line_items).length) fail('Missing required param: line_items.', 'line_items', 'parameter_missing')
    if (p.customer) this.get(p.customer, 'customer')
    const rates = [], lines = list(p.line_items).map(l => {
      const price = l.price ? this.get(l.price, 'price') : this.createPrice(l.price_data ?? {}), quantity = int(l.quantity ?? 1, 'line_items[quantity]')
      // Nothing is due today for what is on trial.
      const amount = trial && price.recurring ? 0 : price.unit_amount * quantity
      if (price.recurring && mode !== 'subscription') fail('You must use `subscription` mode for a recurring price.', 'mode')
      if (l.dynamic_tax_rates) this.missing('dynamic_tax_rates')
      rates.push(list(l.tax_rates).map(r => this.get(r, 'tax_rate')))
      return make('item', { description: this.get(price.product).name, currency: price.currency, price, quantity, amount_subtotal: amount, amount_total: amount, created: undefined })
    })
    if (new Set(lines.map(l => l.currency)).size > 1) fail('All line items must use the same currency.', 'line_items')
    if (mode === 'subscription' && !lines.some(l => l.price.recurring)) fail('A subscription needs a recurring price.', 'line_items')
    // Automatic tax is worked out as zero, which is what Stripe does for a shop with no tax registration.
    // The customer takes the first way of shipping.
    const ship = list(p.shipping_options)[0]
    if (ship && !ship.shipping_rate_data?.fixed_amount) this.missing('saved shipping rates')
    const shipping = ship ? int(ship.shipping_rate_data.fixed_amount.amount, 'shipping_options') : 0
    const goods = lines.reduce((a, l) => a + l.amount_total, 0), id = newId('checkout.session')
    const discount = this.discount(p.discounts, goods, lines[0].currency)
    // The discount is shared over the lines before tax. Inclusive tax is already inside the price.
    let tax = 0, extra = 0
    lines.forEach((l, i) => {
      const share = goods ? Math.round(discount * l.amount_subtotal / goods) : 0, net = l.amount_subtotal - share
      let own = 0
      for (const r of rates[i]) {
        const t = Math.round(r.inclusive ? net - net / (1 + r.percentage / 100) : net * r.percentage / 100)
        tax += t; if (!r.inclusive) { extra += t; own += t }
      }
      Object.assign(l, { amount_discount: share, amount_total: net + own })
    })
    const total = goods - discount + extra + shipping
    this.lines.set(id, lines)
    const s = this.put(make('checkout.session', {
      id, amount_subtotal: goods, amount_total: total, currency: lines[0].currency, status: 'open', payment_status: total ? 'unpaid' : 'no_payment_required', mode, success_url: p.success_url ?? null, cancel_url: p.cancel_url ?? null, client_reference_id: p.client_reference_id ?? null, customer: p.customer ?? null, customer_email: p.customer_email ?? null, metadata: plain(p.metadata), expires_at: p.expires_at ? int(p.expires_at, 'expires_at') : now() + 86400,
      ...(yes(p.automatic_tax?.enabled) && { automatic_tax: { enabled: true, liability: null, provider: 'stripe', status: 'requires_location_inputs' } }),
      ui_mode: p.ui_mode ?? 'hosted_page', url: hosted ? `${this.url}/pay/${id}` : null, client_secret: hosted ? null : id + '_secret_test', custom_text: { after_submit: null, shipping_address: null, submit: null, terms_of_service_acceptance: null }, total_details: { amount_discount: discount, amount_shipping: shipping, amount_tax: tax },
    }))
    s.return_url = p.return_url; if (s.return_url === undefined) delete s.return_url
    // Slow bank payments are only simulated for one-time payments.
    if (mode === 'payment') this.slow(id, p)
    this.intentData.set(id, { subscriptionData: p.subscription_data, trial, discounts: p.discounts, rates: Object.fromEntries(lines.map((l, i) => [l.price.id, rates[i]])), ...p.payment_intent_data, askAddress: p.billing_address_collection === 'required' || !!p.shipping_address_collection })
    return s
  }
  createCoupon(p) {
    if (p.id && this.objects.has(p.id)) fail('Coupon already exists.', 'id', 'resource_already_exists')
    const percent = p.percent_off === undefined ? null : Number(p.percent_off), amount = p.amount_off === undefined ? null : int(p.amount_off, 'amount_off')
    if ((percent === null) === (amount === null)) fail('Pass exactly one of percent_off or amount_off.', 'percent_off')
    if (amount !== null && !p.currency) fail('Missing required param: currency.', 'currency', 'parameter_missing')
    return this.put(make('coupon', { ...(p.id && { id: p.id }), percent_off: percent, amount_off: amount, currency: p.currency ?? null, duration: p.duration ?? 'once', name: p.name ?? null, metadata: plain(p.metadata), valid: true, times_redeemed: 0 }))
  }
  createTaxRate(p) {
    if (!p.display_name || p.percentage === undefined || p.inclusive === undefined) fail('display_name, percentage and inclusive are required.', 'percentage', 'parameter_missing')
    return this.put(make('tax_rate', { display_name: p.display_name, percentage: Number(p.percentage), inclusive: yes(p.inclusive), active: true, metadata: plain(p.metadata), description: p.description ?? null, country: p.country ?? null }))
  }
  discount(discounts, goods, currency) {
    let off = 0
    for (const d of list(discounts)) {
      const c = this.couponOf(d)
      if (c.amount_off && c.currency !== currency) fail('The coupon has a different currency.', 'discounts')
      off += c.percent_off ? Math.round((goods - off) * c.percent_off / 100) : c.amount_off
    }
    return Math.min(off, goods)
  }

  couponOf(d) {
    let id = d.coupon
    if (d.promotion_code) {
      const code = this.get(d.promotion_code, 'promotion_code')
      if (!code.active) fail('This promotion code is not active.', 'discounts')
      id = code.promotion.coupon
    }
    if (!id) this.missing('discounts without a coupon or a promotion code')
    return this.get(id, 'coupon')
  }
  createPromotionCode(p) {
    // Each of these limits who may use the code or how often, which is not simulated.
    for (const k of ['customer', 'customer_account', 'expires_at', 'max_redemptions', 'restrictions']) if (p[k] !== undefined) this.missing(`promotion_code ${k}`)
    if (p.promotion && p.promotion.type !== 'coupon') this.missing(`promotion type=${p.promotion.type}`)
    const coupon = p.promotion?.coupon ?? p.coupon
    if (!coupon) fail('Missing required param: promotion.', 'promotion', 'parameter_missing')
    this.get(coupon, 'coupon')
    const code = p.code ?? randomBytes(4).toString('hex').toUpperCase(), active = p.active === undefined || yes(p.active)
    if (active && this.all('promotion_code').some(c => c.active && c.code === code)) fail('An active promotion code with this code already exists.', 'code')
    return this.put(make('promotion_code', { code, active, promotion: { type: 'coupon', coupon }, metadata: plain(p.metadata) }))
  }

  // A subscription made by the app itself. It stays incomplete until the first invoice is paid.
  createSubscription(p, _, events) {
    for (const k of Object.keys(p)) if (!HANDLED.subscription.split(' ').includes(k)) this.missing(`subscription ${k}`)
    if (!p.customer) fail('Missing required param: customer.', 'customer', 'parameter_missing')
    this.get(p.customer, 'customer')
    const behaviour = p.payment_behavior ?? 'allow_incomplete', method = p.default_payment_method
    if (!['default_incomplete', 'allow_incomplete', 'error_if_incomplete'].includes(behaviour)) this.missing(`payment_behavior=${behaviour}`)
    const sid = newId('subscription'), start = now(), trial = p.trial_period_days === undefined ? 0 : int(p.trial_period_days, 'trial_period_days')
    const items = list(p.items).map(i => {
      for (const k of Object.keys(i)) if (!['price', 'price_data', 'quantity'].includes(k)) this.missing(`subscription items.${k}`)
      const price = i.price ? this.get(i.price, 'price') : this.createPrice(i.price_data ?? {})
      if (!price.recurring) fail('A subscription needs a recurring price.', 'items')
      return make('subscription_item', { subscription: sid, price, quantity: int(i.quantity ?? 1, 'items[quantity]'), current_period_start: start, metadata: {} })
    })
    if (!items.length) fail('Missing required param: items.', 'items', 'parameter_missing')
    if (new Set(items.map(interval)).size > 1) this.missing('items with different billing intervals')
    const end = start + (trial ? trial * DAY : period(items[0].price)), currency = items[0].price.currency
    for (const i of items) i.current_period_end = end
    const billed = items.map(i => ({ price: i.price, quantity: i.quantity, amount: trial ? 0 : i.price.unit_amount * i.quantity, item: i.id, start, end }))
    const subtotal = billed.reduce((a, b) => a + b.amount, 0), total = subtotal - this.discount(p.discounts, subtotal, currency)
    if (total && !method && behaviour !== 'default_incomplete') fail('This customer has no attached payment source or default payment method.', null, 'resource_missing')
    if (total && /declined/i.test(method)) behaviour === 'error_if_incomplete' ? fail('Your card was declined.', null, 'card_declined', 402) : this.missing('a declined first payment of a subscription')
    const sub = this.put(make('subscription', { id: sid, customer: p.customer, status: trial ? 'trialing' : total ? 'incomplete' : 'active', currency, metadata: plain(p.metadata), description: p.description ?? null, start_date: start, billing_cycle_anchor: trial ? end : start, cancel_at_period_end: false,
      ...(trial && { trial_start: start, trial_end: end }), items: { object: 'list', url: `/v1/subscription_items?subscription=${sid}`, has_more: false, data: items } }))
    this.intentData.set(sid, { discounts: p.discounts, rates: {} })
    const invoice = this.bill(sub, billed, { reason: 'subscription_create', total, subtotal, paid: !total, start, end: start })
    events.push(['customer.subscription.created', structuredClone(sub)])
    if (!total) { events.push(['invoice.paid', invoice], ['invoice.payment_succeeded', invoice]); return sub }
    const pi = this.createIntent({ amount: total, currency, customer: p.customer }, null, [])
    invoice.confirmation_secret = { client_secret: pi.client_secret, type: 'payment_intent' }
    // Older versions named the PaymentIntent on the invoice.
    if (this.clientVersion < '2025-03-31') invoice.payment_intent = pi.id
    this.pending.set(pi.id, { sub, invoice })
    if (method) this.confirmIntent({ payment_method: method }, pi.id, events)
    return sub
  }
  activate(pi, { sub, invoice }, events) {
    this.pending.delete(pi.id)
    Object.assign(invoice, { status: 'paid', amount_paid: invoice.amount_due, amount_remaining: 0 })
    sub.status = 'active'
    Object.assign(this.payments.at(-1), { subscription: sub.id })
    events.push(['customer.subscription.updated', sub], ['invoice.paid', invoice], ['invoice.payment_succeeded', invoice])
  }

  // The first invoice of a subscription: the subscription, what is due today and the charge behind it.
  subscribe(s, d, events) {
    s.customer ??= this.createCustomer({ email: s.customer_email ?? 'customer@example.com' }).id
    const lines = this.lines.get(s.id), sid = newId('subscription'), start = now(), end = start + (d.trial ? d.trial * DAY : period(lines.find(l => l.price.recurring).price))
    const items = lines.filter(l => l.price.recurring).map(l => make('subscription_item', { subscription: sid, price: l.price, quantity: l.quantity, current_period_start: start, current_period_end: end, metadata: {} }))
    const sub = this.put(make('subscription', { id: sid, customer: s.customer, status: d.trial ? 'trialing' : 'active', currency: s.currency, metadata: plain(d.subscriptionData?.metadata), start_date: start, billing_cycle_anchor: d.trial ? end : start, cancel_at_period_end: false,
      ...(d.trial && { trial_start: start, trial_end: end }), items: { object: 'list', url: `/v1/subscription_items?subscription=${sid}`, has_more: false, data: items } }))
    const billed = lines.map(l => ({ price: l.price, quantity: l.quantity, amount: l.amount_subtotal, item: items.find(i => i.price.id === l.price.id)?.id, start, end }))
    // As on Stripe, the first invoice's own period is the moment it was made. The service period is on its lines.
    const invoice = this.bill(sub, billed, { reason: 'subscription_create', total: s.amount_total, subtotal: s.amount_subtotal, paid: true, start, end: start })
    Object.assign(s, { subscription: sid, invoice: invoice.id })
    events.push(['customer.subscription.created', sub])
    if (s.amount_total) {
      const pi = this.createIntent({ amount: s.amount_total, currency: s.currency, customer: s.customer }, null, [])
      this.charge(pi, events)
      Object.assign(this.payments.at(-1), { session: s.id, subscription: sid })
      s.payment_status = 'paid'
    }
    events.push(['invoice.paid', invoice], ['invoice.payment_succeeded', invoice])
  }
  bill(sub, billed, { reason, total, subtotal, paid, start, end }) {
    const id = newId('invoice')
    const data = billed.map(b => ({ id: newId('line_item'), object: 'line_item', amount: b.amount, subtotal: b.amount, currency: sub.currency, description: this.objects.get(b.price.product)?.name ?? null, discountable: true, discounts: [], discount_amounts: [], invoice: id, livemode: false, metadata: {}, period: { start: b.start, end: b.end }, quantity: b.quantity, quantity_decimal: String(b.quantity), subscription: sub.id, pretax_credit_amounts: [], taxes: [],
      parent: b.item ? { type: 'subscription_item_details', invoice_item_details: null, subscription_item_details: { invoice_item: null, proration: !!b.proration, proration_details: null, subscription: sub.id, subscription_item: b.item } } : null,
      pricing: { type: 'price_details', price_details: { price: b.price.id, product: b.price.product }, unit_amount_decimal: String(b.price.unit_amount) } }))
    const invoice = this.put(make('invoice', { id, customer: sub.customer, currency: sub.currency, status: paid ? 'paid' : 'open', billing_reason: reason, amount_due: Math.max(total, 0), amount_paid: paid ? Math.max(total, 0) : 0, amount_remaining: paid ? 0 : Math.max(total, 0), amount_overpaid: 0, attempt_count: total ? 1 : 0, attempted: true, total, subtotal, metadata: {}, period_start: start, period_end: end,
      lines: { object: 'list', url: `/v1/invoices/${id}/lines`, has_more: false, data },
      parent: { type: 'subscription_details', quote_details: null, subscription_details: { subscription: sub.id, metadata: sub.metadata } } }))
    sub.latest_invoice = id
    return invoice
  }
  // Moves a subscription into its next period and makes the invoice for it.
  nextPeriod(sub, paid) {
    const old = { start: sub.items.data[0].current_period_start, end: sub.items.data[0].current_period_end }, start = old.end, end = start + period(sub.items.data[0].price)
    const billed = sub.items.data.map(i => ({ price: i.price, quantity: i.quantity, amount: i.price.unit_amount * i.quantity, item: i.id, start, end }))
    billed.push(...this.prorations.get(sub.id) ?? []); this.prorations.delete(sub.id)
    // As on Stripe, a renewal invoice's own period looks back one period.
    const invoice = this.bill(sub, billed, { reason: 'subscription_cycle', ...this.totals(sub, billed), paid, start: old.start, end: old.end })
    if (paid) for (const i of sub.items.data) Object.assign(i, { current_period_start: start, current_period_end: end })
    return { invoice, old, end }
  }
  // The checkout page a subscription came from. One made by the app has none.
  sessionOf(sub) { return this.all('checkout.session').find(s => s.subscription === sub.id) }
  totals(sub, billed) {
    const d = this.intentData.get(this.sessionOf(sub)?.id ?? sub.id), subtotal = billed.reduce((a, b) => a + b.amount, 0)
    // A coupon used once does not come back. Exclusive tax rates from checkout stay with their price.
    const kept = list(d.discounts).filter(x => this.couponOf(x).duration !== 'once')
    const off = subtotal > 0 ? this.discount(kept, subtotal, sub.currency) : 0
    const tax = billed.reduce((a, b) => a + (d.rates[b.price.id] ?? []).filter(r => !r.inclusive).reduce((t, r) => t + Math.round((b.amount - (subtotal ? Math.round(off * b.amount / subtotal) : 0)) * r.percentage / 100), 0), 0)
    return { total: subtotal - off + tax, subtotal }
  }
  // An extra charge in the middle of a period. It is rightful, like a renewal, so it is not a second charge for the order.
  charged(sub, amount, events) {
    const pi = this.createIntent({ amount, currency: sub.currency, customer: sub.customer }, null, [])
    this.charge(pi, events)
    Object.assign(this.payments.at(-1), { session: this.sessionOf(sub)?.id, subscription: sub.id, renewal: true })
  }
  // Bills at once what would otherwise wait for the next invoice. A credit does wait.
  invoiceNow(sub, lines, events) {
    const billed = [...this.prorations.get(sub.id) ?? [], ...lines]; this.prorations.delete(sub.id)
    if (!billed.length) return
    const sum = this.totals(sub, billed), invoice = this.bill(sub, billed, { reason: 'subscription_update', ...sum, paid: true, start: now(), end: now() })
    if (sum.total > 0) this.charged(sub, sum.total, events)
    if (sum.total < 0) this.prorations.set(sub.id, [{ ...billed.at(-1), amount: sum.total }])
    events.push(['invoice.paid', invoice], ['invoice.payment_succeeded', invoice])
  }
  updateSubscription(p, id, events) {
    const sub = this.get(id, 'subscription')
    if (sub.status === 'canceled') fail('A canceled subscription can only update its cancellation_details and metadata.')
    if (p.items) this.changePlan(sub, p, events)
    if (p.cancel_at_period_end !== undefined) sub.cancel_at_period_end = yes(p.cancel_at_period_end)
    if (p.metadata) sub.metadata = Object.fromEntries(Object.entries({ ...sub.metadata, ...p.metadata }).filter(([, v]) => v !== ''))
    events.push(['customer.subscription.updated', sub]); return sub
  }
  // Swaps, adds or removes items. Unless asked not to, the unused part of the period is credited at the old price
  // and charged at the new one, on the next invoice.
  changePlan(sub, p, events) {
    const behaviour = p.proration_behavior ?? 'create_prorations'
    if (!['create_prorations', 'always_invoice', 'none'].includes(behaviour)) this.missing(`proration_behavior=${behaviour}`)
    if (sub.status === 'incomplete') this.missing('changing an unpaid subscription')
    let items = [...sub.items.data]
    const was = interval(items[0])
    for (const change of list(p.items)) {
      for (const k of Object.keys(change)) if (!['id', 'price', 'price_data', 'quantity', 'deleted'].includes(k)) this.missing(`subscription items.${k}`)
      const at = change.id === undefined ? -1 : items.findIndex(i => i.id === change.id)
      if (change.id !== undefined && at < 0) fail(`No such subscription item: '${change.id}'`, 'items', 'resource_missing', 404)
      if (yes(change.deleted)) { if (at < 0) fail('An item to delete needs its id.', 'items'); items.splice(at, 1); continue }
      const price = change.price ? this.get(change.price, 'price') : change.price_data ? this.createPrice(change.price_data) : items[at]?.price
      if (!price?.recurring) fail('A subscription needs a recurring price.', 'items')
      const quantity = change.quantity === undefined ? items[at]?.quantity ?? 1 : int(change.quantity, 'items[quantity]')
      if (at >= 0) items[at] = { ...items[at], price, quantity }
      else items.push(make('subscription_item', { subscription: sub.id, price, quantity, current_period_start: items[0].current_period_start, current_period_end: items[0].current_period_end, metadata: {} }))
    }
    if (!items.length) fail('A subscription needs at least one item.', 'items')
    if (new Set(items.map(interval)).size > 1) this.missing('items with different billing intervals')
    if (sub.status !== 'trialing' && interval(items[0]) !== was) {
      // A new interval starts a new period today: the unused time is credited and the new period is billed at once.
      const start = now(), end = start + period(items[0].price), credit = behaviour === 'none' ? [] : this.prorate(sub.items.data, [])
      items = items.map(i => ({ ...i, current_period_start: start, current_period_end: end }))
      this.invoiceNow(sub, [...credit, ...items.map(i => ({ price: i.price, quantity: i.quantity, amount: i.price.unit_amount * i.quantity, item: i.id, start, end }))], events)
      sub.billing_cycle_anchor = start
    } else if (sub.status !== 'trialing' && behaviour !== 'none') {
      const lines = this.prorate(sub.items.data, items)
      if (behaviour === 'always_invoice') this.invoiceNow(sub, lines, events)
      else this.prorations.set(sub.id, [...this.prorations.get(sub.id) ?? [], ...lines])
    }
    sub.items = { ...sub.items, data: items }
  }
  prorate(before, after) {
    const { current_period_start: from, current_period_end: end } = before[0], start = now(), unused = Math.max(0, end - start) / (end - from)
    const same = (a, b) => a.id === b.id && a.price.id === b.price.id && a.quantity === b.quantity
    const line = (i, sign) => ({ price: i.price, quantity: i.quantity, amount: sign * Math.round(i.price.unit_amount * i.quantity * unused), item: i.id, start, end, proration: true })
    return [...before.filter(a => !after.some(b => same(a, b))).map(i => line(i, -1)), ...after.filter(a => !before.some(b => same(a, b))).map(i => line(i, 1))]
  }
  endSubscription(id, events) {
    const sub = this.get(id, 'subscription')
    if (sub.status === 'canceled') fail(`No such subscription: '${id}'`, 'id', 'resource_missing', 404)
    Object.assign(sub, { status: 'canceled', canceled_at: now(), ended_at: now() }); this.ended.add(sub.id)
    for (const [id, due] of this.pending) if (due.sub === sub) { this.pending.delete(id); this.get(id).status = 'canceled' }
    events.push(['customer.subscription.deleted', sub]); return sub
  }
  // What happens to a subscription later: it renews (or a trial turns into a paid plan), the next charge fails
  // for good, or someone cancels it in the Dashboard.
  async laterInLife() {
    const sub = this.all('subscription').reverse().find(s => s.status === 'active' || s.status === 'trialing')
    const kind = sub && this.point('subscription later')
    if (!kind) return
    const events = []
    // One set to end with its period is never charged again.
    if (kind.startsWith('renew') && !sub.cancel_at_period_end) {
      // What the shop says now, to compare with what it says after the renewal.
      if (kind !== 'renewal_fails') this.before = await this.snapshot?.()
      if (sub.status === 'trialing') events.push(['customer.subscription.trial_will_end', structuredClone(sub)])
      if (kind === 'renewal_fails') {
        const { invoice } = this.nextPeriod(sub, false)
        sub.status = 'past_due'
        events.push(['invoice.payment_failed', invoice], ['customer.subscription.updated', sub])
        await this.emit(events.splice(0), 'webhook'); await this.settled()
      } else {
        const { invoice, old, end } = this.nextPeriod(sub, true)
        sub.status = 'active'
        events.push(['customer.subscription.updated', sub])
        if (invoice.amount_due) {
          const pi = this.createIntent({ amount: invoice.total, currency: sub.currency, customer: sub.customer }, null, [])
          this.charge(pi, events)
          Object.assign(this.payments.at(-1), { session: this.sessionOf(sub)?.id, subscription: sub.id, renewal: true })
        }
        this.renewed.push({ subscription: sub.id, from: old.end, to: end })
        events.push(['invoice.paid', invoice], ['invoice.payment_succeeded', invoice])
        await this.emit(events, 'webhook', kind === 'renews_repeat' ? 'repeat' : undefined)
        return
      }
    }
    // Stripe gives up after its retries and cancels.
    this.endSubscription(sub.id, events)
    await this.emit(events, 'webhook')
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
    const due = this.pending.get(pi.id)
    if (due) this.activate(pi, due, events)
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
    if (ch.disputed && this.all('dispute').find(d => d.charge === ch.id).status !== 'won') fail(`Charge ${ch.id} has been charged back; cannot issue a refund.`, null, 'charge_disputed')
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
      if (s.mode === 'subscription') this.subscribe(s, d, events)
      else if (s.amount_total) {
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
    await this.laterInLife(); await this.settled()
    const p = this.payments.find(p => !p.renewal && !this.refunded(p.id))
    if (!p) return
    if (this.point('owner refund') === 'dashboard_refund') {
      const events = []; this.createRefund({ charge: p.id }, null, events); this.outside.add(p.id)
      return this.emit(events, 'webhook')
    }
    const kind = this.point('cardholder dispute')
    if (kind) await this.dispute(p, kind === 'dispute_lost')
  }
  // The cardholder asks the bank for the money back. It is taken at once, and weeks later the bank decides.
  async dispute(p, lost) {
    const ch = this.get(p.id), at = now()
    const d = this.put(make('dispute', { amount: p.amount, charge: ch.id, payment_intent: ch.payment_intent, currency: ch.currency, reason: 'fraudulent', status: 'needs_response', metadata: {} }))
    ch.disputed = true; p.dispute = 'open'
    d.evidence_details = { ...d.evidence_details, due_by: at + 7 * DAY }
    await this.emit([['charge.dispute.created', d], ['charge.dispute.funds_withdrawn', d]], 'webhook'); await this.settled()
    d.status = p.dispute = lost ? 'lost' : 'won'
    await this.emit([...(lost ? [] : [['charge.dispute.funds_reinstated', d]]), ['charge.dispute.closed', d]], 'webhook')
  }

  // Link each payment to an order by whatever the app stored: a session, a PaymentIntent, metadata or a reference.
  resolve(orders) {
    const find = (ids, refs) => orders.find(o => o.payment && [].concat(o.payment).some(x => ids.includes(x))) ?? orders.find(o => refs.includes(String(o.ref)))
    const values = (...objects) => objects.flatMap(o => Object.values(o ?? {})).filter(Boolean).map(String)
    for (const p of this.payments) {
      const pi = this.get(p.intent), s = this.all('checkout.session').find(s => s.payment_intent === pi.id || s.id === p.session), sub = p.subscription && this.get(p.subscription)
      const ids = [p.id, pi.id, s?.id, sub?.id].filter(Boolean), refs = [s?.client_reference_id, ...values(s?.metadata, pi.metadata, sub?.metadata)].filter(Boolean).map(String)
      const order = find(ids, refs)
      p.order_ref = order ? String(order.ref) : refs[0] ?? pi.id
      p.ended = !!sub && this.ended.has(sub.id)
    }
    this.memberships = this.all('subscription').map(sub => {
      const s = this.all('checkout.session').find(s => s.subscription === sub.id), paid = this.payments.filter(p => p.subscription === sub.id)
      const refs = [s?.client_reference_id, ...values(s?.metadata, sub.metadata)].filter(Boolean).map(String), order = find([s?.id, sub.id].filter(Boolean), refs)
      const ref = paid.find(p => !p.renewal)?.order_ref ?? (order ? String(order.ref) : refs[0] ?? sub.id)
      // A later charge belongs to the same order as the first one.
      for (const p of paid) p.order_ref = ref
      return { ref, trial: !!sub.trial_start, ended: this.ended.has(sub.id), renewals: this.renewed.filter(r => r.subscription === sub.id) }
    })
  }
}
