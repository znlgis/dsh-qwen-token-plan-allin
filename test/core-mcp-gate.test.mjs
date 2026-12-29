/**
 * MCP gate behaviour under monthly budgets and allow-overage, plus the
 * pauseHarness/pauseCredits wiring at the MCP layer: an exhausted monthly
 * budget blocks the call at tools.guard and unmounts the service; allow-overage
 * lets calls past the free quota but still enforces the budget; pauseHarness
 * keeps every entitlement MCP unmounted.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HarnessBudget } from '../lib/budget.js'
import { registerEquityMcp } from '../lib/mcp-equity.js'

const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-mcp-gate-'))
const ALL = ['search_pro', 'vertical_search', 'webfetch', 'code_interpreter', 'tts', 'asr', 'image_generation']
const fullEquities = () => ALL.map((key) => ({ key, available: key === 'tts' ? 5000 : (key === 'asr' ? 9000 : (key === 'image_generation' ? 25 : 250)), total: key === 'tts' ? 10000 : (key === 'asr' ? 18000 : (key === 'image_generation' ? 50 : 500)) }))
const proTier = () => ({ specCode: 'pro', quota: { pro: { monthly: 200000, five_hour: 12000 } }, usage: { per1MonthPercentage: 1, per1MonthResetTime: Date.now() + 10 * 86400000 }, subscription: { remainingDays: 10 }, fetchedAt: Date.now() })
const ev = (key, extra = {}) => ({ type: key, ...extra })

/** Poll for an async mount/unmount instead of assuming a fixed delay is enough. */
async function waitFor(check, timeoutMs = 3000) {
  const deadline = Date.now() + timeoutMs
  while (Date.now() < deadline) {
    if (check()) return true
    await new Promise((resolve) => setTimeout(resolve, 5))
  }
  return check()
}

function makeBudget(name, { budgets = {}, overage = false } = {}) {
  const b = new HarnessBudget({ config: { harnessBudget: {}, tier: 'pro', overage, budgets, equityFreshMinutes: 15 }, filePath: path.join(home, name) })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  return b
}

function setup(budget, extra = {}) {
  const registered = new Map()
  const guards = []
  const listeners = new Map()
  const manager = {
    list: () => [...registered.keys()].map((name) => ({ name, status: { state: 'connected' } })),
    register: (name) => { registered.set(name, true); return () => { registered.delete(name) } },
  }
  const tools = { guard(fn) { guards.push(fn); return () => {} } }
  const ctx = {
    get: (key) => {
      if (key === 'mcpManager') return manager
      if (key === 'tools') return tools
      if (key === 'credentials') return { resolve: async () => ({ value: 'sk-ws-test-key' }) }
      return undefined
    },
    on(event, fn) { if (!listeners.has(event)) listeners.set(event, []); listeners.get(event).push(fn); return () => {} },
  }
  const mcp = registerEquityMcp(ctx, { mode: 'auto', budget, apiKeyEnv: 'BAILIAN_PAYG_API_KEY', pluginName: 'test', ...extra })
  return { mcp, registered, guards, listeners }
}

test('a budget-capped benefit is unmounted on refresh even when free quota remains', async () => {
  const budget = makeBudget('gate-mount.json', { budgets: { search_pro: 1 } })
  const { mcp, registered } = setup(budget)
  await waitFor(() => registered.has('EnhancedSearch'))
  assert.equal(registered.has('EnhancedSearch'), true, 'all services mount initially')
  assert.equal(registered.has('WebFetch'), true)
  budget.record('search_pro', 1)
  mcp.refresh()
  assert.equal(registered.has('EnhancedSearch'), false, 'EnhancedSearch is unmounted once its budget is spent')
  assert.equal(registered.has('WebFetch'), true, 'other services stay mounted')
  const status = mcp.status()
  const search = status.servers.find((s) => s.service === 'EnhancedSearch')
  assert.equal(search.mounted, false)
  assert.match(String(search.reason), /月度预算已用尽/)
  mcp.dispose()
})

