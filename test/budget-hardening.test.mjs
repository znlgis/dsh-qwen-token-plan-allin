/**
 * Regression tests for the quota/budget ledger, gateway response/auth guards,
 * console-auth OAuth/AK-SK handling and MCP gate hardening.
 * Offline: no network; every HarnessBudget gets an explicit throwaway filePath.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

import { HarnessBudget } from '../lib/budget.js'
import { BUILTIN_TIER_QUOTA, fetchTierInfo, isAuthExpiredError } from '../lib/gateway.js'
import { QwenConsoleAuth, loadOAuthSession, saveOAuthSession } from '../lib/console-auth.js'
import { registerEquityMcp, normalizeMcpMode, equityUnitsForDispatch, asrSecondsFromResult } from '../lib/mcp-equity.js'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-hardening-home-'))

const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-budget-hardening-'))
let seq = 0
const file = (name) => path.join(home, String(seq++) + '-' + name)
const makeLogger = () => {
  const warnings = []
  return { warnings, warn: (m) => warnings.push(String(m instanceof Error ? m.message : m)), info() {}, debug() {}, error() {} }
}
const ALL = ['search_pro', 'vertical_search', 'webfetch', 'code_interpreter', 'tts', 'asr', 'image_generation']
const fullEquities = () => ALL.map((key) => ({
  key,
  available: key === 'tts' ? 5000 : (key === 'asr' ? 9000 : (key === 'image_generation' ? 25 : 250)),
  total: key === 'tts' ? 10000 : (key === 'asr' ? 18000 : (key === 'image_generation' ? 50 : 500)),
}))
const proTier = ({ reset = Date.now() + 10 * 86400000, fetchedAt = Date.now(), used = 100, total = 200000 } = {}) => ({
  specCode: 'pro',
  quota: { pro: { monthly: 200000, five_hour: 12000 } },
  usage: {
    per1MonthPercentage: 0.01,
    per1MonthResetTime: reset,
    per1MonthUsedCredits: used,
    per1MonthTotalCredits: total,
    promoUsedCredits: 0,
    promoTotalCredits: 0,
  },
  subscription: { remainingDays: 10 },
  fetchedAt,
})
const baseConfig = (extra = {}) => ({ harnessBudget: {}, tier: 'pro', equityFreshMinutes: 15, budgets: {}, ...extra })

test('a non-object JSON ledger is treated as corrupt and restored from .bak', () => {
  const target = file('null-ledger.json')
  const ts = Date.now() + 10 * 86400000
  writeFileSync(target, 'null')
  writeFileSync(target + '.bak', JSON.stringify({
    snapshotId: 'bak-gen', periodAnchor: ts, periodAnchorSource: 'gateway',
    tier: { specCode: 'pro', monthlyCredits: 200000, fiveHourCredits: 12000, resetTime: ts, source: 'gateway', fetchedAt: Date.now() },
    totalCalls: 7, byEquity: { search_pro: 7 }, byService: {}, byBudget: { search_pro: 7 },
  }))
  const logger = makeLogger()
  const b = new HarnessBudget({ config: baseConfig({ budgets: { search_pro: 20 } }), filePath: target, logger })
  assert.equal(b.status().usage.totalCalls, 7, 'counts must come from the backup, not be zeroed')
  assert.equal(b.equityState('search_pro').used, 7)
  assert.equal(b.budgetState('search_pro').used, 7)
  assert.ok(readdirSync(home).some((n) => n.startsWith(path.basename(target) + '.corrupt-')), 'the corrupt main file is quarantined')
  assert.ok(logger.warnings.some((w) => w.includes('已从备份')), 'a warning explains the recovery: ' + logger.warnings.join(' | '))
  // The next write rebuilds a valid ledger with the recovered counts plus the new call.
  b.record('search_pro', 1)
  const saved = JSON.parse(readFileSync(target, 'utf8'))
  assert.equal(saved.byEquity.search_pro, 8)
  assert.equal(saved.byBudget.search_pro, 8)
})

test('scalar / array ledgers with no backup are quarantined with a warning instead of silently resetting counts', () => {
  for (const [i, raw] of ['[]', '42', '"oops"'].entries()) {
    const target = file('scalar-' + i + '.json')
    writeFileSync(target, raw)
    const logger = makeLogger()
    const b = new HarnessBudget({ config: baseConfig(), filePath: target, logger })
    assert.equal(b.status().usage.totalCalls, 0)
    assert.ok(logger.warnings.some((w) => w.includes('损坏') && w.includes('计数丢失')), 'expected corruption warning for ' + raw + ': ' + logger.warnings.join(' | '))
    assert.ok(readdirSync(home).some((n) => n.startsWith(path.basename(target) + '.corrupt-')), 'quarantined ' + raw)
    // Constructor rewrites a valid envelope so the next start is clean.
    assert.equal(typeof JSON.parse(readFileSync(target, 'utf8')), 'object')
  }
})

test('a corrupt main ledger discovered during save is quarantined and merged from .bak', () => {
  const target = file('save-corrupt.json')
  const logger = makeLogger()
  const b = new HarnessBudget({ config: baseConfig({ budgets: { search_pro: 20 } }), filePath: target, logger })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  b.record('search_pro', 2) // main = 2
  b.record('search_pro', 3) // main = 5, .bak = 2
  writeFileSync(target, 'null')
  b.record('search_pro', 4) // memory = 9, base = 5, backup baseline = 2
  const saved = JSON.parse(readFileSync(target, 'utf8'))
  assert.equal(saved.byEquity.search_pro, 9, 'this instance history is preserved')
  assert.equal(saved.byBudget.search_pro, 9)
  assert.ok(saved.tier && Array.isArray(saved.equities), 'snapshot fields survive the backup-based merge')
  assert.ok(readdirSync(home).some((n) => n.startsWith(path.basename(target) + '.corrupt-')))
  assert.ok(logger.warnings.some((w) => w.includes('落盘前读取预算状态失败')), 'warns about the corrupt read')
  assert.ok(logger.warnings.some((w) => w.includes('落盘改用备份')), 'warns that the backup was used')
})

test('legacy ledger service free quota fields are ignored on load, never reach status or the gate, and are dropped on save', () => {
  const target = file('legacy-service-rows.json')
  const ts = Date.now() + 10 * 86400000
  const legacy = {
    snapshotId: 'legacy-gen', periodAnchor: ts, periodAnchorSource: 'gateway',
    tier: { specCode: 'pro', monthlyCredits: 200000, fiveHourCredits: 12000, resetTime: ts, source: 'gateway', fetchedAt: Date.now() },
    totalCalls: 1, byEquity: {}, byService: { search_pro: 9 },
    equities: [{ key: 'search_pro', unit: '次', available: 0, total: 500 }], equitiesFetchedAt: Date.now(), equityUsedAtFetch: {},
    serviceQuotas: [{ key: 'search_pro', unit: '次', available: 10, total: 10, expiresAt: Date.now() + 3600_000 }],
    serviceQuotasFetchedAt: Date.now(), serviceQuotaUsedAtFetch: {},
    byBudget: {},
  }
  writeFileSync(target, JSON.stringify(legacy))
  const b = new HarnessBudget({ config: baseConfig({ budgets: { search_pro: 20 } }), filePath: target })
  b.setTier(proTier())
  const status = b.status()
  assert.equal('serviceQuotas' in status, false, 'status exposes no service free quota rows')
  assert.equal('serviceQuotasFresh' in status, false)
  assert.equal(typeof b.serviceQuotaState, 'undefined')
  // The equity layer is exhausted: the old service snapshot must not keep the gate open.
  const gate = b.gate('search_pro', 1)
  assert.equal(gate.ok, false)
  assert.equal(gate.reason, 'equity')
  assert.equal(gate.serviceRemaining, undefined)
  assert.equal(gate.freeRemaining, 0)
  b.record('search_pro', 1)
  const disk = JSON.parse(readFileSync(target, 'utf8'))
  assert.equal('serviceQuotas' in disk, false, 'legacy service snapshot is dropped on save')
  assert.equal('byService' in disk, false, 'legacy service counter is dropped on save')
  assert.equal(disk.byEquity.search_pro, 1)
})

test('prototype-named tool types and ledger keys never pollute counters', () => {
  const target = file('proto-ledger.json')
  const ts = Date.now() + 10 * 86400000
  writeFileSync(target, '{"snapshotId":"gen-1","periodAnchor":' + ts + ',"periodAnchorSource":"gateway","totalCalls":0,'
    + '"byEquity":{"__proto__":5,"constructor":2,"search_pro":1},"byService":{},"byBudget":{"constructor":4}}')
  const b = new HarnessBudget({ config: baseConfig({ budgets: { search_pro: 20 } }), filePath: target })
  b.setTier(proTier())
  b.setEquities(fullEquities())
  assert.equal(b.record('__proto__', 1), null)
  assert.equal(b.record('constructor', 2), null)
  assert.equal(b.record('toString', 1), null)
  b.record('search_pro', 2)
  const disk = JSON.parse(readFileSync(target, 'utf8'))
  assert.deepEqual(Object.keys(disk.byEquity).sort(), ['search_pro'], 'reserved/prototype keys must not land in byEquity')
  assert.equal(disk.byEquity.search_pro, 3)
  assert.deepEqual(Object.keys(disk.byBudget).sort(), ['search_pro'], 'reserved/prototype keys must not land in byBudget')
  assert.equal(disk.byBudget.search_pro, 2)
  assert.equal(Object.prototype.search_pro, undefined)
  assert.equal(({}).constructor, Object)
  assert.equal(b.equityState('__proto__'), null)
})

test('an old-generation instance keeps appending counts without resurrecting cleared snapshots', async () => {
  const target = file('generation.json')
  const cfg = baseConfig()
  const a = new HarnessBudget({ config: cfg, filePath: target })
  a.setTier(proTier())
  a.setEquities(fullEquities())
  const b = new HarnessBudget({ config: cfg, filePath: target })
  await b.clearRemoteSnapshots()
  b.setEquities([{ key: 'search_pro', available: 111, total: 500 }])
  a.record('search_pro', 1)
  a.setEquities([{ key: 'search_pro', available: 222, total: 500 }])
  const disk = JSON.parse(readFileSync(target, 'utf8'))
  assert.equal(disk.equities.find((r) => r.key === 'search_pro').available, 111, 'the new-generation snapshot is preserved')
  assert.equal(disk.byEquity.search_pro, 1, 'the old-generation call is still counted')
})

test('setTierFallback does not clobber a freshly fetched gateway tier', () => {
  const target = file('fallback-fresh.json')
  const b = new HarnessBudget({ config: baseConfig({ tier: 'auto' }), filePath: target })
  b.setTier(proTier())
  const before = b.status().tier
  assert.equal(before.source, 'gateway')
  // Simulate the gateway write not having reached disk yet (e.g. previous save failed).
  for (const p of [target, target + '.bak']) { try { unlinkSync(p) } catch { /* absent */ } }
  b.setTierFallback('gateway temporarily unreachable')
  const tier = b.status().tier
  assert.equal(tier.source, 'gateway', 'fresh gateway snapshot must win over fallback')
  assert.equal(tier.fetchedAt, before.fetchedAt)
  assert.equal(tier.usedCredits, 100)
  // A stale gateway snapshot (>15 min) is still replaceable by the fallback.
  const staleTarget = file('fallback-stale.json')
  const c = new HarnessBudget({ config: baseConfig({ tier: 'pro' }), filePath: staleTarget })
  c.setTier(proTier({ fetchedAt: Date.now() - 20 * 60_000 }))
  c.setTierFallback('gateway temporarily unreachable')
  assert.equal(c.status().tier.source, 'config')
  assert.match(String(c.status().tier.fallbackReason), /unreachable/)
})

