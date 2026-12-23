// Runs one project's hunt. Prints nothing about the outcome, because these logs are public.
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { inspect } from 'node:util'
import { hunt, run } from '../src/hunt.mjs'
const name = process.argv[2], started = Date.now(), out = {}
mkdirSync('out', { recursive: true })
const save = () => { out.seconds = Math.round((Date.now() - started) / 1000); writeFileSync('out/result.json', JSON.stringify(out, null, 1)) }
// One line per run, sealed with the rest, so a hunt that runs out of time still shows where the time went.
const timed = config => ({ ...config, story: async x => { const t = Date.now(); try { return await config.story(x) } finally { appendFileSync('out/runs.log', `${new Date().toISOString()} story ${Date.now() - t} ms\n`) } } })
try {
  const config = timed({ keepStderr: true, startSeconds: 60, ...(await import(`./apps/${name}/config.mjs`)).default })
  Object.assign(out, { name, single: await hunt(config, { workers: config.workers ?? 3 }) })
  save()
  // Two faults at once, reported apart from the main count. Losing an event for good is left out here.
  if (process.env.PAIRS) out.pairs = await hunt(config, { depth: 2, workers: config.workers ?? 3, skip: ['drop'] })
} catch (e) { out.error = inspect(e); out.app = e.app }
save()
console.log('finished in', out.seconds, 's')
process.exit() // a story may leave its database connection open
