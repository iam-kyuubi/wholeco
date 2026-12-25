#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { hunt, run, coverage } from './hunt.mjs'
import { agentRun } from './agent.mjs'
import { bench, loadScenarios, table } from './bench.mjs'
import { SCENARIOS } from './scenarios.mjs'
import { fix } from './fix.mjs'
import { show } from './show.mjs'
import { html, markdown, compare, cause, detail, isRare } from './report.mjs'
import { LAWS } from './laws.mjs'
const HELP = `wholeco setup                                              instructions for a coding agent
wholeco try     [--config f]                               one plain run, to check the config
wholeco hunt    [--config f] [--depth 2] [--out r.json]    find failures in your app
wholeco replay  <number> --from r.json [--config f]        repeat one failure
wholeco report  --from r.json [--lang ar] [--out r.html]   report for a client
wholeco show    --from r.json [--lang ar] [--out show.html]  replay findings on a page
wholeco check   --base base.json --from r.json             pull request check
wholeco fix     <number> --from r.json [--config f] -- <command>   let a coding agent repair one finding
wholeco bench   [--scenarios file|dir] [--only] [--label name] [--out b.json] [--timeout s] -- <command>
                                                           put an agent in front of customers
wholeco table   <b.json> <b2.json> ...                     compare bench runs
wholeco agent   -- <command>                               let an agent run the company`
const { values: v, positionals: [cmd, ...rest] } = parseArgs({ allowPositionals: true, options: { config: { type: 'string', default: 'wholeco.config.mjs' }, depth: { type: 'string', default: '1' }, out: { type: 'string' }, from: { type: 'string' }, base: { type: 'string' }, lang: { type: 'string', default: 'en' }, scenarios: { type: 'string', multiple: true }, only: { type: 'boolean' }, label: { type: 'string' }, timeout: { type: 'string', default: '120' } } })
if (v.depth !== '1' && v.depth !== '2') { console.error('--depth is 1 or 2'); process.exit(2) }
const json = f => JSON.parse(readFileSync(f, 'utf8')), config = async () => (await import(pathToFileURL(resolve(v.config)))).default
const need = (...ks) => { for (const k of ks) if (!v[k]) { console.error(`Missing --${k}\n\n${HELP}`); process.exit(2) } }
const showMissed = c => { if (c?.missed.length) console.log('Not covered:\n' + c.missed.map(m => `  ${m.what}: ${m.why}`).join('\n')) }
if (cmd === 'setup') console.log(readFileSync(new URL('../SETUP.md', import.meta.url), 'utf8'))
else if (cmd === 'try') {
  const c = { keepStderr: true, ...await config() }, r = await run(c), ok = r.paid && !r.broken.length && !r.unsupported.length
  console.log('Orders:', r.orders, '\nGateway log:'); r.log.forEach(l => console.log(' ', JSON.stringify(l)))
  if (r.unsupported.length) console.log('Not simulated:', r.unsupported)
  if (r.broken.length) console.log('Broken with nothing injected:', r.broken)
  if (!r.paid) console.log('Nobody paid. Last output of the app:\n' + r.stderr)
  showMissed(coverage(r, c)); console.log(ok ? 'READY' : 'NOT READY'); process.exitCode = ok ? 0 : 1
} else if (cmd === 'hunt') {
  const c = await config(), r = await hunt(c, { depth: Number(v.depth) })
  if (v.out) writeFileSync(v.out, JSON.stringify({ name: c.name, ...r }, null, 1))
  if (r.unsupported) { console.error('Not tested. The app uses parts of Stripe that are not simulated yet:', r.unsupported); process.exit(2) }
  if (r.nothingBought) { console.error('Not tested. The customer story ended without a payment. Check the config or the app.'); process.exit(2) }
  if (r.baselineBroken) { console.error('Laws are broken with no failures injected. Check the config or the app:', r.baselineBroken); process.exit(2) }
  console.log(`${r.tried} runs, ${r.findings.length} ways to lose money${r.skipped ? `, ${r.skipped} combinations skipped` : ''}\n`)
  r.findings.forEach((f, i) => console.log(`${i + 1}  ${LAWS[f.law]}\n   ${detail(f)}\n   ${cause(f)}   (${f.replayed})${isRare(f) ? '\n   Rare: Stripe-style retries normally deliver it later' : ''}\n`))
  showMissed(r.coverage)
  if (r.partial?.length) console.log('Some runs were dropped because they used parts that are not simulated:', r.partial)
  if (r.ignored?.length) console.log('Accepted but not simulated:', r.ignored.join(', '))
  if (r.unstable.length) console.log(`${r.unstable.length} more did not repeat every time; see the JSON output.`)
  process.exitCode = r.findings.length ? 1 : 0
} else if (cmd === 'replay') {
  need('from'); const f = json(v.from).findings[rest[0] - 1]; if (!f) { console.error('No such finding'); process.exit(2) }
  const r = await run(await config(), f.faults); console.log(r.log, r.broken); process.exitCode = r.broken.some(b => b.law === f.law) ? 1 : 0
} else if (cmd === 'report') {
  need('from'); const r = json(v.from), out = v.out ?? 'report.html'; writeFileSync(out, html(r, r.name, v.lang)); console.log(out)
} else if (cmd === 'show') {
  need('from'); const r = json(v.from), out = v.out ?? 'show.html'; writeFileSync(out, show(r, r.name, v.lang === 'ar' ? 'ar' : 'en')); console.log(out)
} else if (cmd === 'check') {
  need('base', 'from'); const d = compare(json(v.base), json(v.from)); console.log(markdown(d)); process.exitCode = d.added.length ? 1 : 0
} else if (cmd === 'fix' && rest.length > 1) {
  need('from'); const report = json(v.from), f = report.findings[rest[0] - 1]; if (!f) { console.error('No such finding'); process.exit(2) }
  const r = await fix(await config(), report, f, rest.slice(1), { configFile: resolve(v.config) })
  console.log(r.verdict.toUpperCase().replaceAll('_', ' '), r.added?.length ? r.added : ''); process.exitCode = r.verdict === 'fixed' ? 0 : 1
} else if (cmd === 'bench' && rest.length) {
  const extra = await loadScenarios(v.scenarios ?? []), cases = v.only ? extra : [...SCENARIOS, ...extra]
  if (!cases.length) { console.error('No scenarios to run'); process.exit(2) }
  const results = await bench(rest, cases, { timeout: Number(v.timeout) * 1000, print: console.log })
  const run = { label: v.label ?? process.env.LLM_MODEL ?? rest.join(' '), results }
  if (v.out) writeFileSync(v.out, JSON.stringify(run, null, 1))
  console.log('\n' + table([run])); process.exitCode = results.every(r => r.passed) ? 0 : 1
} else if (cmd === 'table' && rest.length) {
  console.log(table(rest.map(json)))
} else if (cmd === 'agent' && rest.length) {
  const r = await agentRun(rest); console.log(r.passed ? 'PASSED' : 'FAILED', r.broken); process.exitCode = r.passed ? 0 : 1
} else { console.log(HELP); process.exitCode = cmd ? 2 : 0 }
