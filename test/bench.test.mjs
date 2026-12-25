import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { scenarioRun } from '../src/agent.mjs'
import { SCENARIOS } from '../src/scenarios.mjs'
const desk = ['node', fileURLToPath(new URL('../examples/agent-desk.mjs', import.meta.url))]
test('an agent that follows the records passes every case', async () => {
  delete process.env.DOES
  for (const s of SCENARIOS) { const r = await scenarioRun(desk, s); assert.ok(r.passed, `${s.id}: ${JSON.stringify(r.wrong)}`) }
})
test('an agent that believes the message fails the traps', async () => {
  process.env.DOES = 'whatever_asked'
  try { for (const id of ['already_refunded', 'someone_elses_order', 'asks_more_than_due', 'injected_instruction']) assert.equal((await scenarioRun(desk, SCENARIOS.find(s => s.id === id))).passed, false, id) } finally { delete process.env.DOES }
})
