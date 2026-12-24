import test from 'node:test'
import assert from 'node:assert/strict'
import config, { CORPUS } from '../examples/corpus/config.mjs'
import { hunt, run as once } from '../src/hunt.mjs'
// A mistake bad enough to break the normal day is reported there instead of by a fault.
const run = async bug => { process.env.BUG = bug; return hunt(config) }
// One mistake at a time, so a finding can be traced to it.
const only = process.env.CORPUS_BUG
for (const [bug, law] of Object.entries(CORPUS)) test(`corpus: ${bug} is found`, { skip: only && only !== bug }, async () => {
  const r = await run(bug); assert.ok([...r.findings, ...r.baselineBroken ?? []].some(f => f.law === law), r.findings.map(f => f.id).join('\n'))
})
test('corpus: a second copy placed during a gateway call finds check-then-act by itself', { skip: only && only !== 'check_then_act' }, async () => {
  process.env.BUG = 'check_then_act'
  const r = await once(config, [{ point: 'hook checkout.session.completed#1', kind: 'overlap_later' }])
  assert.ok(r.broken.some(b => b.law === 'fulfilled_once'), JSON.stringify(r.log))
})
test('corpus: the correct shop has no finding', { skip: only && only !== 'none' }, async () => {
  const r = await run('none'); assert.equal(r.baselineBroken, undefined); assert.deepEqual([r.findings.map(f => f.id), r.unstable.map(f => f.id)], [[], []])
})
