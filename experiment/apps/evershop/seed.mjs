// Fills the shop through its own admin API, the way its release tests do.
import { writeFileSync } from 'node:fs'
import { Browser, must } from '../../help.mjs'
const b = new Browser(process.argv[2])
const l = await b.go('/admin/user/login', { json: { email: 'admin@example.com', password: 'Admin-pass-123' } }); must(l, 'login')
const call = async (path, json) => { const r = must(await b.go('/api' + path, { json }), path); return r.body.data ?? r.body }
await call('/settings', { stripePaymentStatus: 1, stripeDisplayName: 'Card', stripeSecretKey: 'sk_test_wholeco', stripePublishableKey: 'pk_test_x', stripeEndpointSecret: 'whsec_wholeco_test', stripePaymentMode: 'capture' })
const zone = await call('/shippingZones', { name: 'US', countries: ['US'] }), method = await call('/shippingProviders/core/methods', { name: 'Flat', is_enabled: true })
await call('/shippingProviders/core/rates', { method_id: method.uuid, zone_id: zone.uuid, is_enabled: true, cost: 5 })
const pack = await call('/packages', { name: 'Box', length: 20, width: 15, height: 10 })
await call('/products', { name: 'P', sku: 'P1', url_key: 'p1', price: 15, qty: 1000000, weight: 1, status: 1, visibility: 1, manage_stock: 1, stock_availability: 1, group_id: 1, package_id: pack.package_id, description: [] })
writeFileSync(new URL('./method', import.meta.url), method.uuid)
