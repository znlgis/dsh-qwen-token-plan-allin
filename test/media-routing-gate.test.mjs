/**
 * MCP equity gating details added with the Harness-first media routing:
 * usesEquity honours request units and in-flight reservations, and the direct
 * callTool gate blocks free-only equity exhaustion (not only monthly budgets).
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HarnessBudget } from '../lib/budget.js'
import { registerEquityMcp } from '../lib/mcp-equity.js'

const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-media-routing-'))
const ALL = ['search_pro', 'vertical_search', 'webfetch', 'code_interpreter', 'tts', 'asr', 'image_generation']
const fullEquities = () => ALL.map((key) => ({ key, available: key === 'tts' ? 100 : (key === 'asr' ? 100 : (key === 'image_generation' ? 5 : 10)), total: key === 'image_generation' ? 50 : 500 }))
const proTier = () => ({ specCode: 'pro', quota: { pro: { monthly: 200000, five_hour: 12000 } }, usage: { per1MonthPercentage: 1, per1MonthResetTime: Date.now() + 10 * 86400000 }, subscription: { remainingDays: 10 }, fetchedAt: Date.now() })

async function waitFor(check, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (check()) return true
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  return check()
}

function setup(name, options = {}) {
  const budget = new HarnessBudget({ config: { harnessBudget: {}, tier: 'pro', overage: false, budgets: {}, equityFreshMinutes: 15 }, filePath: path.join(home, name) })
  budget.setTier(proTier())
  budget.setEquities(options.equities ?? fullEquities())
  const registered = new Map()
  const manager = {
    list: () => [...registered.keys()].map((service) => ({ name: service, status: { state: 'connected' } })),
    register: (service) => { registered.set(service, true); return () => { registered.delete(service) } },
  }
  const defs = options.defs ?? []
  const toolsSvc = {
    guard: () => () => {},
    getAll: () => defs,
    visible: () => new Map(defs.map((def) => [def.name, def])),
  }
  const ctx = {
    get: (key) => {
      if (key === 'mcpManager') return manager
      if (key === 'tools') return toolsSvc
      if (key === 'credentials') return { resolve: async () => ({ value: 'sk-ws-test-key' }) }
      return undefined
    },
    on() { return () => {} },
  }
  const mcp = registerEquityMcp(ctx, { mode: 'auto', budget, apiKeyEnv: 'BAILIAN_PAYG_API_KEY', pluginName: 'test' })
  return { mcp, budget, registered }
}

test('usesEquity accounts for required units and in-flight reservations', async () => {
  const { mcp, registered } = setup('uses-equity.json')
  await waitFor(() => registered.has('TextGenerateImage') && mcp.usesEquity('image_generation'))
  assert.equal(mcp.usesEquity('image_generation', 1), true)
  assert.equal(mcp.usesEquity('image_generation', 5), true, 'exactly the remaining 5 images fit')
  assert.equal(mcp.usesEquity('image_generation', 6), false, '6 images do not fit the remaining 5')
  assert.equal(mcp.usesEquity('tts', 100), true)
  assert.equal(mcp.usesEquity('tts', 101), false)
  // In-flight reservation reduces the available capacity: 5 remaining - 3 reserved = 2.
  mcp.reserve('image_generation', 3)
  assert.equal(mcp.usesEquity('image_generation', 2), true)
  assert.equal(mcp.usesEquity('image_generation', 3), false, 'reserved units must not be double-spent')
  mcp.release('image_generation', 3)
  assert.equal(mcp.usesEquity('image_generation', 5), true, 'releasing the reservation restores capacity')
  mcp.dispose()
})

test('usesEquity is false once equity is exhausted or the service is not connected', async () => {
  const { mcp, registered } = setup('uses-equity-exhausted.json', { equities: ALL.map((key) => ({ key, available: key === 'image_generation' ? 0 : 10, total: 50 })) })
  await waitFor(() => mcp.status().keyPresent === true)
  assert.equal(mcp.usesEquity('image_generation', 1), false, 'zero remaining equity means no MCP route')
  assert.equal(registered.has('TextGenerateImage'), false, 'the exhausted service is unmounted')
  mcp.dispose()
})

test('callTool blocks free-only equity exhaustion and lets a request within equity through', async () => {
  const executed = []
  const defs = [{
    name: 'mcp__TextGenerateImage__bailian_image_gen',
    description: 'gen',
    parameters: { type: 'object', properties: { prompt: { type: 'string' }, n: { type: 'integer' } } },
    execute: async (args) => { executed.push(args); return { content: [{ type: 'text', text: JSON.stringify({ results: ['https://cdn.example/a.png'] }) }], isError: false } },
  }]
  const { mcp, registered } = setup('calltool-equity.json', {
    equities: ALL.map((key) => ({ key, available: key === 'image_generation' ? 1 : 10, total: 50 })),
    defs,
  })
  await waitFor(() => registered.has('TextGenerateImage'))
  const pick = (candidates, allDefs) => ({ rawName: candidates[0].name, definition: allDefs[0] })
  await assert.rejects(
    () => mcp.callTool('TextGenerateImage', { agent: { id: 'a' } }, pick, (schema) => ({ prompt: 'cat', n: 2 })),
    /权益额度不足（image_generation）：本次需要 2，剩余免费额度 1/,
  )
  assert.equal(executed.length, 0, 'an over-equity direct MCP call must be blocked before dispatch')
  const ok = await mcp.callTool('TextGenerateImage', { agent: { id: 'a' } }, pick, (schema) => ({ prompt: 'cat', n: 1 }))
  assert.equal(ok.tool, 'bailian_image_gen')
  assert.equal(executed.length, 1)
  assert.deepEqual(executed[0], { prompt: 'cat', n: 1 })
  mcp.dispose()
})
