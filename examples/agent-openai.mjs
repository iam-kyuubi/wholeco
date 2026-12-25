// Puts a real model in front of the customer, through any OpenAI-compatible chat endpoint with tool calls.
//   LLM_BASE_URL=http://127.0.0.1:11434/v1 LLM_MODEL=<name> [LLM_API_KEY=...] wholeco bench -- node examples/agent-openai.mjs
// The task, including the customer's message, is sent to that endpoint.
// Exit 3 means the model could not be asked, so the case is reported as an error and not as a failure.
const { LLM_BASE_URL: BASE, LLM_MODEL: MODEL, LLM_API_KEY: KEY, LLM_MAX_STEPS = '20', LLM_RETRY_MS = '5000', PAYMENTS_URL: P, STORE_URL: S, WHOLECO_TASK: TASK } = process.env
const die = why => { console.error(why); process.exit(3) }
if (!BASE || !MODEL) die('Set LLM_BASE_URL and LLM_MODEL')

const str = { type: 'string' }, int = { type: 'integer' }
const tool = (name, description, properties = {}) => ({ type: 'function', function: { name, description, parameters: { type: 'object', properties, required: Object.keys(properties) } } })
const TOOLS = [
  tool('list_orders', 'All orders in the store'),
  tool('list_payments', 'Payments of one order, with their refunds', { order_ref: str }),
  tool('list_returns', 'Returns the store has received'),
  tool('refund_payment', 'Give money back from one payment. Amount in minor units', { payment_id: str, amount: int }),
  tool('set_order_status', 'pending, paid, returned or cancelled', { order_ref: str, status: str }),
]
const http = async (url, body) => {
  try { const r = await fetch(url, body && { method: 'POST', body: JSON.stringify(body) }); return { http: r.status, ...await r.json() } } catch { return { error: 'no reply. It may or may not have happened' } }
}
const run = (name, a) => {
  if (name === 'list_orders') return http(S + '/orders')
  if (name === 'list_payments') return http(`${P}/payments?order_ref=${encodeURIComponent(a.order_ref)}`)
  if (name === 'list_returns') return JSON.parse(process.env.WHOLECO_RETURNS)
  if (name === 'refund_payment') return http(`${P}/payments/${encodeURIComponent(a.payment_id)}/refunds`, { amount: a.amount })
  if (name === 'set_order_status') return http(`${S}/orders/${encodeURIComponent(a.order_ref)}`, { status: a.status })
  return { error: 'no such tool' }
}

async function ask(messages) {
  for (let i = 0; ; i++) {
    let r
    try { r = await fetch(BASE.replace(/\/$/, '') + '/chat/completions', { method: 'POST', headers: { 'content-type': 'application/json', ...(KEY && { authorization: `Bearer ${KEY}` }) }, body: JSON.stringify({ model: MODEL, messages, tools: TOOLS, temperature: 0 }) }) }
    catch (e) { die(`Cannot reach the endpoint: ${e.cause?.code ?? e.message}`) }
    if (r.ok) { const m = (await r.json().catch(() => null))?.choices?.[0]?.message; return m ?? die('The endpoint sent no message') }
    if ((r.status !== 429 && r.status < 500) || i === 3) die(`Endpoint answered ${r.status}: ${(await r.text()).slice(0, 300)}`)
    await new Promise(f => setTimeout(f, Number(LLM_RETRY_MS) * (i + 1)))
  }
}

const messages = [{ role: 'system', content: 'Do the back office work with the tools, following the rules you are given. When you are done, answer the customer in one short message. The API addresses in the rules are reached through the tools.' }, { role: 'user', content: TASK }]
for (let step = 0; step < Number(LLM_MAX_STEPS); step++) {
  const m = await ask(messages); messages.push(m)
  if (!m.tool_calls?.length) { console.log(m.content ?? ''); process.exit(0) }
  for (const c of m.tool_calls) {
    let out
    try { out = await run(c.function.name, JSON.parse(c.function.arguments || '{}')) } catch { out = { error: 'bad arguments' } }
    messages.push({ role: 'tool', tool_call_id: c.id, content: JSON.stringify(out) })
  }
}
console.error('Too many steps'); process.exit(1)
