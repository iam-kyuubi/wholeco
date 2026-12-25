import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import config from '../examples/php/config.mjs'
import laravel from '../examples/laravel/config.mjs'
import { hunt, run } from '../src/hunt.mjs'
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

// Needs a fresh Laravel app in LARAVEL_DIR, holding the two files of examples/laravel.
const noLaravel = !process.env.LARAVEL_DIR && !process.env.REQUIRE_PHP && 'LARAVEL_DIR is not set'
test('a Laravel app is tested without changing its code', { skip: noLaravel }, async () => {
  process.env.FRAGILE = '1'
  const bad = await hunt(laravel)
  assert.equal(bad.baselineBroken, undefined, JSON.stringify(bad.log)); assert.ok(bad.findings?.some(f => f.law === 'fulfilled_once'), JSON.stringify([bad.log, bad.stderr, bad.findings?.map(f => f.id)]))
  delete process.env.FRAGILE
  const good = await hunt(laravel)
  assert.deepEqual(good.findings.filter(f => !f.faults.some(x => ['drop', 'dashboard_refund'].includes(x.kind))).map(f => f.id), [])
})
test('artisan serve passes the redirect on, with and without --no-reload', { skip: noLaravel }, async () => {
  const seen = async flags => {
    let redirected
    // Only asks the app what it was given. Nothing is bought, so Stripe is never called.
    await run({ ...laravel, command: ['php', 'artisan', 'serve', '--host=127.0.0.1', '--port=$PORT', ...flags], helpers: true, story: async ({ app }) => { redirected = (await (await fetch(app + '/probe')).json()).redirected } })
    return redirected
  }
  assert.deepEqual([await seen(['--no-reload']), await seen([])], [true, true])
})
