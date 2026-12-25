// One self-contained page that replays each finding step by step on a map of the company.
import { LAWS } from './laws.mjs'
import { cause, detail, remedy } from './report.mjs'

const words = {
  ar: { dir: 'rtl', title: 'وين تضيع الفلوس', lead: 'wholeco يشغّل المتجر مقابل بوابة دفع محاكاة، ويعطّل الأشياء عمداً، ثم يشوف وين راحت الفلوس.', ways: n => `طرق خسارة الفلوس: ${n}`, rule: 'القاعدة اللي انكسرت', replay: 'أعد المشهد', step: 'خطوة', failure: 'العطل', fix: 'الحل', actors: { customer: 'العميل', app: 'متجرك', gateway: 'بوابة الدفع' }, play: 'شغّل', next: 'الخطوة التالية', again: 'من البداية', none: 'ما لقينا طريقة تخسر فيها فلوس', note: 'على بوابة محاكاة، مو الحقيقية.',
    request: (w, c) => `متجرك طلب من البوابة (${w})، والرد ${c ?? ''}`, event: (e, a) => `البوابة أرسلت إشعار ${e}، ورد المتجر ${a}`, fault: (k) => `هنا صار العطل: ${k}`, other: w => w, broke: 'النتيجة' },
  en: { dir: 'ltr', title: 'Where the money goes wrong', lead: 'wholeco runs a shop against a simulated payment gateway, breaks things on purpose, then checks where the money ended up.', ways: n => `${n} way${n > 1 ? 's' : ''} to lose money`, rule: 'Broken rule', replay: 'Replay', step: 'Step', failure: 'failure', fix: 'Fix', actors: { customer: 'Customer', app: 'Your app', gateway: 'Payment gateway' }, play: 'Play', next: 'Next step', again: 'Start over', none: 'No way to lose money was found', note: 'Against a simulated gateway, not the real one.',
    request: (w, c) => `The app called the gateway (${w}), answer ${c ?? ''}`, event: (e, a) => `The gateway sent ${e}, the app answered ${a}`, fault: k => `The failure happens here: ${k}`, other: w => w, broke: 'Result' },
}
// What one run cost, only where the numbers say so. Amounts are in the smallest currency unit.
const LOSS = {
  fulfilled_once: [d => d.total * (d.times - 1), 'of goods delivered for free', 'بضاعة انسلمت ببلاش'],
  return_refunded_once: [d => d.refunded - d.due, 'refunded on top of what was owed', 'مبلغ رجع زيادة عن المستحق'],
  refund_is_recorded: [d => d.refunded, 'refunded, and the order is still ready to ship', 'رجع للعميل والطلب لسا جاهز للشحن'],
  charged_once: [d => d.captured - d.total, 'charged to the customer beyond the order', 'انخصم من العميل زيادة'],
  paid_order_is_live: [d => d.held, 'taken with no order to show for it', 'انخصم بدون طلب قائم'],
  return_is_refunded: [d => d.due - d.refunded, 'owed to the customer and never returned', 'مستحق للعميل وما رجع'],
  paid_in_full: [d => d.total - d.captured, 'missing from a paid order', 'ناقص من طلب محسوب مدفوع'],
}
function loss(f, lang) {
  const [amount, en, ar] = LOSS[f.law] ?? [], cents = amount?.(f.example.detail)
  return cents > 0 ? { amount: (cents / 100).toFixed(2), what: lang === 'ar' ? ar : en } : null
}
// The same steps as text, for places that cannot run the page.
export const steps = (f, lang = 'en') => (f.log ?? []).map(l => step(l, words[lang], cause({ faults: f.faults.filter(x => x.point === l.point) }, lang)))
function step(l, t, faultText) {
  if (l.what === 'fault') return { from: l.point.startsWith('customer') ? 'customer' : 'gateway', to: 'app', bad: true, fault: true, label: t.failure, text: t.fault(faultText) }
  if (/webhook|hook/.test(l.what)) return { from: 'gateway', to: 'app', bad: !(l.answer >= 200 && l.answer < 300), label: `${l.event} · ${l.answer}`, text: t.event(l.event, l.answer) }
  return { from: 'app', to: 'gateway', bad: l.code >= 400, label: `${l.what} · ${l.code ?? ''}`, text: t.request(l.what, l.code) }
}
export function show(result, name, lang = 'en') {
  const t = words[lang], n = result.findings.length
  const findings = result.findings.map(f => ({ law: LAWS[f.law], cause: cause(f, lang), result: detail(f, lang), loss: loss(f, lang), fix: remedy(f, lang), steps: steps(f, lang) }))
  if (lang === 'ar') for (const x of findings) x.law = x.cause
  // Data goes into a script tag, so nothing in it may close the tag.
  const data = JSON.stringify({ findings, t: { actors: t.actors, broke: t.broke, rule: t.rule, step: t.step, fix: t.fix } }).replaceAll('<', '\\u003c')
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  return `<!doctype html><html lang="${lang}" dir="${t.dir}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t.title)}: ${esc(name)}</title>
<style>
:root{--bg:#f3efe6;--paper:#fffdf8;--ink:#15201a;--mute:#6b746d;--line:#ddd5c4;--bad:#c2321f;--ok:#17704a;--serif:"Iowan Old Style","Palatino Linotype",Georgia,serif;--mono:ui-monospace,"Cascadia Mono",Consolas,monospace}
@media(prefers-color-scheme:dark){:root{--bg:#0e1311;--paper:#161d1a;--ink:#ecefe9;--mute:#94a099;--line:#2b3631;--bad:#ff7a66;--ok:#62d6a2}}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.6 "Segoe UI",system-ui,Tahoma,sans-serif}
main{max-width:1120px;margin:auto;padding:40px 20px 60px}
.brand{font:600 14px var(--mono);letter-spacing:.04em;color:var(--mute);display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap;border-bottom:1px solid var(--ink);padding-bottom:10px}
h1{font:400 clamp(36px,6.4vw,74px)/1.05 var(--serif);letter-spacing:-.015em;margin:28px 0 14px;text-wrap:balance}
.lead{max-width:60ch;margin:0 0 36px;color:var(--mute);font-size:18px}
.grid{display:grid;grid-template-columns:minmax(0,340px) minmax(0,1fr);gap:28px;align-items:start}
@media(max-width:860px){.grid{grid-template-columns:minmax(0,1fr)}}
nav{display:flex;flex-direction:column;border-top:1px solid var(--line)}
nav button{all:unset;cursor:pointer;display:grid;grid-template-columns:38px 1fr;gap:4px;padding:16px 10px 16px 0;border-bottom:1px solid var(--line);opacity:.6;transition:opacity .2s}
nav button:hover,nav button[aria-pressed=true]{opacity:1}
nav button b{grid-row:span 2;font:400 26px/1 var(--serif);color:var(--bad)}
nav button span{font-weight:600;line-height:1.35}nav button small{color:var(--mute);line-height:1.45}nav button em{grid-column:2;font:700 14px var(--mono);font-style:normal;color:var(--bad)}
nav button[aria-pressed=true]{box-shadow:inset 0 -3px 0 var(--bad)}
button:focus-visible{outline:2px solid var(--ok);outline-offset:3px}
.stage{background:var(--paper);border:1px solid var(--line);border-radius:4px;box-shadow:0 30px 60px -40px #0006;overflow:hidden}
.lanes{display:grid;grid-template-columns:repeat(3,1fr);text-align:center;font:600 13px var(--mono);padding:14px 0;border-bottom:1px solid var(--line)}
#flow{position:relative;padding:8px 0 18px;direction:ltr;background:linear-gradient(var(--line),var(--line)) 16.66% 0/1px 100% no-repeat,linear-gradient(var(--line),var(--line)) 50% 0/1px 100% no-repeat,linear-gradient(var(--line),var(--line)) 83.33% 0/1px 100% no-repeat}
.lanes{direction:ltr}
.row{position:relative;height:54px;visibility:hidden}.row.on{visibility:visible}
.wire{position:absolute;top:36px;height:2px;background:var(--ok);transform-origin:left}.row.back .wire{transform-origin:right}
.wire:after{content:"";position:absolute;top:-4px;right:-1px;border:5px solid transparent;border-left-color:var(--ok);border-right:0}
.back .wire:after{right:auto;left:-1px;border:5px solid transparent;border-right-color:var(--ok);border-left:0}
.row.bad .wire{background:var(--bad)}.row.bad .wire:after{border-left-color:var(--bad)}.row.bad.back .wire:after{border-left-color:transparent;border-right-color:var(--bad)}
.row.fault .wire{background:repeating-linear-gradient(90deg,var(--bad) 0 7px,transparent 7px 12px)}
.tag{position:absolute;top:8px;transform:translateX(-50%);max-width:96%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font:12px var(--mono);background:var(--paper);padding:0 6px}
.row.bad .tag{color:var(--bad)}.row.fault .tag{background:var(--bad);color:var(--paper);border-radius:2px;font-weight:700;text-transform:uppercase}
.row.on .wire{animation:draw .5s ease-out}@keyframes draw{from{transform:scaleX(0)}}
.say{min-height:104px;border-top:1px solid var(--line);padding:16px 22px}.say small{font:12px var(--mono);color:var(--mute)}.say p{margin:4px 0 0}
.verdict{border-top:3px solid var(--bad);padding:18px 22px;visibility:hidden}.verdict.on{visibility:visible;animation:up .4s ease-out}@keyframes up{from{opacity:0;transform:translateY(8px)}}
.verdict p{margin:0;font:400 clamp(22px,3vw,30px)/1.25 var(--serif);color:var(--bad)}.verdict small{color:var(--mute)}
#loss{margin-top:12px;color:var(--mute)}#loss strong{font:400 clamp(44px,7vw,72px)/1 var(--serif);color:var(--ink);font-variant-numeric:tabular-nums;margin-inline-end:8px}
.fix{margin-top:14px;border-top:1px solid var(--line);padding-top:12px}.fix b{font:700 12px var(--mono);text-transform:uppercase;color:var(--ok);margin-inline-end:6px}
.bar{display:flex;gap:10px;padding:0 22px 20px}.bar button{font:600 14px "Segoe UI",system-ui,sans-serif;background:none;color:var(--ink);border:1px solid var(--ink);border-radius:2px;padding:8px 18px;cursor:pointer}.bar button:first-child{background:var(--ink);color:var(--paper)}
footer{margin-top:40px;font-size:14px;color:var(--mute)}
@media(prefers-reduced-motion:reduce){*{animation:none!important}}
</style>
<main><div class="brand"><span>wholeco</span><span>${esc(name)}</span></div>
<h1>${n ? t.ways(n) : t.none}</h1><p class="lead">${t.lead}</p>
<div class="grid" id="grid"><nav id="list"></nav>
<section class="stage"><div class="lanes" id="lanes"></div><div id="flow"></div>
<div class="say"><small id="count"></small><p id="say" aria-live="polite"></p></div>
<div class="verdict" id="verdict"><small id="rule"></small><p id="result"></p><div id="loss"><strong id="amount"></strong> <span id="what"></span></div><div class="fix"><b id="fixh"></b> <span id="fix"></span></div></div>
<div class="bar"><button id="again">${t.replay}</button><button id="next">${t.next}</button></div></section></div>
<footer>${t.note}</footer></main>
<script>
const D=${data},$=i=>document.getElementById(i),el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e}
const at={customer:16.66,app:50,gateway:83.33},still=matchMedia('(prefers-reduced-motion: reduce)').matches
let f=0,n=0,timer
for(const k in at)$('lanes').append(el('div',D.t.actors[k]))
function draw(){const x=D.findings[f],s=x.steps[n-1],done=n>=x.steps.length
;[...$('flow').children].forEach((r,i)=>r.classList.toggle('on',i<n))
$('count').textContent=s?D.t.step+' '+n+' / '+x.steps.length:'';$('say').textContent=s?s.text:''
$('verdict').classList.toggle('on',done);$('next').disabled=done}
const stop=()=>clearInterval(timer)
function play(){stop();n=still?D.findings[f].steps.length:1;draw();timer=setInterval(()=>{if(n<D.findings[f].steps.length){n++;draw()}else stop()},1100)}
function pick(i){f=i;const x=D.findings[i]
;[...$('list').children].forEach((b,j)=>b.setAttribute('aria-pressed',i===j))
$('flow').replaceChildren(...x.steps.map(s=>{const a=at[s.from],b=at[s.to],r=el('div',null,'row'+(b<a?' back':'')+(s.bad?' bad':'')+(s.fault?' fault':'')),w=el('div',null,'wire'),g=el('div',s.label,'tag')
w.style.left=Math.min(a,b)+'%';w.style.width=Math.abs(b-a)+'%';g.style.left=(a+b)/2+'%';g.title=s.text;r.append(w,g);return r}))
$('rule').textContent=D.t.rule+': '+x.law;$('result').textContent=x.result;$('loss').hidden=!x.loss;$('amount').textContent=x.loss?x.loss.amount:'';$('what').textContent=x.loss?x.loss.what:''
$('fixh').textContent=D.t.fix;$('fix').textContent=x.fix;play()}
if(!D.findings.length)$('grid').hidden=true
else{D.findings.forEach((x,i)=>{const b=el('button');b.append(el('b',i+1),el('span',x.law),el('small',x.cause));if(x.loss)b.append(el('em',x.loss.amount));b.onclick=()=>pick(i);$('list').append(b)})
$('again').onclick=play;$('next').onclick=()=>{stop();n++;draw()};pick(0)}
</script></html>`
}
