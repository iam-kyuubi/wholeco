// One self-contained page that replays each finding step by step on a map of the company.
import { LAWS } from './laws.mjs'
import { cause, detail } from './report.mjs'

const words = {
  ar: { dir: 'rtl', title: 'وين تضيع الفلوس', actors: { customer: 'العميل', app: 'متجرك', gateway: 'بوابة الدفع' }, play: 'شغّل', next: 'الخطوة التالية', again: 'من البداية', none: 'ما لقينا طريقة تخسر فيها فلوس', note: 'على بوابة محاكاة، مو الحقيقية.',
    request: (w, c) => `متجرك طلب من البوابة (${w})، والرد ${c ?? ''}`, event: (e, a) => `البوابة أرسلت إشعار ${e}، ورد المتجر ${a}`, fault: (k) => `هنا صار العطل: ${k}`, other: w => w, broke: 'النتيجة' },
  en: { dir: 'ltr', title: 'Where the money goes wrong', actors: { customer: 'Customer', app: 'Your app', gateway: 'Payment gateway' }, play: 'Play', next: 'Next step', again: 'Start over', none: 'No way to lose money was found', note: 'Against a simulated gateway, not the real one.',
    request: (w, c) => `The app called the gateway (${w}), answer ${c ?? ''}`, event: (e, a) => `The gateway sent ${e}, the app answered ${a}`, fault: k => `The failure happens here: ${k}`, other: w => w, broke: 'Result' },
}
// The same steps as text, for places that cannot run the page.
export const steps = (f, lang = 'en') => (f.log ?? []).map(l => step(l, words[lang], cause({ faults: f.faults.filter(x => x.point === l.point) }, lang)))
function step(l, t, faultText) {
  if (l.what === 'fault') return { from: l.point.startsWith('customer') ? 'customer' : 'gateway', to: 'app', bad: true, text: t.fault(faultText) }
  if (/webhook|hook/.test(l.what)) return { from: 'gateway', to: 'app', bad: !(l.answer >= 200 && l.answer < 300), text: t.event(l.event, l.answer) }
  return { from: 'app', to: 'gateway', bad: l.code >= 400, text: t.request(l.what, l.code) }
}
export function show(result, name, lang = 'en') {
  const t = words[lang]
  const findings = result.findings.map(f => ({ title: lang === 'ar' ? cause(f, lang) : LAWS[f.law], cause: cause(f, lang), result: detail(f, lang),
    steps: steps(f, lang) }))
  // Data goes into a script tag, so nothing in it may close the tag.
  const data = JSON.stringify({ findings, t: { actors: t.actors, broke: t.broke, none: t.none } }).replaceAll('<', '\\u003c')
  const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c])
  return `<!doctype html><html lang="${lang}" dir="${t.dir}"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(t.title)}: ${esc(name)}</title>
<style>
:root{--bg:#f4f1ea;--ink:#17211c;--card:#fff;--line:#d8d2c4;--bad:#b3261e;--ok:#1d6b47}
@media(prefers-color-scheme:dark){:root{--bg:#121714;--ink:#e8ece9;--card:#1b221e;--line:#323c36;--bad:#ff8a80;--ok:#6fd3a3}}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.7 "Segoe UI",Tahoma,sans-serif}main{max-width:860px;margin:auto;padding:32px 18px}
h1{margin:0 0 4px}small{opacity:.7}nav{display:flex;flex-direction:column;gap:8px;margin:22px 0}
button{font:inherit;color:inherit;background:var(--card);border:1px solid var(--line);border-radius:10px;padding:9px 16px;cursor:pointer;text-align:start}
button[aria-pressed=true]{border-color:var(--bad);box-shadow:0 0 0 1px var(--bad)}
.map{display:grid;grid-template-columns:repeat(3,1fr);gap:14px;margin:18px 0}
.who{background:var(--card);border:2px solid var(--line);border-radius:14px;padding:18px 6px;text-align:center;font-weight:600;transition:.25s}
.who.on{border-color:var(--ok);transform:translateY(-4px)}.who.on.bad{border-color:var(--bad)}
ol{padding-inline-start:22px;min-height:120px}li.bad{color:var(--bad);font-weight:600}
.result{border:2px solid var(--bad);border-radius:12px;padding:12px 16px;margin-top:14px}.bar{display:flex;gap:10px}
</style>
<main><h1>${esc(t.title)}</h1><small>${esc(name)} · ${esc(t.note)}</small>
<nav id="list"></nav><div class="map" id="map"></div><ol id="steps" aria-live="polite"></ol><div class="result" id="result" hidden></div>
<p class="bar"><button id="play">${t.play}</button><button id="next">${t.next}</button><button id="again">${t.again}</button></p></main>
<script>
const D=${data},$=i=>document.getElementById(i),el=(tag,text,cls)=>{const e=document.createElement(tag);e.textContent=text;if(cls)e.className=cls;return e}
let f=0,n=0,timer
const who={};for(const k of ['customer','app','gateway']){who[k]=el('div',D.t.actors[k],'who');$('map').append(who[k])}
function draw(){const x=D.findings[f];$('steps').replaceChildren(...x.steps.slice(0,n).map(s=>el('li',s.text,s.bad?'bad':'')))
const s=x.steps[n-1];for(const k in who)who[k].className='who'+(s&&(s.from===k||s.to===k)?' on'+(s.bad?' bad':''):'')
$('result').hidden=n<x.steps.length;$('result').textContent=D.t.broke+': '+x.result
;[...$('list').children].forEach((b,i)=>b.setAttribute('aria-pressed',i===f))}
const stop=()=>{clearInterval(timer);timer=null}
const next=()=>{if(n<D.findings[f].steps.length){n++;draw()}else stop()}
if(!D.findings.length){$('list').append(el('p',D.t.none));document.querySelector('.bar').hidden=true}
else{D.findings.forEach((x,i)=>{const b=el('button',x.title+' — '+x.result);b.onclick=()=>{stop();f=i;n=0;draw()};$('list').append(b)})
$('next').onclick=()=>{stop();next()};$('again').onclick=()=>{stop();n=0;draw()};$('play').onclick=()=>{stop();if(n>=D.findings[f].steps.length)n=0;next();timer=setInterval(next,900)};draw()}
</script></html>`
}