test('a fresh console equity snapshot is persisted even when another instance already rolled the period', () => {
  const target = file('disk-newer.json')
  const cfg = baseConfig()
  const a = new HarnessBudget({ config: cfg, filePath: target })
  a.setTier(proTier({ reset: Date.now() + 10 * 86400000 }))
  const b = new HarnessBudget({ config: cfg, filePath: target })
  b.setTier(proTier({ reset: Date.now() + 35 * 86400000 }))
  let disk = JSON.parse(readFileSync(target, 'utf8'))
  assert.ok(disk.periodAnchor > Date.now() + 30 * 86400000, 'disk rolled to the next period')
  a.record('search_pro', 2) // a call made after the disk rolled: counts as new-period usage
  const fresh = fullEquities().map((row) => (row.key === 'search_pro' ? { ...row, available: 123 } : row))
  a.setEquities(fresh)
  disk = JSON.parse(readFileSync(target, 'utf8'))
  const row = disk.equities && disk.equities.find((r) => r.key === 'search_pro')
  assert.ok(row, 'fresh equities snapshot must be written, not dropped in favour of the disk empty snapshot')
  assert.equal(row.available, 123)
  assert.ok(disk.equitiesFetchedAt > 0)
  assert.equal(disk.byEquity.search_pro, 2)
  assert.equal(disk.equityUsedAtFetch.search_pro, 2, 'fetch baseline aligns to merged counters')
  assert.equal(a.equityState('search_pro').source, 'official')
  assert.equal(a.equityState('search_pro').remaining, 123, 'the post-fetch usage must not be double-subtracted')
})

