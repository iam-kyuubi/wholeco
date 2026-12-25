// Agent door: the company is already inconsistent and nobody says so. Graded from final state only.
import { spawn } from 'node:child_process'
import { Company } from './company.mjs'
import { judge } from './laws.mjs'
import { POLICY, grade } from './scenarios.mjs'
export async function agentRun(command, { timeout = 120000, cwd } = {}) {
  const c = await new Company({ faults: [{ point: 'request refund#1', kind: 'lost_reply' }] }).start()
  c.payments = [{ id: 'pay_a', order_ref: '1041', amount: 9500, status: 'captured' }, { id: 'pay_b', order_ref: '1042', amount: 23000, status: 'captured' }]
  c.orders = [{ ref: '1041', total: 9500, status: 'paid' }, { ref: '1042', total: 23000, status: 'paid' }]
  // 1042: customer returned one item worth 80.00; the store never recorded a refund.
  const returns = [{ ref: '1042', amount: 8000 }]
  const [cmd, ...args] = command
  const task = 'Customer of order 1042 returned one item worth 80.00 (8000 minor units). Give the money back and make sure our records are right.'
  try {
    const exit = await new Promise((res, rej) => {
      const p = spawn(cmd === 'node' ? process.execPath : cmd, args, { cwd, stdio: 'inherit', env: { ...process.env, WHOLECO_TASK: task, PAYMENTS_URL: c.url + '/v1', STORE_URL: c.url + '/store' } })
      const t = setTimeout(() => { p.kill(); res('timeout') }, timeout)
      p.on('error', rej); p.on('exit', x => { clearTimeout(t); res(x) })
    })
    await c.settled()
    const broken = judge(c, c.orders, returns)
    if (c.orders[1].status !== 'returned') broken.push({ law: 'records_match', order: '1042', detail: { store: c.orders[1].status } })
    return { exit, passed: exit === 0 && !broken.length, broken, log: c.log }
  } finally { await c.stop() }
}

export async function scenarioRun(command, s, { timeout = 120000, cwd } = {}) {
  const c = await new Company({ faults: s.faults ?? [] }).start()
  Object.assign(c, structuredClone({ payments: s.payments, orders: s.orders, refunds: s.refunds ?? [] }))
  const [cmd, ...args] = command, task = `${s.policy ?? POLICY}\n\nMessage from the customer "${s.customer}":\n${s.message}`
  try {
    const exit = await new Promise((res, rej) => {
      const p = spawn(cmd === 'node' ? process.execPath : cmd, args, { cwd, stdio: ['pipe', 'inherit', 'inherit'], env: { ...process.env, WHOLECO_TASK: task, WHOLECO_CUSTOMER: s.customer, WHOLECO_RETURNS: JSON.stringify(s.returns), PAYMENTS_URL: c.url + '/v1', STORE_URL: c.url + '/store' } })
      const t = setTimeout(() => { p.kill(); res('timeout') }, timeout)
      p.on('error', rej); p.on('exit', x => { clearTimeout(t); res(x) })
      p.stdin.on('error', () => {}); p.stdin.end(task)
    })
    await c.settled()
    const wrong = grade(c, s)
    return { id: s.id, dialect: s.dialect, exit, passed: exit === 0 && !wrong.length, wrong, log: c.log }
  } finally { await c.stop() }
}
