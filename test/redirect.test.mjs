// The redirect must work with the library versions people really have installed, not only the newest.
import test from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { StripeCompany, API_KEY } from '../src/stripe.mjs'
for (const lib of ['stripe', 'stripe14', 'stripe17', 'stripe20']) test(`calls from ${lib} reach the simulator`, { timeout: 60_000 }, async () => {
  const company = await new StripeCompany({ events: [] }).start()
  try {
    const code = `import S from '${lib}'; const s = new S('${API_KEY}'); for (let i = 0; i < 3; i++) console.log((await s.paymentIntents.create({ amount: 500, currency: 'usd' })).object)`
    const out = await new Promise((ok, no) => execFile(process.execPath, ['--input-type=module', '-e', code], { cwd: new URL('..', import.meta.url), timeout: 45_000, env: { ...process.env, WHOLECO_STRIPE_URL: company.url, NODE_OPTIONS: `--import=${new URL('../src/redirect.mjs', import.meta.url).href}` } }, (e, o, err) => e ? no(new Error(err || String(e))) : ok(o)))
    assert.equal(out.trim(), 'payment_intent\npayment_intent\npayment_intent')
  } finally { await company.stop() }
})