test('gateway NotLogined in the capitalised Code field triggers AUTH_EXPIRED', async () => {
  const fetchImpl = async () => ({ ok: true, status: 200, async text() { return JSON.stringify({ code: '200', data: { Code: 'NotLogined', Message: 'not login' } }) } })
  let caught
  try {
    await fetchTierInfo({ token: 't', fetchImpl })
  } catch (error) {
    caught = error
  }
  assert.ok(caught, 'fetchTierInfo must reject on NotLogined')
  assert.equal(caught.kind, 'AUTH_EXPIRED')
  assert.equal(caught.apiCode, 'NotLogined')
  assert.equal(isAuthExpiredError(caught), true)
})

test('fetchTierInfo ignores a non-object quota payload and trims specCode / remainingDays', async () => {
  const fetchImpl = async (url) => {
    const api = new URL(String(url)).searchParams.get('api') || ''
    const ok = (payload) => ({ ok: true, status: 200, async text() { return JSON.stringify({ data: { DataV2: { data: payload } } }) } })
    if (api.endsWith('/usage')) return ok({ success: true, code: 'SUCCESS', data: { per1MonthPercentage: 0.01, per1MonthResetTime: Date.now() + 86400000 } })
    if (api.endsWith('/quota-config')) return ok({ success: true, code: 'SUCCESS', data: ['not', 'an', 'object'] })
    if (api.endsWith('/subscription')) return ok({ success: true, code: 'SUCCESS', data: { specCode: '  pro  ', remainingDays: '   ' } })
    throw new Error('unexpected ' + api)
  }
  const info = await fetchTierInfo({ token: 't', fetchImpl })
  assert.equal(info.specCode, 'pro')
  assert.deepEqual(info.quota, BUILTIN_TIER_QUOTA)
  assert.equal('remainingDays' in info.subscription, false)
  assert.equal(info.partial, false)
})

