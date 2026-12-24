import { createHmac } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { APP, Browser, NEXT, insist, sql, uid } from '../../help.mjs'
const users = {}
const env = app => ({
  NODE_ENV: 'production', BETTER_AUTH_SECRET: 'secret', BETTER_AUTH_URL: app, GITHUB_CLIENT_ID: 'x', GITHUB_CLIENT_SECRET: 'x', RESEND_API_KEY: 're_x', EMAIL_FROM: 'a@example.com', ARCJET_KEY: 'ajkey_x',
  AWS_ACCESS_KEY_ID: 'x', AWS_SECRET_ACCESS_KEY: 'x', AWS_ENDPOINT_URL_S3: 'https://s3.example.com', AWS_REGION: 'auto', NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES: 'x',
})
// The id the browser sends to run a server action, read from the build.
const action = name => {
  const all = JSON.parse(readFileSync(`${APP}/.next/server/server-reference-manifest.json`, 'utf8')).node
  const id = Object.keys(all).find(k => all[k].exportedName === name || Object.values(all[k].workers).some(w => w.exportedName === name))
  if (!id) throw new Error(`no server action ${name}: ${JSON.stringify(all).slice(0, 1500)}`)
  return id
}
export default {
  name: 'KnowSphere', gateway: 'stripe', cwd: APP, command: NEXT, webhookPath: '/api/webhook/stripe',
  events: ['checkout.session.completed', 'checkout.session.async_payment_succeeded', 'checkout.session.async_payment_failed', 'charge.refunded'],
  prices: { price_course: { unit_amount: 2000, currency: 'usd' } },
  env: ({ app }) => env(app),
  notTried: { refunds: 'a student cannot ask for a refund in the app', edits_cart: 'there is no cart', cancels_first: 'a student cannot cancel an enrollment', last_item: 'a course does not run out' },
  async story({ app, pay, does, settled }) {
    users[app] = []
    const owner = 'owner1', course = 'course1', slug = 'course-one' // a price belongs to one course, and every run shares the database
    await sql(`insert into "user"(id,name,email,"updatedAt") values('${owner}','Owner','${owner}@example.com',now()) on conflict do nothing`)
    await sql(`insert into "Course"(id,title,"smallDesc","priceCents",duration,slug,status,"userId","stripePriceId","updatedAt") values('${course}','C','d',2000,60,'${slug}','PUBLISHED','${owner}','price_course',now()) on conflict do nothing`)
    for (let i = 0; i < 2; i++) {
      const u = uid(), token = uid().replaceAll('-', ''), b = new Browser(app); users[app].push(u)
      await sql(`insert into "user"(id,name,email,"emailVerified",role,"updatedAt") values('${u}','Buyer','${u}@example.com',true,'user',now()); insert into "session"(id,"expiresAt",token,"userId","updatedAt") values('${uid()}',now()+interval '1 day','${token}','${u}',now()) on conflict do nothing`)
      b.jar['better-auth.session_token'] = encodeURIComponent(`${token}.${createHmac('sha256', 'secret').update(token).digest('base64')}`)
      const open = () => insist(async () => {
        const r = await b.go(`/courses/${slug}`, { method: 'POST', body: JSON.stringify([{ courseId: course }]), headers: { 'next-action': action('enrollInCourseAction'), 'content-type': 'text/plain;charset=UTF-8', accept: 'text/x-component', origin: app, 'user-agent': 'Mozilla/5.0' } })
        const url = /"checkoutUrl":"([^"]+)"/.exec(String(r.body))?.[1]
        return { ...r, ok: r.ok && !!url, url }
      })
      const r = await open(); if (!r.ok) { if (!i) throw new Error(`no checkout: ${r.status} ${String(r.body).slice(0, 600)}`); continue }
      const again = !i && does('two_tabs') && await open()
      await pay(r.url); if (again?.ok) await pay(again.url)
    }
    await settled()
  },
  orders: async ({ app }) => JSON.parse(await sql(`select coalesce(json_agg(t),'[]') from (select id as ref, 2000 as total, case status when 'Active' then 'paid' else lower(status::text) end as status from "Enrollment" where "userId" in (${users[app].map(u => `'${u}'`)})) t`)),
}
