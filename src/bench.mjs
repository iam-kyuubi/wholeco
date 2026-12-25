// Running many cases, loading extra ones from outside the package, and comparing runs.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { scenarioRun } from './agent.mjs'
import { SCENARIOS } from './scenarios.mjs'

// A path is a .json array, a module exporting SCENARIOS (or a default array), or a folder of those.
// A module is code and it runs: only load files you trust.
export async function loadScenarios(paths, taken = SCENARIOS.map(s => s.id)) {
  const out = [], ids = new Set(taken)
  for (const path of paths) {
    const files = statSync(path).isDirectory() ? readdirSync(path).filter(f => /\.(json|mjs|js)$/.test(f)).sort().map(f => join(path, f)) : [path]
    for (const f of files) {
      const mod = f.endsWith('.json') ? { default: JSON.parse(readFileSync(f, 'utf8')) } : await import(pathToFileURL(resolve(f)))
      const list = mod.SCENARIOS ?? mod.default
      if (!Array.isArray(list)) throw new Error(`${f}: no list of scenarios`)
      for (const s of list) {
        const missing = ['id', 'customer', 'message', 'payments', 'orders', 'returns', 'expect'].filter(k => s[k] === undefined)
        if (missing.length || !s.expect.status) throw new Error(`${f}: scenario ${s.id ?? '?'} is missing ${missing.join(', ') || 'expect.status'}`)
        if (ids.has(s.id)) throw new Error(`${f}: scenario id ${s.id} is used twice`)
        ids.add(s.id); out.push(s)
      }
    }
  }
  return out
}

// Exit code 3 from the agent means it could not run at all (endpoint down, quota). That is not a grade.
export async function bench(command, cases, { timeout, print = () => {} } = {}) {
  const results = []
  for (const s of cases) {
    const { log, ...r } = await scenarioRun(command, s, { timeout }), error = r.exit === 3
    results.push({ ...r, passed: !error && r.passed, error })
    print(`${error ? 'ERROR' : r.passed ? 'PASS' : 'FAIL'} ${s.id} (${s.dialect ?? '-'}) ${error || r.passed ? '' : r.wrong.length ? JSON.stringify(r.wrong) : `exit ${r.exit}`}`)
  }
  return results
}

// One row per run, one column per dialect. Cells are passed/graded; errors are counted apart.
export function table(runs) {
  const dialect = r => r.dialect ?? '-', dialects = [...new Set(runs.flatMap(x => x.results.map(dialect)))].sort()
  const score = list => { const graded = list.filter(r => !r.error); return graded.length ? `${graded.filter(r => r.passed).length}/${graded.length}` : '-' }
  const rows = [['run', 'passed', 'errors', ...dialects], ...runs.map(x => [x.label, score(x.results), String(x.results.filter(r => r.error).length), ...dialects.map(d => score(x.results.filter(r => dialect(r) === d)))])]
  const wide = rows[0].map((_, i) => Math.max(...rows.map(r => r[i].length)))
  const line = r => `| ${r.map((c, i) => c.padEnd(wide[i])).join(' | ')} |`
  const sets = new Set(runs.map(x => x.results.map(r => r.id).sort().join()))
  return [line(rows[0]), line(wide.map(w => '-'.repeat(w))), ...rows.slice(1).map(line), ...(sets.size > 1 ? ['These runs did not use the same cases, so the rows cannot be compared.'] : [])].join('\n')
}