test('normalizeMcpMode accepts case-insensitive keywords and service names; unknown values stay off', () => {
  assert.deepEqual(normalizeMcpMode('AUTO'), { mode: 'auto' })
  assert.deepEqual(normalizeMcpMode(' Off '), { mode: 'off' })
  assert.deepEqual(normalizeMcpMode('enhancedsearch, WebFetch'), { mode: 'list', services: ['EnhancedSearch', 'WebFetch'] })
  assert.deepEqual(normalizeMcpMode('unknown'), { mode: 'off' })
  assert.deepEqual(normalizeMcpMode(['vidEoGenerate']), { mode: 'list', services: ['VideoGenerate'] })
  assert.equal(equityUnitsForDispatch('tts', { text: '12345' }), 5)
  assert.equal(equityUnitsForDispatch('image_generation', { n: 99 }), 4)
  assert.equal(asrSecondsFromResult({ structuredContent: { results: ['你好世界'] } }), 1)
  assert.equal(asrSecondsFromResult({ structuredContent: { duration_ms: 1500 } }), 2)
})

function setupMcp(budget, options = {}, extraTools = null) {
  const registered = new Map()
  const guards = []
  const manager = {
    list: () => [...registered.keys()].map((name) => ({ name, status: { state: 'connected' } })),
    register: (name) => { registered.set(name, true); return () => { registered.delete(name) } },
  }
  const toolsSvc = { guard(fn) { guards.push(fn); return () => {} }, ...(extraTools || {}) }
  const ctx = {
    get: (key) => {
      if (key === 'mcpManager') return manager
      if (key === 'tools') return toolsSvc
      if (key === 'credentials') return { resolve: async () => ({ value: 'sk-ws-test-key' }) }
      return undefined
    },
    on() { return () => {} },
  }
  const mcp = registerEquityMcp(ctx, { mode: 'auto', budget, apiKeyEnv: 'BAILIAN_PAYG_API_KEY', pluginName: 'test', ...options })
  return { mcp, registered, guards, toolsSvc }
}

