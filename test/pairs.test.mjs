import test from 'node:test'
import assert from 'node:assert/strict'
import config from '../examples/wholeco.config.mjs'
import { hunt } from '../src/hunt.mjs'
test('sturdy shop holds under every pair of failures', async () => {
  delete process.env.FRAGILE
  const r = await hunt(config, { depth: 2 })
  assert.equal(r.baselineBroken, undefined); assert.deepEqual([r.findings, r.unstable, r.skipped], [[], [], 0]); assert.ok(r.tried > 100)
  console.log('pairs run:', r.tried)
})
