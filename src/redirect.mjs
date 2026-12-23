// Loaded into the app under test. Sends every *.stripe.com call to the simulated company, so no app code changes
// and no call can reach the real Stripe.
import http from 'node:http'
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
const target = new URL(process.env.WHOLECO_STRIPE_URL), hit = h => /(^|\.)stripe\.com$/i.test(String(h ?? '').split(':')[0])
const wrap = original => function (a, b, c) {
  const url = typeof a === 'string' ? new URL(a) : a instanceof URL ? a : null
  const opts = url ? (typeof b === 'object' && b ? b : {}) : a, cb = [b, c].find(x => typeof x === 'function')
  if (!hit(url?.hostname ?? opts.hostname ?? opts.host)) return original.apply(this, arguments)
  const path = url ? url.pathname + url.search : opts.path
  const req = http.request({ method: opts.method, headers: opts.headers, timeout: opts.timeout, signal: opts.signal, path, host: target.hostname, port: target.port }, cb)
  // Older Stripe libraries send nothing until the secure handshake is done, so announce it on this plain connection.
  return req.once('socket', socket => socket.once('connect', () => socket.emit('secureConnect')))
}
https.request = wrap(https.request)
https.get = function (...args) { const r = https.request(...args); r.end(); return r }
syncBuiltinESMExports()
const realFetch = globalThis.fetch
globalThis.fetch = (input, init) => {
  const u = new URL(input instanceof Request ? input.url : input, 'http://localhost')
  if (!hit(u.hostname)) return realFetch(input, init)
  const to = new URL(u.pathname + u.search, target)
  return realFetch(input instanceof Request ? new Request(to, input) : to, init)
}
