import { spawn, execFile } from 'node:child_process'
import net from 'node:net'
import { delimiter } from 'node:path'
import { fileURLToPath } from 'node:url'
import { availableParallelism } from 'node:os'
import { Company, SECRET, sleep } from './company.mjs'
import { StripeCompany, API_KEY, WEBHOOK_SECRET } from './stripe.mjs'
import { judge } from './laws.mjs'

const freePort = () => new Promise(r => { const s = net.createServer().listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => r(port)) }) })
// npm and other wrappers leave the real server behind on Windows, so end the whole tree there.
const kill = (c, wrapped, group) => new Promise(r => {
  if (c.exitCode !== null || c.pid === undefined) return r()
  c.once('exit', () => r())
  if (wrapped && process.platform === 'win32') execFile('taskkill', ['/pid', String(c.pid), '/T', '/F'], () => {})
  else if (group && process.platform !== 'win32') process.kill(-c.pid, 'SIGKILL')
  else c.kill('SIGKILL')
})

const PHP = fileURLToPath(new URL('./php', import.meta.url))
// Test values replace whatever keys the developer's own shell holds.
const stripeEnv = url => ({
  WHOLECO_STRIPE_URL: url, STRIPE_API_BASE: url, STRIPE_SECRET_KEY: API_KEY, STRIPE_API_KEY: API_KEY, STRIPE_WEBHOOK_SECRET: WEBHOOK_SECRET,
  // The same redirect for a Python app.
  PYTHONPATH: [fileURLToPath(new URL('./python', import.meta.url)), process.env.PYTHONPATH].filter(Boolean).join(delimiter),
  // For PHP: an extra ini folder that runs a small file before the app. The empty first entry keeps PHP's own folder.
  PHP_INI_SCAN_DIR: [process.env.PHP_INI_SCAN_DIR ?? '', PHP].join(delimiter), WHOLECO_PHP_PREPEND: `${PHP}/redirect.php`,
  NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --import=${new URL('./redirect.mjs', import.meta.url).href}`.trim(),
})

// `helpers: true` is for apps that start their own background processes, which must end with them.
const ACT = /^customer (?!return#)(\w+)#/
// One run: fresh company, fresh app, the same customer story, one set of faults.
export async function run(config, faults = []) {
  // A gateway kept outside this repository is passed as { create(faults, config), env(url) }.
  const stripe = config.gateway === 'stripe', own = typeof config.gateway === 'object' && config.gateway
  const company = await (own ? own.create(faults, config) : stripe ? new StripeCompany({ faults, events: config.events, prices: config.prices, coupons: config.coupons }) : new Company({ faults })).start(), port = await freePort(), app = `http://127.0.0.1:${port}`
  company.webhookUrl = app + (config.webhookPath ?? '/webhooks')
  config.meet?.(company)
  // "$PORT" in the command is for servers that take the port as an argument.
  const [cmd, ...args] = config.command.map(a => a.replaceAll('$PORT', port))
  let err = '', extra
  try { extra = config.env?.({ app }) } catch (e) { await company.stop(); throw e }
  const child = spawn(cmd === 'node' ? process.execPath : cmd, args, { cwd: config.cwd, detached: !!config.helpers && process.platform !== 'win32', stdio: ['ignore', config.keepStderr ? 'pipe' : 'ignore', 'pipe'], env: { ...process.env, PORT: String(port), APP_URL: app, ...(own ? own.env(company.url) : stripe ? stripeEnv(company.url) : { PAYMENTS_URL: company.url, WEBHOOK_SECRET: SECRET }), ...extra } })
  child.stdout?.on('data', d => err = (err + d).slice(-6000)); child.stderr.on('data', d => err = (err + d).slice(-6000)); child.on('error', e => err = String(e))
  try {
    for (let i = 0; ; i++) {
      try { await fetch(app + (config.health ?? '/')); break } catch { if (i > (config.startSeconds ?? 20) * 40 || child.exitCode !== null) throw new Error('app did not start: ' + err); await sleep(25) }
    }
    const returns = []; let units
    company.snapshot = async () => structuredClone(await config.orders({ app }))
    // `does('two_tabs')` marks something a customer may do. It is false in the plain run, and the hunt then tries it.
    await config.story({ app, does: act => company.point(`customer ${act}`) === act, pay: (x, o) => company.pay(x, o), accepted: (ref, amount) => returns.push({ ref: String(ref), amount }), stock: n => units = n, settled: () => company.settled() })
    await company.settled(); await company.afterStory(); await company.settled()
    if (config.settle) { await config.settle({ app }); await company.settled() }
    const orders = await config.orders({ app })
    company.resolve(orders)
    return { orders, paid: company.payments.length, refunds: company.refunds.length, trials: company.memberships?.filter(m => m.trial).length ?? 0, faults, broken: [...judge(company, orders, returns, units), ...(company.audit?.(orders) ?? [])], options: company.points.flatMap(point => (ACT.exec(point)?.slice(1) ?? company.kinds(point)).map(kind => ({ point, kind }))), log: company.log, stderr: config.keepStderr ? err : undefined, unsupported: [...company.unsupported ?? []], ignored: [...company.ignored ?? []] }
  } catch (e) {
    // A fault that takes the whole app down is a result, not a reason to stop the hunt.
    for (let i = 0; i < 20 && child.exitCode === null && child.signalCode === null; i++) await sleep(25)
    if (faults.length && (child.exitCode !== null || child.signalCode !== null))
      return { faults, broken: [{ law: 'app_stays_up', order: '-', detail: {} }], options: [], unsupported: company.unsupported ? [...company.unsupported] : [], log: company.log, stderr: err }
    if (config.keepStderr) e.app = err; throw e
  } finally { await kill(child, cmd !== 'node', config.helpers); await company.stop() }
}

const pool = async (items, size, fn) => { const out = []; let i = 0; await Promise.all(Array.from({ length: size }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k]) } })); return out }
// What this story reached and what it did not, so a clean result never hides an untested part.
const PEOPLE = ['two_tabs', 'edits_cart', 'cancels_first', 'last_item']
export function coverage(base, config) {
  const seen = new Set(base.options.map(o => o.kind)), tried = [], missed = []
  const add = (ok, what, why) => ok ? tried.push(what) : missed.push({ what, why: config.notTried?.[what] ?? why })
  add(base.options.some(o => o.point.startsWith('request ')), 'broken_requests', 'the app made no write to the gateway')
  add(base.options.some(o => /^(web)?hook /.test(o.point)), 'broken_events', 'the app was sent no event')
  const full = config.gateway === 'stripe' || typeof config.gateway === 'object'
  if (full) add(seen.has('forged'), 'forged_events', 'no payment was attempted')
  add(base.refunds > 0, 'refunds', 'the story asks for no refund')
  for (const act of PEOPLE) add(seen.has(act), act, 'the story does not offer it')
  if (full && config.gateway !== 'stripe') add(seen.has('dashboard_refund'), 'dashboard_refund', 'there was no payment left to refund')
  if (config.gateway === 'stripe') { add(seen.has('dispute_lost'), 'disputes', 'there was no payment left to dispute'); add(seen.has('delayed_ok'), 'delayed_payment', 'the app takes instant payment methods only'); add(seen.has('dashboard_refund'), 'dashboard_refund', 'there was no payment left to refund'); if (seen.has('renewal_fails')) tried.push('subscription_end', 'renewal'); if (base.trials) tried.push('trial') }
  return { tried, missed }
}
const lawsOf = r => new Set(r.broken.map(b => b.law))
// The order number is dropped: the same mistake on two orders is one finding.
const faultId = f => `${f.point.replace(/#\d+$/, '')} ${f.kind}`
export const idOf = (law, faults) => `${law}: ${faults.map(faultId).sort().join(' + ')}`

