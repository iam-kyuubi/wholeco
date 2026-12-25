import test from 'node:test'
import assert from 'node:assert/strict'
import { cpSync, mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import config from '../examples/corpus/config.mjs'
import { hunt } from '../src/hunt.mjs'
import { fix } from '../src/fix.mjs'

// Stand-ins for a coding agent: one does nothing, one repairs the planted mistake, one breaks checkout.
test('the verdict comes from running the hunt again, not from the agent', async () => {
  // Inside the repository, so the copy still finds the Stripe library.
  const dir = mkdtempSync(fileURLToPath(new URL('../examples/fix-', import.meta.url)))
  cpSync(fileURLToPath(new URL('../examples/corpus/', import.meta.url)), dir, { recursive: true })
  process.env.BUG = 'no_signature_check'
  try {
    const app = { ...config, cwd: dir, }
    const report = await hunt(app), found = report.findings.find(f => f.law === 'live_order_is_paid')
    assert.ok(found)
    const agent = body => ['node', '-e', `const fs=require('fs');let t='';process.stdin.on('data',d=>t+=d).on('end',()=>{if(!t.includes('Rule broken'))process.exit(3);${body}})`]
    assert.equal((await fix(app, report, found, agent(''))).verdict, 'still_broken')
    assert.equal((await fix(app, report, found, agent(`fs.writeFileSync('shop.mjs','process.exit(1)')`))).verdict, 'broke_the_app')
    cpSync(fileURLToPath(new URL('../examples/corpus/shop.mjs', import.meta.url)), join(dir, 'shop.mjs'))
    const repaired = await fix(app, report, found, agent(`fs.writeFileSync('shop.mjs',fs.readFileSync('shop.mjs','utf8').replace(/no_signature_check/g,'never'))`))
    assert.equal(repaired.verdict, 'fixed', JSON.stringify(repaired)); assert.equal(repaired.exit, 0)
  } finally { delete process.env.BUG; rmSync(dir, { recursive: true, force: true }) }
})