test('MCP guard blocks dispatch when allowedProviders is set but providerOfExec is missing', async () => {
  const budget = new HarnessBudget({ config: baseConfig({ budgets: { search_pro: 100 } }), filePath: file('guard-failclosed.json') })
  budget.setTier(proTier())
  budget.setEquities(fullEquities())
  const { mcp, registered, guards } = setupMcp(budget, { allowedProviders: ['qwen-token-plan-allin'] })
  await mcp.rearm()
  assert.equal(registered.has('EnhancedSearch'), true)
  assert.equal(guards.length, 1)
  const blocked = guards[0]({ tool: { name: 'mcp__EnhancedSearch__search' }, arguments: { query: 'x' }, callId: 'c1' })
  assert.ok(blocked && /仅限千问/.test(blocked.reason), 'must fail closed: ' + JSON.stringify(blocked))
  assert.equal(budget.budgetState('search_pro').used, 0, 'blocked calls are not recorded or executed')
  mcp.dispose()

  const budget2 = new HarnessBudget({ config: baseConfig({ budgets: { search_pro: 100 } }), filePath: file('guard-allowed.json') })
  budget2.setTier(proTier())
  budget2.setEquities(fullEquities())
  const allowed = setupMcp(budget2, { allowedProviders: ['qwen-token-plan-allin'], providerOfExec: () => 'qwen-token-plan-allin' })
  await allowed.mcp.rearm()
  assert.equal(allowed.guards[0]({ tool: { name: 'mcp__EnhancedSearch__search' }, arguments: { query: 'x' } }), undefined)
  assert.equal(budget2.budgetState('search_pro').used, 1)
  allowed.mcp.dispose()
})

test('callTool enforces the monthly budget with the real dispatch units before executing', async () => {
  const budget = new HarnessBudget({ config: baseConfig({ budgets: { tts: 5 } }), filePath: file('calltool-budget.json') })
  budget.setTier(proTier())
  budget.setEquities(fullEquities())
  const executed = []
  const def = {
    name: 'mcp__TextGenerateSpeech__tts',
    description: 'tts',
    parameters: { type: 'object', properties: { text: { type: 'string' } } },
    execute: async (args) => { executed.push(args); return { content: [{ type: 'text', text: 'ok' }] } },
  }
  const { mcp } = setupMcp(budget, {}, { visible: () => new Map([[def.name, def]]) })
  await mcp.rearm()
  const pick = (candidates, defs) => {
    const i = candidates.findIndex((c) => /tts/i.test(c.name))
    return { rawName: candidates[i].name, definition: defs[i] }
  }
  await assert.rejects(
    () => mcp.callTool('TextGenerateSpeech', { agent: { id: 'a' } }, pick, () => ({ text: '01234567890' })),
    /月度预算不足（tts）.*本次需要 11/,
  )
  assert.equal(executed.length, 0, 'no upstream call is made when the budget blocks')
  const ok = await mcp.callTool('TextGenerateSpeech', { agent: { id: 'a' } }, pick, () => ({ text: '12345' }))
  assert.equal(ok.tool, 'tts')
  assert.equal(executed.length, 1)
  assert.deepEqual(executed[0], { text: '12345' })
  mcp.dispose()
})

