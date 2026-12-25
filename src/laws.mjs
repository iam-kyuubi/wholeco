// What must be true once events settle. Amounts are integers in the smallest currency unit.
const LIVE = new Set(['paid', 'fulfilled', 'returned'])
export const LAWS = {
  app_stays_up: 'The app keeps running whatever arrives',
  paid_order_is_live: 'Every captured payment has a live order, or is refunded in full',
  charged_once: 'A customer is never charged more than the order total',
  paid_in_full: 'A paid order is paid for in full',
  return_refunded_once: 'A return is never refunded twice',
  return_is_refunded: 'An accepted return gives the money back',
  fulfilled_once: 'An order is never delivered twice',
  live_order_is_paid: 'An order is never marked paid without a payment',
  never_oversold: 'Nothing is sold twice when only one is left',
  refund_is_recorded: 'A refunded order does not stay ready to deliver',
  ended_subscription_has_no_access: 'Access ends when the subscription ends',
  renewal_keeps_access: 'A paid renewal does not take access away',
  renewal_counted_once: 'One renewal payment buys one period, not more',
  lost_dispute_ends_access: 'A lost dispute does not leave the order waiting for delivery or the access open',
}
export function judge(company, orders, returns = [], units) {
  const broken = [], add = (law, order, detail) => broken.push({ law, order, detail })
  const memberships = company.memberships ?? []
  const refs = new Set([...company.payments.map(p => p.order_ref), ...orders.map(o => String(o.ref))])
  if (units !== undefined) {
    const sold = orders.filter(o => LIVE.has(o.status) && o.status !== 'returned' && company.payments.some(p => p.order_ref === String(o.ref) && !company.refunded(p.id)))
    if (sold.length > units) add('never_oversold', String(sold.at(-1).ref), { sold: sold.length, units })
  }
  for (const ref of refs) {
    const order = orders.find(o => String(o.ref) === ref), all = company.payments.filter(p => p.order_ref === ref)
    // A renewal is a second, rightful charge. The laws about one purchase look only at the first one.
    const pays = all.filter(p => !p.renewal), member = memberships.find(m => m.ref === ref), renewals = member?.renewals.length ?? 0
    const captured = pays.reduce((a, p) => a + p.amount, 0), refunded = pays.reduce((a, p) => a + company.refunded(p.id), 0)
    const outside = pays.some(p => company.outside?.has(p.id))
    const live = order && LIVE.has(order.status)
    // The money of an ended subscription bought the time already used, so only the access is judged.
    const over = pays.length > 0 ? pays.every(p => p.ended) : !!member?.trial && member.ended
    // Compared with what the shop said just before the renewal, so an order that was never live is left to the other laws.
    const before = renewals && company.before?.find(o => String(o.ref) === ref)
    const cutOff = !!before && LIVE.has(before.status) && before.status !== 'returned' && !live
    if (cutOff) add('renewal_keeps_access', ref, { order: order?.status ?? 'missing' })
    // Only extending too far is judged: no time passes here, so an app that counts from today cannot be told apart from one that did nothing.
    const days = before?.paid_until && order?.paid_until ? (Number(order.paid_until) - Number(before.paid_until)) / 86400 : NaN
    // Half a month of slack on top of what was bought.
    const bought = renewals ? member.renewals.reduce((a, r) => a + (r.to - r.from || 30 * 86400) / 86400 + 15, 0) : 0
    if (days > bought) add('renewal_counted_once', ref, { days: Math.round(days) })
    if (over && live && order.status !== 'returned') add('ended_subscription_has_no_access', ref, { order: order.status })
    // Disputed money is not held for sure, and a shop may stop serving someone who disputes even if the bank sides with the shop.
    const held = pays.filter(p => !p.dispute).reduce((a, p) => a + p.amount - company.refunded(p.id), 0)
    if (held > 0 && !live && !over && !cutOff) add('paid_order_is_live', ref, { held, order: order?.status ?? 'missing' })
    // Only what can still be taken back: goods already delivered are gone, and a later renewal paid for later time.
    const lost = pays.some(p => p.dispute === 'lost') && pays.every(p => p.dispute === 'lost' || company.refunded(p.id) >= p.amount)
    const open = member ? !renewals && live && order.status !== 'returned' : order?.status === 'paid' && !(order.fulfilled > 0)
    if (lost && !over && open) add('lost_dispute_ends_access', ref, { order: order.status })
    if (order && captured - refunded > order.total) add('charged_once', ref, { captured, total: order.total })
    // One unit of slack for rounding. A refund explains a smaller amount, and an order made twice is already reported as such.
    if (live && captured > 0 && !refunded && !(order.fulfilled > 1) && order.total - captured > 1) add('paid_in_full', ref, { captured, total: order.total })
    if (live && order.total > 0 && !captured && !member?.trial && all.length === pays.length) add('live_order_is_paid', ref, { order: order.status })
    // A shop that delivers every period may deliver once more for each renewal.
    if (order?.fulfilled > 1 + renewals) add('fulfilled_once', ref, { times: order.fulfilled, total: order.total })
    // Cancelling an order that was never paid for owes nothing.
    const due = Math.min(captured, returns.filter(r => r.ref === ref).reduce((a, r) => a + r.amount, 0))
    // Refunding a duplicate capture or a dead order is a repair, so only judge returns on a single live capture.
    // The person who asked may have seen an error while the shop went on to record the refund correctly. That is not a loss.
    const once = (company.refunds ?? []).filter(r => pays.some(p => p.id === r.payment_id)).length === 1
    const known = Math.max(due, order?.refunded ?? 0, order?.status === 'returned' && once ? refunded : 0)
    if (outside && live && order.status !== 'returned' && refunded >= captured && !(order.refunded >= captured)) add('refund_is_recorded', ref, { order: order.status, refunded })
    // One refund that the shop knows nothing about is not a double refund, but the order still looks ready to send.
    if (live && !outside && pays.length === 1 && refunded > known) once && !due ? add('refund_is_recorded', ref, { order: order.status, refunded }) : add('return_refunded_once', ref, { due, refunded })
    if (due > refunded) add('return_is_refunded', ref, { due, refunded })
  }
  return broken
}
