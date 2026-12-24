import test from 'node:test'
import assert from 'node:assert/strict'
import config from '../examples/subscription.config.mjs'
import { hunt } from '../src/hunt.mjs'
test('a membership that never takes access away is found', async () => {
  process.env.FRAGILE = '1'
  const ids = (await hunt(config)).findings.map(f => f.id)
  for (const kind of ['cancelled_outside', 'renewal_fails']) assert.ok(ids.includes(`ended_subscription_has_no_access: subscription later ${kind}`), ids.join('\n'))
})
test('a membership that takes access away is not blamed for it', async () => {
  delete process.env.FRAGILE
  const r = await hunt(config)
  assert.equal(r.baselineBroken, undefined); assert.deepEqual(r.findings.filter(f => f.law === 'ended_subscription_has_no_access').map(f => f.id), []); assert.ok(r.coverage.tried.includes('subscription_end'))
  // This shop does not follow refunds made in the Dashboard, which is true and not about subscriptions.
  assert.deepEqual(r.findings.filter(f => !f.faults.some(x => x.kind === 'drop' || x.kind === 'dashboard_refund')).map(f => f.id), [])
})
