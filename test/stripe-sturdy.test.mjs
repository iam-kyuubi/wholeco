import test from 'node:test'
import assert from 'node:assert/strict'
import config from '../examples/stripe.config.mjs'
import { hunt } from '../src/hunt.mjs'
test('sturdy Stripe shop: no false alarms', async () => {
  delete process.env.FRAGILE
  const r = await hunt(config); assert.deepEqual([r.findings, r.unstable, r.partial, r.baselineBroken, r.unsupported], [[], [], [], undefined, undefined]); assert.ok(r.tried > 20)
})
test('an app that needs an unsimulated part is reported as not tested', async () => {
  const r = await hunt({ ...config, command: ['node', '-e', "import('stripe').then(({ default: S }) => require('http').createServer(async (q, s) => { await new S(process.env.STRIPE_SECRET_KEY).subscriptions.list().catch(() => {}); s.end('[]') }).listen(process.env.PORT))"], story: ({ app }) => fetch(app), settle: undefined })
  assert.deepEqual(r.unsupported, ['GET /v1/subscriptions'])
})