export async function hunt(config, { depth = 1, replays = 5, workers = Math.max(2, Math.min(8, availableParallelism() >> 1)), budget = 400, skip = [] } = {}) {
  const base = await run(config)
  if (base.unsupported.length) return { unsupported: base.unsupported, log: base.log, stderr: base.stderr, tried: 1, findings: [], unstable: [] }
  if (base.broken.length) return { baselineBroken: base.broken, log: base.log, stderr: base.stderr, tried: 1, findings: [], unstable: [] }
  // Nobody managed to buy anything, so an empty list of findings would be a false all-clear.
  if (!base.paid && !base.trials) return { nothingBought: true, log: base.log, stderr: base.stderr, tried: 1, findings: [], unstable: [] }
  const singles = base.options.filter(o => !skip.includes(o.kind)).map(o => [o])
  let sets = singles
  if (depth > 1) sets = [...singles, ...singles.flatMap((a, i) => singles.slice(i + 1).filter(b => b[0].point !== a[0].point).map(b => [...a, ...b]))]
  const skipped = Math.max(0, sets.length - budget); sets = sets.slice(0, budget)
  const results = await pool(sets, workers, f => run(config, f))
  const found = new Map(), partial = new Set()
  for (const r of results) {
   // A run that needed something we do not simulate proves nothing either way.
   if (r.unsupported.length) { r.unsupported.forEach(u => partial.add(u)); continue }
   for (const law of lawsOf(r)) {
    // Shrink: a pair counts only if neither half breaks the same law alone.
    if (r.faults.length > 1 && r.faults.some(f => found.has(idOf(law, [f])))) continue
    if (found.has(idOf(law, r.faults))) continue
    found.set(idOf(law, r.faults), { id: idOf(law, r.faults), law, faults: r.faults, example: r.broken.find(b => b.law === law), log: r.log })
   }
  }
  const all = [...found.values()]
  for (const f of all) f.replayed = (await pool(Array(replays).fill(f.faults), workers, x => run(config, x))).filter(r => lawsOf(r).has(f.law)).length + '/' + replays
  const stable = f => f.replayed === `${replays}/${replays}`
  // Several ways of sending one event twice that break the same thing are the same mistake.
  const RANK = { race: 0, duplicate: 1, overlap: 2, overlap_later: 3, burst: 4 }, where = f => f.faults[0].point.replace(/#\d+$/, '')
  const kept = all.filter(f => !(f.faults.length === 1 && f.faults[0].kind in RANK && all.some(g => g.law === f.law && stable(g) && g.faults.length === 1 && where(g) === where(f) && RANK[g.faults[0].kind] < RANK[f.faults[0].kind])))
  return { tried: sets.length + 1, skipped, partial: [...partial], coverage: coverage(base, config), ignored: base.ignored, baseline: { log: base.log, stderr: base.stderr, orders: base.orders }, findings: kept.filter(stable), unstable: kept.filter(f => !stable(f)) }
}
