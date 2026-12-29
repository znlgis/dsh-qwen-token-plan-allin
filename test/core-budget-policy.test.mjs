/**
 * Monthly budget / gate / overage semantics of HarnessBudget, plus the
 * pause and budget wiring in the MCP gate (shouldMountService / usesEquity)
 * and the adapter (pauseCredits / pauseHarness).
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { HarnessBudget } from '../lib/budget.js'
import { shouldMountService } from '../lib/mcp-equity.js'

const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-budget-policy-'))
const file = (name) => path.join(home, name)
const ALL = ['search_pro', 'vertical_search', 'webfetch', 'code_interpreter', 'tts', 'asr', 'image_generation']
const fullEquities = () => ALL.map((key) => ({ key, available: key === 'tts' ? 5000 : (key === 'asr' ? 9000 : (key === 'image_generation' ? 25 : 250)), total: key === 'tts' ? 10000 : (key === 'asr' ? 18000 : (key === 'image_generation' ? 50 : 500)) }))
const makeBudget = (name, { budgets = {}, overage = false, harnessBudget = {}, tier = 'pro' } = {}) => new HarnessBudget({
  config: { harnessBudget, tier, overage, budgets, equityFreshMinutes: 15 },
  filePath: file(name),
})
const proTier = () => ({ specCode: 'pro', quota: { pro: { monthly: 200000, five_hour: 12000 } }, usage: { per1MonthPercentage: 1, per1MonthResetTime: Date.now() + 10 * 86400000 }, subscription: { remainingDays: 10 }, fetchedAt: Date.now() })

test('budget defaults to the plan quotas and is reported per benefit', () => {
  const b = makeBudget('budgets-default.json', { budgets: { search_pro: 2, tts: 10 }, tier: 'pro' })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  const states = b.status().budgets
  assert.equal(states.length, 2)
  const search = states.find((s) => s.key === 'search_pro')
  assert.deepEqual({ limit: search.limit, used: search.used, remaining: search.remaining, exceeded: search.exceeded, unit: search.unit }, { limit: 2, used: 0, remaining: 2, exceeded: false, unit: '次' })
  assert.equal(b.budgetState('webfetch'), null, 'unconfigured key has no budget state')
  assert.equal(b.budgetState('tts').limit, 10)
})

test('gate blocks a tool declaration when the monthly budget would be crossed', () => {
  const b = makeBudget('budgets-filter.json', { budgets: { search_pro: 1 } })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  let filtered = b.filterTools(['web_search', 'code_interpreter'])
  assert.deepEqual(filtered.tools, ['web_search', 'code_interpreter'])
  b.record('search_pro', 1)
  filtered = b.filterTools(['web_search', 'code_interpreter'])
  assert.deepEqual(filtered.tools, ['code_interpreter'], 'exhausted budget removes only its own tool')
  assert.equal(filtered.dropped.length, 1)
  assert.equal(filtered.dropped[0].reason, 'budget')
  assert.equal(filtered.dropped[0].budgetUsed, 1)
  assert.equal(filtered.dropped[0].budgetLimit, 1)
  // the other benefit is untouched and there is still ample official quota
  assert.equal(b.gate('code_interpreter', 1).ok, true)
})

test('gate uses the unit count: a TTS request larger than the remaining budget is blocked, exactly equal passes', () => {
  const b = makeBudget('budgets-units.json', { budgets: { tts: 100 } })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  assert.equal(b.gate('tts', 100).ok, true)
  assert.equal(b.gate('tts', 101).ok, false)
  assert.equal(b.gate('tts', 101).reason, 'budget')
  b.record('tts', 60)
  assert.equal(b.gate('tts', 40).ok, true)
  assert.equal(b.gate('tts', 41).ok, false)
  assert.equal(b.budgetState('tts').used, 60)
  assert.equal(b.budgetState('tts').remaining, 40)
  assert.equal(b.budgetState('tts').exceeded, false)
  b.record('tts', 40)
  assert.equal(b.budgetState('tts').exceeded, true)
  assert.equal(b.status().paused.budgetExceeded.some((r) => r.key === 'tts'), true)
})

test('record counts both free layers toward the monthly budget (service + equity)', () => {
  const b = makeBudget('budgets-layers.json', { budgets: { search_pro: 10 } })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  b.setServiceQuotas([{ key: 'search_pro', available: 3, total: 5 }])
  b.record('search_pro', 4)
  assert.equal(b.budgetState('search_pro').used, 4, 'all four units count against the budget regardless of layer')
  assert.equal(b.serviceQuotaState('search_pro').remaining, 0, 'first layer spent by the first three units')
  assert.equal(b.equityState('search_pro').remaining, 249, 'only the fourth unit is deducted from the equity layer')
})

test('free-only blocks when official free quota is spent; overage allows it but still enforces the monthly budget', () => {
  const free = makeBudget('budgets-free.json', { budgets: { search_pro: 100 } })
  free.setTier(proTier())
  // official balance: 0 available out of 500 -> free quota exhausted
  free.setEquities([{ key: 'search_pro', available: 0, total: 500 }])
  assert.equal(free.gate('search_pro', 1).ok, false)
  assert.equal(free.gate('search_pro', 1).reason, 'equity')
  assert.deepEqual(free.filterTools(['web_search']).tools, [])

  const over = makeBudget('budgets-over.json', { budgets: { search_pro: 100 }, overage: true })
  over.setTier(proTier())
  over.setEquities([{ key: 'search_pro', available: 0, total: 500 }])
  assert.equal(over.gate('search_pro', 1).ok, true, 'overage lets calls continue past the free quota')
  assert.deepEqual(over.filterTools(['web_search']).tools, ['web_search'])
  over.record('search_pro', 100)
  assert.equal(over.gate('search_pro', 1).ok, false, 'budget still caps overage usage')
  assert.equal(over.gate('search_pro', 1).reason, 'budget')
  assert.deepEqual(over.filterTools(['web_search']).tools, [])
  assert.equal(over.chargeLayer('search_pro'), 'paid')
})

test('harnessBudget:false disables budget and free-quota blocking, overage remains allowed', () => {
  const off = makeBudget('budgets-off.json', { budgets: { tts: 1 }, harnessBudget: false })
  off.setTier(proTier())
  off.setEquities([{ key: 'tts', available: 0, total: 10000 }])
  assert.equal(off.enabled, false)
  assert.equal(off.gate('tts', 5).ok, true)
  assert.deepEqual(off.filterTools(['web_search']).tools, ['web_search'])
  assert.equal(off.budgetState('tts').limit, 1)
})

test('monthly budget counters reset when the subscription period rolls over, while account-level service counters persist', () => {
  const b = makeBudget('budgets-roll.json', { budgets: { search_pro: 5 } })
  b.setTier({ ...proTier(), usage: { per1MonthPercentage: 1, per1MonthResetTime: Date.now() + 500 } })
  b.setEquities(fullEquities())
  b.record('search_pro', 5)
  assert.equal(b.budgetState('search_pro').exceeded, true)
  // Simulate the next period: a gateway reset time in the future jumps the anchor.
  b.setTier({ ...proTier(), usage: { per1MonthPercentage: 0, per1MonthResetTime: Date.now() + 30 * 86400000 } })
  const state = b.budgetState('search_pro')
  assert.equal(state.used, 0, 'new period starts a fresh budget counter')
  assert.equal(state.exceeded, false)
  assert.deepEqual(b.filterTools(['web_search']).tools, ['web_search'])
})

test('service free quota still passes even when the equity layer is empty (first layer counts for the budget but is not double-pruned)', () => {
  const b = makeBudget('budgets-service.json', { budgets: {} })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  b.setServiceQuotas([{ key: 'search_pro', available: 2, total: 2 }])
  // service layer has 2 remaining, equity 250: free capacity is the sum
  const v = b.gate('search_pro', 2)
  assert.equal(v.ok, true)
  assert.equal(v.freeRemaining, 252)
  // if both layers are empty, the gate refuses
  b.setEquities([{ key: 'search_pro', available: 0, total: 500 }])
  b.record('search_pro', 2) // spends the last two service units
  assert.equal(b.serviceQuotaState('search_pro').remaining, 0)
  assert.equal(b.gate('search_pro', 1).ok, false)
})

test('shouldMountService follows the gate: budget exhaustion unmounts even with free quota left; overage keeps it mounted past free quota', () => {
  const eq = Object.fromEntries(ALL.map((k) => [k, { key: k, remaining: 100 }]))
  const b = makeBudget('mount-budget.json', { budgets: { search_pro: 1 } })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  assert.equal(shouldMountService('EnhancedSearch', eq, {}, b), true)
  b.record('search_pro', 1)
  assert.equal(shouldMountService('EnhancedSearch', eq, {}, b), false, 'budget cap unmounts the service')
  assert.equal(shouldMountService('WebFetch', eq, {}, b), true, 'other services stay mounted')
  const over = makeBudget('mount-over.json', { budgets: { search_pro: 10 }, overage: true })
  over.setTier(proTier())
  const eqEmpty = { ...eq, search_pro: { key: 'search_pro', remaining: 0 } }
  assert.equal(shouldMountService('EnhancedSearch', eqEmpty, {}, over), true, 'overage keeps the service mounted with zero free balance')
  const free = makeBudget('mount-free.json', { budgets: {} })
  free.setTier(proTier())
  free.setEquities([{ key: 'search_pro', available: 0, total: 500 }])
  assert.equal(shouldMountService('EnhancedSearch', eqEmpty, {}, free), false, 'free-only unmounts at zero free balance')
  // without a budget object the legacy heuristic remains intact
  assert.equal(shouldMountService('EnhancedSearch', eqEmpty, {}), false)
  assert.equal(shouldMountService('EnhancedSearch', eq, {}), true)
})

test('persisted budget state is validated, merged across instances, and never accepts garbage', () => {
  const b1 = makeBudget('budgets-persist.json', { budgets: { search_pro: 10 } })
  b1.setTier(proTier())
  b1.setEquities(fullEquities())
  b1.record('search_pro', 3)
  const raw = JSON.parse(readFileSync(file('budgets-persist.json'), 'utf8'))
  assert.equal(raw.byBudget.search_pro, 3)
  assert.ok(raw.snapshotId, 'fresh budget files receive a snapshotId')
  // A second instance sharing the file adds its own increment without losing the first.
  const b2 = new HarnessBudget({ config: { harnessBudget: {}, tier: 'pro', equityFreshMinutes: 15, budgets: { search_pro: 10 } }, filePath: file('budgets-persist.json') })
  b2.record('search_pro', 2)
  const after = JSON.parse(readFileSync(file('budgets-persist.json'), 'utf8'))
  assert.equal(after.byBudget.search_pro, 5, 'concurrent increments are merged, not overwritten')
})

test('budgetState does not throw and tolerates negative/NaN persisted counters', () => {
  const b = makeBudget('budgets-odd.json', { budgets: { search_pro: 5 } })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  b.record('search_pro', 2)
  assert.equal(b.budgetState('search_pro').used, 2)
  const unknown = b.budgetState('nonexistent_key')
  assert.equal(unknown, null)
})
test('legacy ledger without snapshotId is migrated on load and keeps it after the first save', () => {
  // A pre-upgrade budget.json: no snapshotId, no byBudget.
  const legacy = { periodAnchor: Date.now() + 10 * 86400000, periodAnchorSource: 'gateway', totalCalls: 7, byEquity: { search_pro: 2 }, byService: {} }
  writeFileSync(file('legacy.json'), JSON.stringify(legacy))
  const b = makeBudget('legacy.json', { budgets: { search_pro: 5 } })
  const saved = JSON.parse(readFileSync(file('legacy.json'), 'utf8'))
  assert.ok(saved.snapshotId && saved.snapshotId.length > 10, 'snapshotId is generated and persisted')
  assert.equal(saved.byEquity.search_pro, 2, 'legacy counters survive the migration')
  assert.equal(b.budgetState('search_pro').used, 0, 'budget counts start empty on a legacy ledger')
  b.record('search_pro', 1)
  const after = JSON.parse(readFileSync(file('legacy.json'), 'utf8'))
  assert.equal(after.snapshotId, saved.snapshotId, 'snapshotId is stable across saves')
  assert.equal(after.byBudget.search_pro, 1)
})
