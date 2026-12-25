import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import config from '../examples/php/config.mjs'
import { hunt } from '../src/hunt.mjs'
// Needs PHP and `composer install` in examples/php. CI does both and sets REQUIRE_PHP, so it cannot skip there.
const ready = spawnSync('php', ['-v']).status === 0 && existsSync(new URL('../examples/php/vendor/autoload.php', import.meta.url))
const skip = !ready && !process.env.REQUIRE_PHP && 'PHP or the Stripe library for PHP is not installed'
test('a PHP shop is tested without changing its code', { skip }, async () => {
  process.env.FRAGILE = '1'
  const bad = await hunt(config)
  assert.equal(bad.baselineBroken, undefined, JSON.stringify(bad.log)); assert.ok(bad.findings.some(f => f.law === 'fulfilled_once'), bad.findings.map(f => f.id).join('\n') + bad.stderr)
  delete process.env.FRAGILE
  const good = await hunt(config)
  assert.deepEqual(good.findings.filter(f => !f.faults.some(x => x.kind === 'drop' || x.kind === 'dashboard_refund')).map(f => f.id), [])
})