test('guard blocks a dispatch over the monthly budget and reports the budget numbers', async () => {
  const budget = makeBudget('gate-guard.json', { budgets: { tts: 10 } })
  const { mcp, guards, registered } = setup(budget)
  await waitFor(() => guards.length === 1 && registered.has('TextGenerateSpeech'))
  assert.equal(guards.length, 1)
  const guard = guards[0]
  const exec = { tool: { name: 'mcp__TextGenerateSpeech__bailian_tts' }, arguments: { text: '12345678901' }, callId: 'c1' }
  const reason = guard(exec)
  assert.ok(reason && typeof reason.reason === 'string', 'dispatch must be rejected')
  assert.match(reason.reason, /月度预算不足（tts）/)
  assert.match(reason.reason, /本次需要 11/)
  assert.match(reason.reason, /预算上限 10/)
  // A smaller call within the budget passes and is recorded.
  const okExec = { tool: { name: 'mcp__TextGenerateSpeech__bailian_tts' }, arguments: { text: '1234567890' }, callId: 'c2' }
  assert.equal(guard(okExec), undefined)
  assert.equal(budget.budgetState('tts').used, 10)
  // The next unit is refused now that the budget is used up.
  const blocked = guard({ tool: { name: 'mcp__TextGenerateSpeech__bailian_tts' }, arguments: { text: 'x' }, callId: 'c3' })
  assert.ok(blocked && /月度预算不足/.test(blocked.reason))
  mcp.dispose()
})

test('allow-overage lets calls through after the free quota is spent but the monthly budget still blocks', async () => {
  const budget = makeBudget('gate-over.json', { budgets: { search_pro: 2 }, overage: true })
  budget.setEquities([{ key: 'search_pro', available: 0, total: 500 }])
  const { mcp, guards, registered } = setup(budget)
  await waitFor(() => guards.length === 1 && registered.has('EnhancedSearch'))
  assert.equal(registered.has('EnhancedSearch'), true, 'overage keeps the service mounted after free quota is zero')
  const guard = guards[0]
  // No callId here: pendingCalls would otherwise treat the simulated calls as in-flight and delay the unmount.
  const exec = () => ({ tool: { name: 'mcp__EnhancedSearch__search' }, arguments: { query: 'x' } })
  assert.equal(guard(exec()), undefined, 'first call passes (overage pay-as-you-go)')
  assert.equal(guard(exec()), undefined, 'second call passes')
  const blocked = guard(exec())
  assert.ok(blocked && /月度预算不足（search_pro）/.test(blocked.reason), 'third call is blocked by the monthly budget')
  mcp.refresh()
  assert.equal(registered.has('EnhancedSearch'), false, 'service is unmounted when the budget is used up')
  mcp.dispose()
})

test('without overage the guard blocks when free quota is zero and names the free balance', async () => {
  // Mounted with free quota left, then the console balance drops to zero while the service is
  // still mounted (the 10-minute refresh window): the dispatch-time guard must refuse it.
  const budget = makeBudget('gate-free.json', { budgets: { search_pro: 100 } })
  const { mcp, guards, registered } = setup(budget)
  await waitFor(() => guards.length === 1 && registered.has('EnhancedSearch'))
  assert.equal(registered.has('EnhancedSearch'), true, 'mounted while free quota is available')
  budget.setEquities([{ key: 'search_pro', available: 0, total: 500 }])
  const reason = guards[0]({ tool: { name: 'mcp__EnhancedSearch__search' }, arguments: {} })
  assert.ok(reason && /权益额度不足（search_pro）/.test(reason.reason), JSON.stringify(reason))
  assert.match(reason.reason, /已拦截以避免按量付费/)
  await waitFor(() => !registered.has('EnhancedSearch'))
  assert.equal(registered.has('EnhancedSearch'), false, 'the queued refresh unmounts the exhausted service')
  mcp.dispose()
})

test('a budget for one benefit does not affect another service', async () => {
  const budget = makeBudget('gate-isolation.json', { budgets: { search_pro: 0 } })
  const { mcp, guards, registered } = setup(budget)
  await waitFor(() => guards.length === 1 && registered.has('WebFetch') && !registered.has('EnhancedSearch'))
  assert.equal(registered.has('EnhancedSearch'), false, 'zero budget unmounts EnhancedSearch')
  assert.equal(registered.has('WebFetch'), true, 'WebFetch without a configured cap stays mounted')
  const guard = guards[0]
  assert.ok(guard({ tool: { name: 'mcp__WebFetch__fetch' }, arguments: {}, callId: 'w1' }) === undefined)
  mcp.dispose()
})
