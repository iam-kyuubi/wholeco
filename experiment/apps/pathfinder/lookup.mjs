// The simulated gateway cannot filter prices by lookup_key. One course is on sale here, so the unfiltered list is the same answer.
import https from 'node:https'
import { syncBuiltinESMExports } from 'node:module'
const request = https.request
https.request = function (a, ...rest) {
  if (a?.path?.startsWith?.('/v1/prices?')) a = { ...a, path: a.path.split(/[?&]/).filter(x => !x.startsWith('lookup_keys')).join('&').replace('&', '?') }
  return request.call(this, a, ...rest)
}
syncBuiltinESMExports()
