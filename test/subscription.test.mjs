import test from 'node:test'
import assert from 'node:assert/strict'
import config from '../examples/subscription.config.mjs'
import { hunt } from '../src/hunt.mjs'
test('a membership that never takes access away is found', async () => {
  process.env.FRAGILE = '1'
  const ids = (await hunt(config)).findings.map(f => f.id)
  for (const kind of ['cancelled_outside', 'renewal_fails']) assert.ok(ids.includes(`ended_subscription_has_no_access: subscription later ${kind}`), ids.join('\n'))
  assert.ok(ids.includes('lost_dispute_ends_access: cardholder dispute dispute_lost'), ids.join('\n'))
})
test('a membership that takes access away is not blamed for it', async () => {
  delete process.env.FRAGILE
  const r = await hunt(config)
  assert.equal(r.baselineBroken, undefined); assert.deepEqual(r.findings.filter(f => f.law === 'ended_subscription_has_no_access').map(f => f.id), []); assert.ok(r.coverage.tried.includes('subscription_end'))
  // This shop does not follow refunds made in the Dashboard, which is true and not about subscriptions.
  assert.deepEqual(r.findings.filter(f => !f.faults.some(x => x.kind === 'drop' || x.kind === 'dashboard_refund')).map(f => f.id), [])
})
const renewal = f => f.faults.every(x => x.kind.startsWith('renew'))
test('a renewal that cuts access off, or is counted twice, is found', async () => {
  delete process.env.FRAGILE
  try {
    process.env.BUG = 'cuts_off'
    assert.ok((await hunt(config)).findings.some(f => f.id === 'renewal_keeps_access: subscription later renews'))
    process.env.BUG = 'adds_days'
    const ids = (await hunt(config)).findings.filter(renewal).map(f => f.id)
    assert.deepEqual(ids, ['renewal_counted_once: subscription later renews_repeat'])
  } finally { delete process.env.BUG }
})
test('a membership with a free trial: converting, failing and cancelling raise no false alarm', async () => {
  delete process.env.FRAGILE; process.env.TRIAL = '1'
  try {
    const r = await hunt(config)
    assert.equal(r.nothingBought, undefined); assert.equal(r.baselineBroken, undefined); assert.ok(r.coverage.tried.includes('trial'))
    assert.deepEqual(r.findings.filter(f => !f.faults.some(x => x.kind === 'drop' || x.kind === 'dashboard_refund')).map(f => f.id), [])
    process.env.FRAGILE = '1'
    assert.ok((await hunt(config)).findings.some(f => f.id === 'ended_subscription_has_no_access: subscription later cancelled_outside'))
  } finally { delete process.env.TRIAL; delete process.env.FRAGILE }
})
