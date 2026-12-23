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
// Reads and writes a project's MongoDB with the driver the project already installed.
import { createRequire } from 'node:module'
const links = {}
export const mongo = (dir = '.', url = process.env.MONGO_TEST_URL ?? 'mongodb://127.0.0.1:27017/app') => links[url] ??= (async () => {
  const need = createRequire(`${APP}/${dir}/package.json`); let driver; try { driver = need('mongodb') } catch { driver = need('mongoose').mongo }
  const db = (await driver.MongoClient.connect(url)).db(); return { db, id: x => new driver.ObjectId(x) }
})()
// A mailbox that accepts everything and keeps nothing, so no mail leaves the machine.
import net from 'node:net'
export const mailbox = (port = 2525) => net.createServer(c => { let data = false; c.on('error', () => {}); c.write('220 local\r\n'); c.on('data', d => { const t = String(d); if (data) { if (t.endsWith('\r\n.\r\n')) { data = false; c.write('250 ok\r\n') } return } for (const l of t.split('\r\n').filter(Boolean)) { const w = l.slice(0, 4).toUpperCase(); if (w === 'EHLO') c.write('250-local\r\n250 AUTH PLAIN LOGIN\r\n'); else if (w === 'AUTH') c.write('235 ok\r\n'); else if (w === 'DATA') { data = true; c.write('354 go\r\n') } else if (w === 'QUIT') { c.write('221 bye\r\n'); c.end() } else c.write('250 ok\r\n') } }) }).listen(port, '127.0.0.1').unref()
// Signs in to an app that uses NextAuth with an email and a password.
export const nextAuth = async (b, fields, provider = 'credentials') => { const { csrfToken } = (await b.go('/api/auth/csrf')).body; const r = await b.go(`/api/auth/callback/${provider}`, { form: { ...fields, csrfToken, json: 'true' } }); if (!Object.keys(b.jar).some(k => k.includes('session-token'))) throw new Error(`sign-in failed: ${r.status} ${JSON.stringify(r.body).slice(0, 300)}`) }
export const NEXT = ['node', 'node_modules/next/dist/bin/next', 'start']
// Signs in to an app that uses Auth.js 5 with its own signed cookie, without passing through a mail or social login.
import { pathToFileURL } from 'node:url'
export const authJs = async (b, claims, secret, dir = '.', name = 'authjs.session-token') => { const { encode } = await import(pathToFileURL(`${APP}/${dir}/node_modules/@auth/core/jwt.js`).href); b.jar[name] = await encode({ token: claims, secret, salt: name, maxAge: 86400 }) }
