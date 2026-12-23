// Loaded into a project under test: honours our PORT when the project hard-codes one, and answers its email provider locally.
import net from 'node:net'
const listen = net.Server.prototype.listen, from = Number(process.env.HARD_PORT)
if (from) net.Server.prototype.listen = function (a, ...rest) { if (a === from) a = Number(process.env.PORT); else if (a?.port === from) a = { ...a, port: Number(process.env.PORT) }; return listen.call(this, a, ...rest) }
const real = globalThis.fetch
globalThis.fetch = (input, init) => new URL(input instanceof Request ? input.url : input, 'http://x').hostname === 'api.resend.com' ? Promise.resolve(Response.json({ id: 'local' })) : real(input, init)
