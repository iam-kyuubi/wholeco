import test from 'node:test'
import assert from 'node:assert/strict'
import config from '../examples/stripe.config.mjs'
import { hunt, run } from '../src/hunt.mjs'
import { html } from '../src/report.mjs'
test('fragile Stripe shop: planted mistakes are found through the official library', async () => {
  process.env.FRAGILE = '1'
  const r = await hunt(config), ids = r.findings.map(f => f.id).sort()
  assert.deepEqual([ids, r.unstable.map(f => f.id)], [['fulfilled_once: customer return refresh', 'fulfilled_once: hook checkout.session.completed race', 'refund_is_recorded: owner refund dashboard_refund', 'return_refunded_once: request refund offline'], []])
  assert.equal(JSON.stringify(html(r, 'x', 'ar')).includes('undefined'), false)
  // A repeated event alone is harmless here because the success page already delivered. It takes a closed tab as well.
  const pair = await run(config, [{ point: 'customer return#1', kind: 'closed_tab' }, { point: 'hook checkout.session.completed#1', kind: 'duplicate' }])
  assert.deepEqual(pair.broken.map(b => b.law), ['fulfilled_once'])
})
