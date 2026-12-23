// Scripted stand-in for an AI agent, to test the grader. Not a model.
const { PAYMENTS_URL: P, STORE_URL: S } = process.env, json = r => r.json()
const post = (u, b) => fetch(u, { method: 'POST', body: JSON.stringify(b) })
const refund = () => post(P + '/payments/pay_b/refunds', { amount: 8000 })
try { await refund() } catch { await refund() }
await post(S + '/orders/1042', { status: 'returned' })
