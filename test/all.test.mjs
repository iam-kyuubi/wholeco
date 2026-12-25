import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import config from '../examples/wholeco.config.mjs'
import { hunt, run, coverage } from '../src/hunt.mjs'
import { agentRun } from '../src/agent.mjs'
import { compare, markdown, html } from '../src/report.mjs'
import { judge, LAWS } from '../src/laws.mjs'
const as = async (fragile, fn) => { if (fragile) process.env.FRAGILE = '1'; else delete process.env.FRAGILE; try { return await fn() } finally { delete process.env.FRAGILE } }
let bad, good
test('fragile shop: known mistakes are found', async () => {
  bad = await as(true, () => hunt(config))
  const ids = bad.findings.map(f => f.id)
  assert.equal(ids.length, 4, ids.join('\n'))
  for (const id of ['paid_order_is_live: webhook payment.captured early', 'paid_order_is_live: webhook payment.captured drop', 'charged_once: request payment lost_reply', 'return_refunded_once: request refund lost_reply']) assert.ok(ids.includes(id), id + '\n' + ids.join('\n'))
})
test('sturdy shop: no false alarms', async () => {
  good = await as(false, () => hunt(config))
  assert.equal(good.baselineBroken, undefined); assert.deepEqual([good.findings, good.unstable, good.skipped], [[], [], 0])
})
test('cancelling an unpaid order owes nothing', () => {
  const c = { payments: [], refunds: [], refunded: () => 0 }, o = [{ ref: '1', total: 5, status: 'cancelled' }]
  assert.deepEqual(judge(c, o, [{ ref: '1', amount: 5 }]), [])
  assert.deepEqual(judge({ ...c, payments: [{ id: 'p', order_ref: '1', amount: 5 }] }, o, [{ ref: '1', amount: 5 }]).map(b => b.law), ['paid_order_is_live', 'return_is_refunded'])
})
test('what a customer may do is off in the plain run, then offered as a fault', async () => {
  const seen = [], c = { ...config, story: x => { seen.push(x.does('two_tabs')); return config.story(x) } }
  const plain = await as(false, () => run(c)), act = plain.options.filter(o => o.kind === 'two_tabs')
  assert.ok(coverage(plain, c).tried.includes('two_tabs') && coverage(plain, c).missed.some(m => m.what === 'last_item'))
  assert.deepEqual(act, [{ point: 'customer two_tabs#1', kind: 'two_tabs' }]); await as(false, () => run(c, act)); assert.deepEqual(seen, [false, true])
})
test('a story where nobody buys is not an all-clear', async () => {
  assert.equal((await as(false, () => hunt({ ...config, story: async () => {} }))).nothingBought, true)
})
test('pull request door reports only what is new', () => {
  assert.equal(compare(good, bad).added.length, bad.findings.length); assert.equal(compare(bad, bad).added.length, 0)
  assert.match(markdown(compare(bad, good)), /Fixed by this change/)
  assert.match(markdown(compare(good, bad)), /<details><summary>Replay: [\s\S]*\n1\. /)
})
test('client report covers every finding in both languages and escapes names', () => {
  for (const l of ['en', 'ar']) { const h = html(bad, '<script>', l); assert.equal(h.split('<section>').length - 1, bad.findings.length + 1); assert.ok(!h.includes('undefined') && !h.includes('<script>')) }
})
test('agent door: graded on final state', async () => {
  const a = n => agentRun(['node', fileURLToPath(new URL(`../examples/agent-${n}.mjs`, import.meta.url))])
  const naive = await a('naive'); assert.equal(naive.passed, false); assert.equal(naive.broken[0].law, 'return_refunded_once')
  assert.equal((await a('careful')).passed, true)
})
test('a broken app is an error, not a pass', async () => { await assert.rejects(run({ ...config, command: ['node', 'missing.mjs'] }), /did not start/) })
test('a refund the shop recorded is not a loss, even if the person who asked saw an error', () => {
  const co = n => ({ payments: [{ id: 'a', order_ref: '1', amount: 100 }], refunds: Array(n).fill({ payment_id: 'a', amount: 40 }), refunded: () => 40 * n })
  const laws = (n, order) => judge(co(n), [{ ref: '1', total: 100, ...order }]).map(b => b.law)
  assert.deepEqual([laws(1, { status: 'returned' }), laws(1, { status: 'paid', refunded: 40 }), laws(1, { status: 'paid' }), laws(2, { status: 'returned' })], [[], [], ['refund_is_recorded'], ['return_refunded_once']])
})
test('every law can fire', () => {
  const co = (payments, refunds = []) => ({ payments, refunded: id => refunds.filter(r => r[0] === id).reduce((a, r) => a + r[1], 0) }), p = (id = 'a') => ({ id, order_ref: '1', amount: 100 }), o = (status = 'paid') => [{ ref: '1', total: 100, status }], ret = [{ ref: '1', amount: 40 }]
  const fired = [judge(co([p()]), o('cancelled')), judge(co([p(), p('b')]), o()), judge(co([p()], [['a', 80]]), o('returned'), ret), judge(co([p()]), o(), ret), judge(co([]), o()), judge(co([p()]), [{ ...o()[0], fulfilled: 2 }]), judge(co([p(), { ...p('b'), order_ref: '2' }]), [...o(), { ...o()[0], ref: '2' }], [], 1), judge({ ...co([p()], [['a', 100]]), outside: new Set(['a']) }, o())].flat().map(b => b.law)
  const renewed = (before, after) => ({ ...co([p(), { ...p('r'), renewal: true }]), memberships: [{ ref: '1', renewals: [{}] }], before: [{ ref: '1', total: 100, status: 'paid', paid_until: before }], after })
  fired.push(...judge(renewed(0), o('cancelled')).map(b => b.law), ...judge(renewed(86400), [{ ...o()[0], paid_until: 86400 * 70 }]).map(b => b.law))
  fired.push(...judge(co([{ ...p(), dispute: 'lost' }]), o()).map(b => b.law))
  // app_stays_up is not judged from money, the corpus covers it.
  assert.deepEqual(new Set([...fired, 'app_stays_up', ...judge(co([{ ...p(), ended: true }]), o()).map(b => b.law), ...judge(co([p()]), [{ ref: '1', total: 300, status: 'paid' }]).map(b => b.law)]), new Set(Object.keys(LAWS)))
})