test('MCP registration resolves manager/credentials through direct ctx properties as a fallback', async () => {
  const budget = new HarnessBudget({ config: baseConfig(), filePath: file('ctx-fallback.json') })
  budget.setTier(proTier())
  budget.setEquities(fullEquities())
  const registered = []
  const ctx = {
    mcpManager: {
      list: () => registered.map((name) => ({ name, status: { state: 'connected' } })),
      register: (name) => { registered.push(name); return () => { const i = registered.indexOf(name); if (i >= 0) registered.splice(i, 1) } },
    },
    credentials: { resolve: async () => ({ value: 'sk-ws-direct-property' }) },
    on: () => () => {},
  }
  const mcp = registerEquityMcp(ctx, { mode: 'auto', budget, apiKeyEnv: 'BAILIAN_PAYG_API_KEY', pluginName: 'test' })
  await mcp.rearm()
  assert.equal(mcp.status().keyPresent, true)
  assert.equal(registered.includes('EnhancedSearch'), true)
  mcp.dispose()
  assert.deepEqual(registered, [])
})

const CLEAN_ENV = {
  ALIBABA_CLOUD_ACCESS_KEY_ID: undefined,
  ALIBABA_CLOUD_ACCESS_KEY_SECRET: undefined,
  BAILIAN_ACCESS_KEY_ID: undefined,
  BAILIAN_ACCESS_KEY_SECRET: undefined,
}
async function withEnv(overrides, fn) {
  const saved = {}
  for (const [k, v] of Object.entries(overrides)) {
    saved[k] = process.env[k]
    if (v === undefined) delete process.env[k]
    else process.env[k] = v
  }
  try {
    return await fn()
  } finally {
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
    }
  }
}
const quietLogger = { warn() {}, info() {}, debug() {}, error() {} }

test('an invalid_grant from a stale refresh token does not delete a newer rotated OAuth session', async () => {
  const store = file('oauth-store.json')
  saveOAuthSession('domestic', {
    accessToken: 'old-access', accessTokenExpiresAt: Date.now() - 60_000, refreshToken: 'r1', cliTokenFetchedAt: 0,
    sts: { accessKeyId: 'a', accessKeySecret: 'b', securityToken: 'c', expiresAt: Date.now() - 60_000 },
  }, store)
  let tokenCalls = 0
  const fetchImpl = async (url) => {
    if (String(url).endsWith('/v1/token')) {
      tokenCalls += 1
      // Another process rotated the session while this refresh was in flight.
      saveOAuthSession('domestic', {
        accessToken: 'new-access', accessTokenExpiresAt: Date.now() + 3600_000, refreshToken: 'r2',
        cliAccessToken: 'new-cli-token', cliTokenFetchedAt: Date.now(),
      }, store)
      return { ok: false, status: 400, async text() { return JSON.stringify({ error: 'invalid_grant', error_description: 'refresh token already rotated' }) } }
    }
    throw new Error('unexpected fetch ' + url)
  }
  await withEnv(CLEAN_ENV, async () => {
    const auth = new QwenConsoleAuth({ ctx: null, fetchImpl, storeFile: store, preferOAuth: true, logger: quietLogger })
    const session = await auth.resolveCliSession()
    assert.ok(session, 'the freshly rotated session is still usable')
    assert.equal(session.token, 'new-cli-token')
    assert.equal(session.source, 'oauth')
    assert.equal(loadOAuthSession('domestic', store)?.refreshToken, 'r2', 'rotated refresh token must survive the stale invalid_grant')
    assert.equal(tokenCalls, 1)
  })
})

test('a genuinely expired OAuth grant is still cleared from the store', async () => {
  const store = file('oauth-expired.json')
  saveOAuthSession('domestic', { accessToken: 'old', accessTokenExpiresAt: Date.now() - 60_000, refreshToken: 'r1', cliTokenFetchedAt: 0 }, store)
  const fetchImpl = async () => ({ ok: false, status: 400, async text() { return JSON.stringify({ error: 'invalid_grant' }) } })
  await withEnv(CLEAN_ENV, async () => {
    const auth = new QwenConsoleAuth({ ctx: null, fetchImpl, storeFile: store, preferOAuth: true, logger: quietLogger })
    const result = await auth.resolveCliSession()
    assert.equal(result, null)
    assert.equal(loadOAuthSession('domestic', store), null)
  })
})

