import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import config from '../examples/python/config.mjs'
import { hunt } from '../src/hunt.mjs'
// Needs the Stripe library for Python. CI installs it.
const skip = spawnSync(config.command[0], ['-c', 'import stripe']).status !== 0 && 'the Python stripe library is not installed'
test('a Python shop is tested without changing its code', { skip }, async () => {
  process.env.FRAGILE = '1'
  const bad = await hunt(config)
  assert.equal(bad.baselineBroken, undefined); assert.ok(bad.findings.some(f => f.law === 'fulfilled_once'), bad.findings.map(f => f.id).join('\n'))
  delete process.env.FRAGILE
  const good = await hunt(config)
  assert.deepEqual(good.findings.filter(f => !f.faults.some(x => x.kind === 'drop' || x.kind === 'dashboard_refund')).map(f => f.id), [])
})
