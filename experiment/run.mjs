// Runs one project's hunt. Prints nothing about the outcome, because these logs are public.
import { mkdirSync, writeFileSync } from 'node:fs'
import { hunt, run } from '../src/hunt.mjs'
const name = process.argv[2], started = Date.now(), out = {}
mkdirSync('out', { recursive: true })
try {
  const config = { keepStderr: true, startSeconds: 60, ...(await import(`./apps/${name}/config.mjs`)).default }
  Object.assign(out, { name, single: await hunt(config, { workers: config.workers ?? 3 }) })
  // Two faults at once, reported apart from the main count. Losing an event for good is left out here.
  if (process.env.PAIRS) out.pairs = await hunt(config, { depth: 2, workers: config.workers ?? 3, skip: ['drop'] })
} catch (e) { out.error = String(e.stack ?? e); out.app = e.app }
out.seconds = Math.round((Date.now() - started) / 1000)
writeFileSync('out/result.json', JSON.stringify(out, null, 1))
console.log('finished in', out.seconds, 's')
