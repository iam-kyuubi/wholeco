// Every object we return is checked against Stripe's own published schema. STRIPE_SPEC may name a full spec3.json,
// which CI fetches; otherwise the committed extract is used, and an object it lacks is not checked here.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
const { STRIPE_SPEC } = process.env
const spec = JSON.parse(readFileSync(STRIPE_SPEC ?? new URL('./stripe-schema.json', import.meta.url), 'utf8'))
export const full = !!STRIPE_SPEC
export const schemas = full ? spec.components.schemas : spec.schemas
export function check(v, s, at) {
  // In the full spec a field may hold an ID or the whole object. We return IDs unless asked to expand.
  if (s['x-expansionResources'] && typeof v === 'string') return []
  if (s.$ref) return check(v, schemas[s.$ref.split('/').pop()], at)
  if (v === null) return s.nullable ? [] : [`${at} is null`]
  if (s.anyOf) { const tries = s.anyOf.map(x => check(v, x, at)); return tries.some(t => !t.length) ? [] : tries[0] }
  if (s.enum && !s.enum.includes(v)) return [`${at}: ${v} is not allowed`]
  const type = Array.isArray(v) ? 'array' : Number.isInteger(v) ? 'integer' : typeof v
  if (s.type && s.type !== type && !(s.type === 'number' && type === 'integer')) return [`${at} should be ${s.type}, got ${type}`]
  if (type === 'array') return v.flatMap((x, i) => check(x, s.items ?? {}, `${at}[${i}]`))
  if (type !== 'object' || !s.properties) return []
  return [...(s.required ?? []).filter(k => v[k] === undefined).map(k => `${at}.${k} is missing`), ...Object.keys(v).filter(k => v[k] !== undefined).flatMap(k => s.properties[k] ? check(v[k], s.properties[k], `${at}.${k}`) : [`${at}.${k} is not in the schema`])]
}
export const valid = o => {
  if (schemas[o.object]) assert.deepEqual(check(JSON.parse(JSON.stringify(o)), schemas[o.object], o.object), [])
}
