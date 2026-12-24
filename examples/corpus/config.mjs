import { fileURLToPath } from 'node:url'
const post = (u, b = {}) => fetch(u, { method: 'POST', body: JSON.stringify(b) })
const insist = async f => { const r = await f(); return r.ok ? r : f() }
export default {
  name: 'Corpus shop', gateway: 'stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'charge.refunded'],
  cwd: fileURLToPath(new URL('.', import.meta.url)), command: ['node', 'shop.mjs'],
  async story({ app, pay, does, accepted, settled }) {
    for (const [ref, total] of [['1', 23000], ['2', 41200]]) {
      const open = async (amount = total) => { const r = await insist(() => post(app + '/checkout', { ref, total: amount })); return r.ok ? (await r.json()).url : null }
      const url = await open(); if (!url) continue
      const second = ref === '1' && does('two_tabs') && await open()
      // The customer adds to the cart, then pays on the page that was already open.
      if (ref === '1' && does('edits_cart')) await open(total * 2)
      await pay(url); if (second && second !== url) await pay(second)
    }
    await settled()
    const r = await insist(() => post(app + '/return', { ref: '2', amount: 8000 }))
    if (r.ok) accepted('2', 8000)
  },
  settle: ({ app }) => post(app + '/reconcile'),
  orders: async ({ app }) => (await fetch(app + '/orders')).json(),
}
// What each planted mistake must be reported as.
export const CORPUS = {
  no_signature_check: 'live_order_is_paid', trusts_return: 'live_order_is_paid',
  check_then_act: 'fulfilled_once', ships_every_time: 'fulfilled_once',
  return_page_only: 'paid_order_is_live', new_page_every_time: 'charged_once',
  refund_without_key: 'return_refunded_once', ignores_refunds: 'refund_is_recorded',
  total_changes_after_page: 'paid_in_full',
  crashes_on_bad_signature: 'app_stays_up',
}