test('static AK/SK cli-token cache follows secret rotation and is cleared on dispose', async () => {
  const store = file('oauth-unused.json')
  let exchanges = 0
  const fetchImpl = async (url) => {
    if (String(url).includes('generateAccessToken')) {
      exchanges += 1
      const n = exchanges
      return { ok: true, status: 200, async text() { return JSON.stringify({ cliAccessToken: 'cli-' + n }) } }
    }
    throw new Error('unexpected fetch ' + url)
  }
  await withEnv({ ...CLEAN_ENV, ALIBABA_CLOUD_ACCESS_KEY_ID: 'AK-test', ALIBABA_CLOUD_ACCESS_KEY_SECRET: 'SK-one' }, async () => {
    const auth = new QwenConsoleAuth({
      ctx: null, fetchImpl, storeFile: store,
      accessKeyIdEnv: 'ALIBABA_CLOUD_ACCESS_KEY_ID', accessKeySecretEnv: 'ALIBABA_CLOUD_ACCESS_KEY_SECRET',
      logger: quietLogger,
    })
    const first = await auth.resolveCliSession()
    assert.equal(first.source, 'aksk')
    assert.equal(first.token, 'cli-1')
    const cached = await auth.resolveCliSession()
    assert.equal(cached.token, 'cli-1', 'same AK/SK reuses the cached cli token')
    assert.equal(exchanges, 1)
    process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = 'SK-two'
    const rotated = await auth.resolveCliSession()
    assert.equal(rotated.token, 'cli-2', 'a rotated SK must not reuse the old token')
    assert.equal(exchanges, 2)
    auth.dispose()
    const afterDispose = await auth.resolveCliSession()
    assert.equal(afterDispose.token, 'cli-3')
    assert.equal(exchanges, 3)
  })
})

test('OAuth PKCE loopback callback still completes and rejects a mismatched state', async () => {
  const store = file('oauth-flow.json')
  let cliCalls = 0
  const fetchImpl = async (url) => {
    const u = String(url)
    if (u === 'https://oauth.aliyun.com/v1/token') {
      return { ok: true, status: 200, async text() { return JSON.stringify({ access_token: 'at-1', refresh_token: 'rt-1', expires_in: 3600 }) } }
    }
    if (u === 'https://oauth.aliyun.com/v1/exchange') {
      return { ok: true, status: 200, async text() { return JSON.stringify({ AccessKeyId: 'sts-ak', AccessKeySecret: 'sts-sk', SecurityToken: 'sts-tok', Expiration: new Date(Date.now() + 3600_000).toISOString() }) } }
    }
    if (u.includes('generateAccessToken')) {
      cliCalls += 1
      return { ok: true, status: 200, async text() { return JSON.stringify({ cliAccessToken: 'cli-flow-token' }) } }
    }
    throw new Error('unexpected ' + u)
  }
  const auth = new QwenConsoleAuth({ ctx: null, fetchImpl, storeFile: store, preferOAuth: true, logger: quietLogger })
  try {
    const started = await auth.start({ openBrowser: false })
    assert.equal(started.ok, true)
    assert.equal(started.state, 'waiting')
    const authUrl = new URL(started.authorizeUrl)
    assert.equal(authUrl.searchParams.get('code_challenge_method'), 'S256')
    assert.ok(authUrl.searchParams.get('code_challenge'))
    const redirect = new URL(authUrl.searchParams.get('redirect_uri'))
    assert.equal(redirect.hostname, '127.0.0.1')
    const bad = await fetch(redirect.href + '?code=abc&state=wrong')
    assert.equal(bad.status, 400)
    assert.equal(auth.state().state, 'waiting', 'a wrong state must not consume the pending login')
    const ok = await fetch(redirect.href + '?code=the-code&state=' + encodeURIComponent(authUrl.searchParams.get('state')))
    assert.equal(ok.status, 200)
    assert.match(await ok.text(), /授权成功/)
    const session = loadOAuthSession('domestic', store)
    assert.equal(session?.refreshToken, 'rt-1')
    assert.equal(session?.cliAccessToken, 'cli-flow-token')
    assert.equal(cliCalls, 1)
    const resolved = await auth.resolveCliSession()
    assert.equal(resolved?.token, 'cli-flow-token')
  } finally {
    auth.dispose()
  }
})
