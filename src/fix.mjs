// The repair loop: hand one finding to a coding agent, then judge by running the hunt again.
import { spawn } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { hunt, run } from './hunt.mjs'
import { cause, detail } from './report.mjs'
import { LAWS } from './laws.mjs'

export const brief = (f, config) => `A payment test found a way this app loses money. Fix the app, not the test.

Rule broken: ${LAWS[f.law]}
What happened: ${detail(f)}
How to make it happen: ${cause(f)} (repeated ${f.replayed})
What the gateway and the app said, in order:
${f.log.map(l => '  ' + JSON.stringify(l)).join('\n')}

The app is in ${config.cwd ?? process.cwd()}. Change only the app's own code. Do not edit the wholeco config.
The same story is run again afterwards: the failure must be gone, normal buying must still work, and no new failure may appear.`

const ask = (command, task, cwd, timeout) => new Promise((done, fail) => {
  const [cmd, ...args] = command
  // The task goes in on standard input and in WHOLECO_TASK, so it never passes through a shell.
  const p = spawn(cmd === 'node' ? process.execPath : cmd, args, { cwd, stdio: ['pipe', 'inherit', 'inherit'], env: { ...process.env, WHOLECO_TASK: task } })
  const t = setTimeout(() => p.kill(), timeout)
  p.on('error', fail); p.on('exit', code => { clearTimeout(t); done(code) })
  p.stdin.on('error', () => {}); p.stdin.end(task)
})

// `report` is the result of the hunt that found it. One replay checks the failure is still there.
export async function fix(config, report, target, command, { timeout = 600000, configFile } = {}) {
  if (!(await run(config, target.faults)).broken.some(b => b.law === target.law)) return { verdict: 'not_reproduced' }
  const original = configFile && readFileSync(configFile, 'utf8')
  const exit = await ask(command, brief(target, config), config.cwd, timeout)
  // A changed test proves nothing.
  if (configFile && readFileSync(configFile, 'utf8') !== original) return { verdict: 'config_changed', exit }
  let after
  try { after = await hunt(config) } catch (e) { return { verdict: 'broke_the_app', exit, error: e.message } }
  if (after.baselineBroken || after.nothingBought || after.unsupported) return { verdict: 'broke_the_app', exit, after }
  const old = new Set([...report.findings, ...report.unstable].map(f => f.id))
  const added = after.findings.filter(f => !old.has(f.id)).map(f => f.id)
  // A failure that now happens only some of the time is not fixed.
  if ([...after.findings, ...after.unstable].some(f => f.id === target.id)) return { verdict: 'still_broken', exit, added }
  return { verdict: added.length ? 'fixed_but_added_failures' : 'fixed', exit, added, remaining: after.findings.map(f => f.id) }
}
