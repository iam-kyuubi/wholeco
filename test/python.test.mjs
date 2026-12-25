import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import config from '../examples/python/config.mjs'
import django from '../examples/django/config.mjs'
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

const noDjango = spawnSync(django.command[0], ['-c', 'import django, stripe']).status !== 0 && 'Django or the Python stripe library is not installed'
test('a Django app is tested without changing its code', { skip: noDjango }, async () => {
  process.env.FRAGILE = '1'
  const bad = await hunt(django)
  assert.equal(bad.baselineBroken, undefined, JSON.stringify(bad.log)); assert.ok(bad.findings?.some(f => f.law === 'fulfilled_once'), JSON.stringify([bad.log, bad.stderr, bad.findings?.map(f => f.id)]))
  delete process.env.FRAGILE
  const good = await hunt(django)
  assert.deepEqual(good.findings.filter(f => !f.faults.some(x => ['drop', 'dashboard_refund'].includes(x.kind))).map(f => f.id), [])
})
