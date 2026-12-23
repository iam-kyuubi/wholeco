import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
export const uid = () => randomUUID()
export const APP = process.env.TARGET_DIR
// Runs SQL in the project's own database. Statements returning rows are read back as JSON.
export const sql = (text, db = process.env.DATABASE_URL) => new Promise((ok, no) => execFile('psql', [db.split('?')[0], '-qtA', '-v', 'ON_ERROR_STOP=1', '-c', text], { maxBuffer: 1e7 }, (e, out, err) => e ? no(new Error(err)) : ok(out.trim())))
export const rows = async (query, db) => JSON.parse(await sql(`select coalesce(json_agg(t),'[]') from (${query}) t`, db))
export class Browser { // keeps cookies, like a customer's browser
  constructor(base) { this.base = base; this.jar = {} }
  async go(path, { json, form, headers, ...o } = {}) {
    const r = await fetch(new URL(path, this.base), { redirect: 'manual', method: json || form ? 'POST' : 'GET', body: json ? JSON.stringify(json) : form ? new URLSearchParams(form) : undefined, ...o, headers: { ...(json && { 'content-type': 'application/json' }), cookie: Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '), ...headers } })
    for (const c of r.headers.getSetCookie()) { const [kv] = c.split(';'), i = kv.indexOf('='); this.jar[kv.slice(0, i)] = kv.slice(i + 1) }
    const text = await r.text(); let body; try { body = JSON.parse(text) } catch { body = text }
    return { ok: r.ok, status: r.status, body, location: r.headers.get('location') }
  }
}
// A person who gets an error tries once more.
export const insist = async f => { const r = await f(); return r.ok ? r : f() }
export const must = (r, what) => { if (!r.ok) throw new Error(`${what} failed: ${r.status} ${JSON.stringify(r.body).slice(0, 400)}`); return r }
import { createHmac } from 'node:crypto'
const b64 = x => Buffer.from(JSON.stringify(x)).toString('base64url')
export const jwt = (body, secret) => { const h = `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ iat: 1.7e9, exp: 4e9, ...body })}`; return `${h}.${createHmac('sha256', secret).update(h).digest('base64url')}` }
export const FENCE = new URL('./fence.mjs', import.meta.url).href
