import { LAWS } from './laws.mjs'
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
const money = n => (n / 100).toFixed(2)

const T = {
  en: {
    dir: 'ltr', title: 'Payment integration check', none: 'No way to lose money was found', some: n => `${n} way${n > 1 ? 's' : ''} to lose money`,
    law: LAWS, cause: 'Cause', result: 'What happened', fix: 'Fix', replay: 'Repeated',
    tried: n => `${n} runs. No finding means nothing was found, not that nothing exists. Tested against a simulated gateway, not the real one.`,
    kind: { lost_reply: 'the reply was lost after the gateway did the work', lost_request: 'the request never reached the gateway', error_500: 'the gateway answered with an error', early: 'the event arrived before the API reply', repeat: 'the same event was sent again later', duplicate: 'the event arrived twice at once', late: 'the event arrived late', race: 'the event arrived while the customer was returning', offline: 'the gateway did the work, but the reply and every automatic retry were lost', closed_tab: 'the customer paid and closed the page before returning', refresh: 'the customer loaded the success page twice at once', drop: 'the event never arrived', two_tabs: 'the customer opened checkout in two tabs and paid in both', edits_cart: 'the customer changed the cart while the payment page was open' },
    point: { 'customer return': 'Customer', 'request checkout.session': 'Create checkout', 'request payment_intent': 'Create payment', 'request payment_intent.confirm': 'Confirm payment', 'request payment_intent.capture': 'Capture', 'request payment_intent.update': 'Update payment', 'request payment_intent.cancel': 'Cancel payment', 'request payment': 'Payment', 'request refund': 'Refund', 'webhook payment.captured': 'Payment event', 'webhook refund.succeeded': 'Refund event' },
    detail: { paid_order_is_live: d => `${money(d.held)} is held and the order is ${d.order}`, charged_once: d => `Charged ${money(d.captured)} for an order of ${money(d.total)}`, return_refunded_once: d => `Refunded ${money(d.refunded)} instead of ${money(d.due)}`, return_is_refunded: d => `Refunded ${money(d.refunded)} of ${money(d.due)}`, fulfilled_once: d => `Delivered ${d.times} times`, live_order_is_paid: d => `The order is ${d.order} and nothing was captured` },
    fixes: { lost_reply: 'Save the order first, and reuse one idempotency key for every retry.', lost_request: 'Retry with the same idempotency key.', error_500: 'Retry with the same idempotency key.', early: 'Save the order before calling the gateway, and answer 5xx when an event has no order yet.', repeat: 'Record each event ID once, and ignore repeats.', duplicate: 'Record each event ID once, and ignore repeats.', late: 'Only let an order status move forward.', race: 'Make delivery one atomic step that only the first caller can win.', offline: 'Tie the idempotency key to the business action, such as the return number, so a later retry reuses it.', closed_tab: 'Fulfil from the webhook, not only from the success page.', refresh: 'Make delivery one atomic step that only the first caller can win.', drop: 'Run a scheduled job that compares unpaid orders with the gateway.', two_tabs: 'Reuse the open payment of an order instead of creating a second one, and refund a payment that arrives twice.', edits_cart: 'Save the order and its items before opening the payment page, and fulfil from that copy.' },
  },
  ar: {
    dir: 'rtl', title: 'فحص ربط الدفع', none: 'ما لقينا طريقة تخسر فيها فلوس', some: n => `عدد طرق الخسارة اللي لقيناها: ${n}`,
    law: { paid_order_is_live: 'كل مبلغ مخصوم له طلب قائم، أو رجع كامل', charged_once: 'العميل ما ينخصم منه أكثر من قيمة الطلب', return_refunded_once: 'المرتجع ما يُسترجع مبلغه مرتين', return_is_refunded: 'المرتجع المقبول يرجع مبلغه', fulfilled_once: 'الطلب ما ينسلم مرتين', live_order_is_paid: 'الطلب ما ينكتب مدفوع بدون دفعة' },
    cause: 'السبب', result: 'وش صار', fix: 'الحل', replay: 'تكرر',
    tried: n => `عدد مرات التشغيل: ${n}. عدم ظهور عطل معناه إننا ما لقيناه، مو إنه غير موجود. الفحص على بوابة محاكاة، مو البوابة الحقيقية.`,
    kind: { lost_reply: 'البوابة نفذت العملية لكن الرد ضاع', lost_request: 'الطلب ما وصل للبوابة', error_500: 'البوابة ردت بخطأ', early: 'الإشعار وصل قبل رد البوابة', repeat: 'نفس الإشعار انرسل مرة ثانية بعدين', duplicate: 'الإشعار وصل مرتين بنفس اللحظة', late: 'الإشعار وصل متأخر', race: 'الإشعار وصل وقت رجوع العميل للمتجر', offline: 'البوابة نفذت العملية، لكن الرد وكل إعادات المحاولة التلقائية ضاعت', closed_tab: 'العميل دفع وقفل الصفحة قبل ما يرجع للمتجر', refresh: 'العميل فتح صفحة النجاح مرتين بنفس اللحظة', drop: 'الإشعار ما وصل أبدًا', two_tabs: 'العميل فتح الدفع في تبويبين ودفع في الاثنين', edits_cart: 'العميل عدّل السلة وصفحة الدفع مفتوحة' },
    point: { 'customer return': 'العميل', 'request checkout.session': 'إنشاء صفحة الدفع', 'request payment_intent': 'إنشاء الدفعة', 'request payment_intent.confirm': 'تأكيد الدفعة', 'request payment_intent.capture': 'تحصيل المبلغ', 'request payment_intent.update': 'تعديل الدفعة', 'request payment_intent.cancel': 'إلغاء الدفعة', 'request payment': 'الدفع', 'request refund': 'الاسترجاع', 'webhook payment.captured': 'إشعار الدفع', 'webhook refund.succeeded': 'إشعار الاسترجاع' },
    detail: { paid_order_is_live: d => `محجوز ${money(d.held)} والطلب ${{ missing: 'غير موجود', pending: 'غير مدفوع', cancelled: 'ملغي' }[d.order] ?? d.order}`, charged_once: d => `انخصم ${money(d.captured)} وقيمة الطلب ${money(d.total)}`, return_refunded_once: d => `رجع ${money(d.refunded)} والمفروض ${money(d.due)}`, return_is_refunded: d => `رجع ${money(d.refunded)} من ${money(d.due)}`, fulfilled_once: d => `انسلم الطلب ${d.times} مرات`, live_order_is_paid: () => 'الطلب مدفوع في المتجر وما انخصم شي' },
    fixes: { lost_reply: 'احفظ الطلب أول، واستخدم نفس مفتاح idempotency مع كل إعادة محاولة.', lost_request: 'أعد المحاولة بنفس مفتاح idempotency.', error_500: 'أعد المحاولة بنفس مفتاح idempotency.', early: 'احفظ الطلب قبل ما تنادي البوابة، ورد بـ 5xx إذا وصل إشعار ما له طلب.', repeat: 'سجل رقم كل إشعار، وتجاهل المكرر.', duplicate: 'سجل رقم كل إشعار، وتجاهل المكرر.', late: 'خل حالة الطلب تتقدم فقط وما ترجع.', race: 'خل التسليم خطوة وحدة ذرية (atomic) ما ينفذها إلا أول طلب.', offline: 'اربط مفتاح idempotency بالعملية نفسها، مثل رقم المرتجع، عشان أي محاولة لاحقة تستخدم نفس المفتاح.', closed_tab: 'سلم الطلب من الـ webhook، مو من صفحة النجاح فقط.', refresh: 'خل التسليم خطوة وحدة ذرية (atomic) ما ينفذها إلا أول طلب.', drop: 'شغل مهمة دورية تقارن الطلبات غير المدفوعة مع البوابة.', two_tabs: 'استخدم نفس عملية الدفع المفتوحة للطلب بدل ما تنشئ ثانية، ورجّع أي دفعة تكررت.', edits_cart: 'احفظ الطلب ومحتواه قبل ما تفتح صفحة الدفع، ونفّذ من النسخة المحفوظة.' },
  },
}
const pointName = (p, lang) => { const n = p.replace(/#\d+$/, ''); if (n.startsWith('customer ')) return T[lang].point['customer return']; return T[lang].point[n] ?? (lang === 'ar' ? `${/^(web)?hook /.test(n) ? 'إشعار' : 'طلب'} ${n.split(' ')[1]}` : `${n.split(' ')[1]} ${/^(web)?hook /.test(n) ? 'event' : 'request'}`) }
export const isRare = f => f.faults.some(x => x.kind === 'drop')
export const cause = (f, lang = 'en') => f.faults.map(x => `${pointName(x.point, lang)}: ${T[lang].kind[x.kind]}`).join(lang === 'ar' ? '، ثم ' : ', then ')
export const detail = (f, lang = 'en') => T[lang].detail[f.example.law](f.example.detail)

export function html(result, name, lang = 'en') {
  const t = T[lang], fs = result.findings
  return `<!doctype html><html lang="${lang}" dir="${t.dir}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t.title)}</title>
<style>body{margin:0;background:#e9efec;color:#14231d;font:17px/1.65 "Segoe UI",Tahoma,sans-serif}main{max-width:820px;margin:auto;padding:48px 22px}h1{font-size:32px;line-height:1.3;margin:4px 0 30px}h2{font-size:21px;line-height:1.4;margin:0 0 14px}section{background:#fbfdfc;border:1px solid #cbd8d1;border-radius:6px;padding:24px 26px;margin-bottom:18px}dl{display:grid;grid-template-columns:max-content 1fr;gap:8px 22px;margin:0}dt,.d{color:#5a6b63}dd{margin:0}.bad{color:#c22f17;font-weight:600}@media(max-width:520px){dl{display:block}dd{margin-bottom:10px}}</style>
<main><div class="d">${esc(t.title)}: ${esc(name)}</div><h1>${fs.length ? t.some(fs.length) : t.none}</h1>
${fs.map(f => `<section><h2>${esc(t.law[f.law])}</h2><dl><dt>${t.result}</dt><dd class="bad">${esc(detail(f, lang))}</dd><dt>${t.cause}</dt><dd>${esc(cause(f, lang))}</dd><dt>${t.fix}</dt><dd>${esc([...new Set(f.faults.map(x => t.fixes[x.kind]))].join(' '))}</dd><dt>${t.replay}</dt><dd><bdi>${f.replayed}</bdi></dd></dl></section>`).join('\n')}
<p class="d">${t.tried(result.tried)}</p></main></html>`
}

// PR door: only failures the base branch did not have.
export function compare(base, head) {
  const old = new Set(base.findings.map(f => f.id)), now = new Set(head.findings.map(f => f.id))
  return { added: head.findings.filter(f => !old.has(f.id)), fixed: base.findings.filter(f => !now.has(f.id)) }
}
export function markdown({ added, fixed }) {
  const row = f => `| ${LAWS[f.law]} | ${cause(f)} | ${detail(f)} |`
  let s = added.length ? `### ${added.length} new way${added.length > 1 ? 's' : ''} to lose money\n\n| Law broken | Cause | Result |\n|---|---|---|\n${added.map(row).join('\n')}\n` : '### No new way to lose money was found\n'
  if (fixed.length) s += `\nFixed by this change: ${fixed.length}\n`
  return s
}
