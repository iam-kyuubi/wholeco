// What must be true once events settle. Amounts are integers in the smallest currency unit.
const LIVE = new Set(['paid', 'fulfilled', 'returned'])
export const LAWS = {
  paid_order_is_live: 'Every captured payment has a live order, or is refunded in full',
  charged_once: 'A customer is never charged more than the order total',
  return_refunded_once: 'A return is never refunded twice',
  return_is_refunded: 'An accepted return gives the money back',
  fulfilled_once: 'An order is never delivered twice',
  live_order_is_paid: 'An order is never marked paid without a payment',
}
export function judge(company, orders, returns = []) {
  const broken = [], add = (law, order, detail) => broken.push({ law, order, detail })
  const refs = new Set([...company.payments.map(p => p.order_ref), ...orders.map(o => String(o.ref))])
  for (const ref of refs) {
    const order = orders.find(o => String(o.ref) === ref), pays = company.payments.filter(p => p.order_ref === ref)
    const captured = pays.reduce((a, p) => a + p.amount, 0), refunded = pays.reduce((a, p) => a + company.refunded(p.id), 0)
    const live = order && LIVE.has(order.status)
    if (captured > refunded && !live) add('paid_order_is_live', ref, { held: captured - refunded, order: order?.status ?? 'missing' })
    if (order && captured - refunded > order.total) add('charged_once', ref, { captured, total: order.total })
    if (live && order.total > 0 && !captured) add('live_order_is_paid', ref, { order: order.status })
    if (order?.fulfilled > 1) add('fulfilled_once', ref, { times: order.fulfilled })
    const due = returns.filter(r => r.ref === ref).reduce((a, r) => a + r.amount, 0)
    // Refunding a duplicate capture or a dead order is a repair, so only judge returns on a single live capture.
    if (live && pays.length === 1 && refunded > due) add('return_refunded_once', ref, { due, refunded })
    if (due > refunded) add('return_is_refunded', ref, { due, refunded })
  }
  return broken
}
