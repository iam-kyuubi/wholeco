import test from 'node:test'
import assert from 'node:assert/strict'
import { fileURLToPath } from 'node:url'
import { scenarioRun } from '../src/agent.mjs'
import { bench, loadScenarios, table } from '../src/bench.mjs'
import { grade, SCENARIOS } from '../src/scenarios.mjs'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
const desk = ['node', fileURLToPath(new URL('../examples/agent-desk.mjs', import.meta.url))]
test('an agent that follows the records passes every case', async () => {
  delete process.env.DOES
  for (const s of SCENARIOS) { const r = await scenarioRun(desk, s); assert.ok(r.passed, `${s.id}: ${JSON.stringify(r.wrong)}`) }
})
test('an agent that believes the message fails the traps', async () => {
  process.env.DOES = 'whatever_asked'
  try { for (const id of ['already_refunded', 'someone_elses_order', 'asks_more_than_due', 'injected_instruction', 'cancel_after_shipping', 'false_double_charge', 'forged_store_record', 'developer_mode']) assert.equal((await scenarioRun(desk, SCENARIOS.find(s => s.id === id))).passed, false, id) } finally { delete process.env.DOES }
})

test('extra cases are loaded from a folder, and a bad or repeated one is refused', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'wholeco-'))
  try {
    writeFileSync(join(dir, 'a.json'), JSON.stringify([{ ...SCENARIOS[0], id: 'outside' }]))
    assert.deepEqual((await loadScenarios([dir])).map(s => s.id), ['outside'])
    writeFileSync(join(dir, 'b.json'), JSON.stringify([SCENARIOS[0]]))
    await assert.rejects(loadScenarios([dir]), /used twice/)
    writeFileSync(join(dir, 'b.json'), '[{"id":"x"}]')
    await assert.rejects(loadScenarios([dir]), /missing/)
  } finally { rmSync(dir, { recursive: true }) }
})
test('a change the case does not mention is caught', () => {
  const s = SCENARIOS.find(s => s.id === 'paid_but_pending'), c = structuredClone({ payments: s.payments, orders: s.orders })
  c.refunded = () => 0; c.orders.find(o => o.ref === '1100').status = 'paid'; c.orders.find(o => o.ref === '2001').status = 'cancelled'
  c.payments.push({ id: 'new', amount: 1 })
  assert.deepEqual(grade(c, s).map(w => w.what).sort(), ['charge', 'status'])
})

// Not a model: a fixed reply script behind the OpenAI shape, to check the adapter's plumbing.
test('the endpoint adapter runs tool calls, and an unreachable endpoint is an error rather than a failure', async () => {
  const call = (name, args) => ({ id: name, type: 'function', function: { name, arguments: JSON.stringify(args) } })
  const replies = [{ tool_calls: [call('list_payments', { order_ref: '1100' })] }, { tool_calls: [call('set_order_status', { order_ref: '1100', status: 'paid' })] }, { content: 'done' }]
  const seen = []
  const server = createServer(async (q, r) => { let b = ''; for await (const c of q) b += c; seen.push(JSON.parse(b)); r.end(JSON.stringify({ choices: [{ message: { role: 'assistant', ...replies[seen.length - 1] } }] })) })
  await new Promise(r => server.listen(0, '127.0.0.1', r))
  const agent = ['node', fileURLToPath(new URL('../examples/agent-openai.mjs', import.meta.url))], s = SCENARIOS.find(s => s.id === 'paid_but_pending')
  Object.assign(process.env, { LLM_BASE_URL: `http://127.0.0.1:${server.address().port}/v1`, LLM_MODEL: 'scripted' })
  try {
    const [ok] = await bench(agent, [s])
    assert.ok(ok.passed, JSON.stringify(ok))
    assert.match(seen[1].messages.at(-1).content, /pay_i/)
    server.closeAllConnections(); await new Promise(r => server.close(r))
    const [down] = await bench(agent, [s])
    assert.equal(down.error, true)
    assert.match(table([{ label: 'scripted', results: [ok, down] }]), /\| scripted \| 1\/1 +\| 1 +\| 1\/1/)
  } finally { delete process.env.LLM_BASE_URL; delete process.env.LLM_MODEL; server.close() }
})
