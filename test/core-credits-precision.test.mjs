/**
 * Credits precision and refresh wiring:
 *  - fetchTierInfo keeps the gateway's exact per1MonthUsedCredits / per1MonthTotalCredits
 *    (and promo fields) instead of only a rounded percentage;
 *  - HarnessBudget.setTier stores those fields and derives a precise percentage;
 *  - GET /status computes two-decimal used/remaining from the exact values (no integer
 *    rounding from a 0.1%-precision percentage);
 *  - POST /refresh re-queries the gateway and a small usage change shows up immediately;
 *  - old ledgers without the exact fields fall back gracefully, and logout clears them.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-credits-precision-'))

const { fetchTierInfo } = await import('../lib/gateway.js')
const { HarnessBudget } = await import('../lib/budget.js')
const { apply } = await import('../lib/app.js')
const { ROUTE_PREFIX } = await import('../lib/config.js')

const API_PREFIX = 'zeldaHttp.apikeyMgr./tokenplan/personal/api/v2'
const QUOTA = { pro: { five_hour: 12000, monthly: 200000 }, standard: { five_hour: 3000, monthly: 80000 }, addon_quota: { extrabundle: 20000 } }
const SUB = { specCode: 'pro', remainingDays: 365, startTime: 1798514390000, endTime: 1830096000000, status: 'VALID' }
const usageWith = (used, extra = {}) => ({ per1MonthPercentage: used / 200000, per1MonthUsedCredits: used, per1MonthTotalCredits: 200000, promoUsedCredits: 0, promoTotalCredits: 0, per1MonthResetTime: Date.now() + 20 * 86400000, ...extra })

function gwResponse(payload) {
  return { ok: true, status: 200, async text() { return JSON.stringify({ data: { DataV2: { data: payload } } }) } }
}
function makeGatewayFetch({ usage, quota = QUOTA, subscription = SUB }) {
  const calls = []
  const fetchImpl = async (url) => {
    const u = String(url)
    calls.push(u)
    const api = (() => { try { return new URL(u).searchParams.get('api') || u } catch { return u } })()
    if (api.endsWith('/usage')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: usage })
    if (api.endsWith('/quota-config')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: quota })
    if (api.endsWith('/subscription')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: subscription })
    if (api.includes('queryTokenPlanEquityInfo')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: { tokenPlanEquityInfos: [] } })
    if (api.includes('ListBailianFreetier')) return { ok: false, status: 400, async text() { return JSON.stringify({ data: { errorCode: 'Bad Request' } }) } }
    return { ok: false, status: 404, async text() { return 'not found' } }
  }
  return { fetchImpl, calls }
}

test('fetchTierInfo preserves exact credit fields and promo fields', async () => {
  const { fetchImpl } = makeGatewayFetch({ usage: usageWith(1940.326982) })
  const info = await fetchTierInfo({ token: 't', fetchImpl })
  assert.equal(info.specCode, 'pro')
  assert.equal(info.usage.per1MonthUsedCredits, 1940.326982)
  assert.equal(info.usage.per1MonthTotalCredits, 200000)
  assert.equal(info.usage.promoUsedCredits, 0)
  assert.equal(info.usage.promoTotalCredits, 0)
  assert.ok(Math.abs(info.usage.per1MonthPercentage - 0.00970163491) < 1e-12, 'raw percentage ratio kept')
})

test('fetchTierInfo omits exact fields when the gateway does not return them', async () => {
  const { fetchImpl } = makeGatewayFetch({
    usage: { per1MonthPercentage: 0.01, per1MonthResetTime: Date.now() + 86400000 },
  })
  const info = await fetchTierInfo({ token: 't', fetchImpl })
  assert.equal('per1MonthUsedCredits' in info.usage, false)
  assert.equal('per1MonthTotalCredits' in info.usage, false)
  assert.equal(info.usage.per1MonthPercentage, 0.01)
})

test('setTier stores exact credits and a precise percentage, and a small change is visible', () => {
  const file = path.join(process.env.DSH_HOME, 'qwen-token-plan-allin', 'credits-ledger.json')
  const b = new HarnessBudget({ config: { tier: 'pro', overage: false, budgets: {}, harnessBudget: {} }, filePath: file })
  const mk = (used) => ({
    specCode: 'pro', quota: { pro: { monthly: 200000, five_hour: 12000 } },
    usage: { per1MonthPercentage: used / 200000, per1MonthUsedCredits: used, per1MonthTotalCredits: 200000, promoUsedCredits: 0, promoTotalCredits: 0, per1MonthResetTime: 1801192790000 },
    subscription: { remainingDays: 365 }, fetchedAt: Date.now(),
  })
  b.setTier(mk(1940.326982))
  let tier = b.status().tier
  assert.equal(tier.usedCredits, 1940.326982)
  assert.equal(tier.totalCredits, 200000)
  assert.equal(tier.planUsagePercent, 0.970163)
  assert.equal(tier.promoTotalCredits, 0)
  // A few more Credits were consumed: the stored numbers must move, not stay on 2,000.
  b.setTier(mk(2005.5))
  tier = b.status().tier
  assert.equal(tier.usedCredits, 2005.5)
  assert.equal(tier.planUsagePercent, 1.00275)
  const disk = JSON.parse(readFileSync(file, 'utf8'))
  assert.equal(disk.tier.usedCredits, 2005.5)
  assert.equal(disk.tier.totalCredits, 200000)
})

test('setTierFallback keeps the last exact Credits for the same plan; clearRemoteSnapshots drops them', () => {
  const file = path.join(process.env.DSH_HOME, 'qwen-token-plan-allin', 'credits-fallback.json')
  const b = new HarnessBudget({ config: { tier: 'pro', overage: false, budgets: {}, harnessBudget: {} }, filePath: file })
  b.setTier({
    specCode: 'pro', quota: { pro: { monthly: 200000, five_hour: 12000 } },
    usage: { per1MonthPercentage: 0.0105, per1MonthUsedCredits: 2110.962454, per1MonthTotalCredits: 200000, promoUsedCredits: 0, promoTotalCredits: 0, per1MonthResetTime: Date.now() + 86400000 },
    subscription: { remainingDays: 10 }, fetchedAt: Date.now() - 20 * 60_000,
  })
  b.setTierFallback('gateway temporarily unreachable')
  let tier = b.status().tier
  assert.equal(tier.source, 'config')
  assert.equal(tier.usedCredits, 2110.962454, 'exact used credits preserved for same plan')
  assert.equal(tier.totalCredits, 200000)
  b.clearRemoteSnapshots()
  tier = b.status().tier
  assert.equal(tier.usedCredits, undefined, 'logout clears exact used credits')
  assert.equal(tier.totalCredits, undefined, 'logout clears exact total credits')
  assert.equal(tier.planUsagePercent, undefined)
})

function makeCtx() {
  const state = { routes: [], disposers: [] }
  const ctx = {
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    fiber: { entry: { id: 'qwen-token-plan-allin', options: { id: 'qwen-token-plan-allin' } } },
    llm: { registerAdapter() { return () => {}; }, listProviders: () => [] },
    tools: { register() { return () => {}; } },
    on() { return () => {}; },
    emit() {},
    effect(fn) { const d = fn(); if (typeof d === 'function') state.disposers.push(d); return d; },
    get(key) { if (key === 'credentials') return undefined; if (key === 'webServer') return state.webServer; return undefined; },
    inject(deps, cb) { if (deps.includes('webServer')) cb(ctx); },
  }
  state.webServer = { register(route) { state.routes.push(route); return () => {}; } }
  return { ctx, state }
}
async function call(handler, method, sub, body) {
  const res = { status: 0, headers: {}, body: '', writeHead(s, h) { this.status = s; Object.assign(this.headers, h); }, end(b) { this.body = String(b ?? ''); } }
  const req = { method, url: ROUTE_PREFIX + sub, headers: { host: '127.0.0.1:3000' }, async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)); } }
  await handler(req, res)
  return { status: res.status, json: JSON.parse(res.body) }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

test('legacy ledger without exact fields still reports estimated integer Credits', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-credits-legacy-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const dir = path.join(home, 'qwen-token-plan-allin')
    mkdirSync(dir, { recursive: true })
    writeFileSync(path.join(dir, 'budget.json'), JSON.stringify({
      periodAnchor: Date.now() + 10 * 86400000, periodAnchorSource: 'gateway',
      tier: { specCode: 'pro', monthlyCredits: 200000, fiveHourCredits: 12000, planUsagePercent: 1, resetTime: Date.now() + 10 * 86400000, source: 'gateway', fetchedAt: Date.now() },
    }))
    const { ctx, state } = makeCtx()
    apply(ctx, { plan: 'personal-pro', consoleAuth: false, registerProvider: false, proxy: 'none' })
    await sleep(20)
    const r = await call(state.routes[0].handler, 'GET', '/status')
    assert.equal(r.status, 200)
    assert.equal(r.json.tier.credits.total, 200000)
    assert.equal(r.json.tier.credits.used, 2000, 'legacy percentage fallback keeps the previous estimate')
    assert.equal(r.json.tier.credits.remaining, 198000)
    for (const d of state.disposers) { try { d(); } catch {} }
  } finally { process.env.DSH_HOME = savedHome }
})

test('POST /refresh re-queries the gateway and exact two-decimal Credits update immediately', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-credits-refresh-'))
  const savedHome = process.env.DSH_HOME
  const savedFetch = globalThis.fetch
  const savedAk = process.env.ALIBABA_CLOUD_ACCESS_KEY_ID
  const savedSk = process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET
  process.env.DSH_HOME = home
  process.env.ALIBABA_CLOUD_ACCESS_KEY_ID = 'LTAI-test-access-key-id'
  process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = 'test-secret-value'
  let currentUsed = 1940.326982
  const seenUsage = []
  const seenUrls = []
  // One fetch stub covers CLI token exchange, the console gateway and the /models catalog.
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url)
    seenUrls.push(u)
    const ok = (payload) => ({ ok: true, status: 200, async text() { return JSON.stringify(payload) } })
    if (u.includes('generateAccessToken')) return ok({ cliAccessToken: 'cli-test-token' })
    if (u.includes('/cli/api.json')) {
      const api = new URL(u).searchParams.get('api') || ''
      if (api.endsWith('/usage')) { seenUsage.push(currentUsed); return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: usageWith(currentUsed) }) }
      if (api.endsWith('/quota-config')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: QUOTA })
      if (api.endsWith('/subscription')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: SUB })
      if (api.includes('queryTokenPlanEquityInfo')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: { tokenPlanEquityInfos: [] } })
      return { ok: false, status: 400, async text() { return JSON.stringify({ data: { errorCode: 'Bad Request' } }) } }
    }
    if (u.includes('/models')) return ok({ data: [{ id: 'qwen4-max', object: 'model', owned_by: 'qwen' }] })
    return { ok: false, status: 404, async text() { return 'not found' } }
  }
  try {
    const { ctx, state } = makeCtx()
    apply(ctx, { plan: 'personal-pro', consoleAuth: true, registerProvider: false, proxy: 'none' })
    // First explicit refresh: the console gateway returns 1,940.326982 used.
    let r = await call(state.routes[0].handler, 'POST', '/refresh', { scope: 'usage' })
    assert.equal(r.status, 200)
    assert.deepEqual(r.json.refreshFailed, [], 'refresh succeeded: ' + JSON.stringify(r.json.refreshErrors))
    assert.equal(r.json.tier.source, 'gateway')
    assert.deepEqual(r.json.tier.credits, {
      total: 200000, used: 1940.33, remaining: 198059.67, unit: 'Credits', percentage: 0.9702,
    })
    const firstFetchedAt = r.json.tier.fetchedAt
    assert.ok(firstFetchedAt, 'fetchedAt recorded')
    // A tiny increase in usage (169.6 more Credits) must be visible after the next refresh;
    // the old 0.1%-percentage rounding kept showing 2,000 / 198,000 for anything under ~2,000.
    currentUsed = 2110.962454
    // Wait until the wall clock has actually advanced past the first snapshot timestamp
    // (a fixed 15ms sleep can round to the same millisecond on Windows CI).
    const firstMs = Date.parse(firstFetchedAt)
    for (let i = 0; i < 100 && Date.now() <= firstMs + 2; i += 1) await sleep(2)
    r = await call(state.routes[0].handler, 'POST', '/refresh', { scope: 'usage' })
    assert.equal(r.status, 200)
    assert.deepEqual(r.json.tier.credits, {
      total: 200000, used: 2110.96, remaining: 197889.04, unit: 'Credits', percentage: 1.0555,
    })
    assert.notEqual(r.json.tier.fetchedAt, firstFetchedAt, 'tier snapshot was replaced by the newer fetch')
    assert.ok(seenUsage.length >= 2 && seenUsage.includes(1940.326982) && seenUsage.includes(2110.962454), 'both refresh calls hit the usage API: ' + JSON.stringify(seenUsage))
    // Service free quota (first layer) is no longer part of this plugin: refresh must not call it.
    assert.equal(seenUrls.some((u) => /freetier|ListBailianFreetier|DescribeFqInstance/i.test(u)), false, 'refresh must not query service free quotas: ' + JSON.stringify(seenUrls.filter((u) => /freetier|DescribeFqInstance/i.test(u))))
    assert.equal(r.json.usage.serviceQuotas, undefined, 'status exposes no serviceQuotas')
    assert.equal(r.json.usage.fresh.serviceQuotas, undefined)
    assert.equal(r.json.usage.errors.serviceQuotas, undefined)
    assert.equal(r.json.config.serviceQuotas, undefined)
    assert.equal(r.json.dev.liveVerified, undefined, 'no hard-coded live-verification marker')
    assert.equal(typeof r.json.dev.noKey, 'boolean')
    // The ledger stores the full-precision values (more than the two displayed decimals).
    const disk = JSON.parse(readFileSync(path.join(home, 'qwen-token-plan-allin', 'budget.json'), 'utf8'))
    assert.equal(disk.tier.usedCredits, 2110.962454)
    assert.equal(disk.tier.totalCredits, 200000)
    assert.equal(disk.tier.planUsagePercent, 1.055481)
    // qwen_plan_status tool returns the same precise Credits payload.
    const tool = state.tools?.find?.((t) => t.name === 'qwen_plan_status')
    if (tool) {
      const snapshot = await tool.execute({}, {})
      assert.equal(snapshot.tier.credits.used, 2110.96)
      assert.equal(snapshot.tier.credits.remaining, 197889.04)
    }
    for (const d of state.disposers) { try { d(); } catch {} }
  } finally {
    process.env.DSH_HOME = savedHome
    globalThis.fetch = savedFetch
    if (savedAk === undefined) delete process.env.ALIBABA_CLOUD_ACCESS_KEY_ID; else process.env.ALIBABA_CLOUD_ACCESS_KEY_ID = savedAk
    if (savedSk === undefined) delete process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET; else process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = savedSk
  }
})

test('refresh never reports the removed service free quota as a failed item even when the gateway refuses it', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-no-service-quota-'))
  const savedHome = process.env.DSH_HOME
  const savedFetch = globalThis.fetch
  const savedAk = process.env.ALIBABA_CLOUD_ACCESS_KEY_ID
  const savedSk = process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET
  process.env.DSH_HOME = home
  process.env.ALIBABA_CLOUD_ACCESS_KEY_ID = 'LTAI-test-access-key-id'
  process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = 'test-secret-value'
  const seen = []
  globalThis.fetch = async (url) => {
    const u = String(url)
    seen.push(u)
    const ok = (payload) => ({ ok: true, status: 200, async text() { return JSON.stringify(payload) } })
    if (u.includes('generateAccessToken')) return ok({ cliAccessToken: 'cli-test-token' })
    if (u.includes('/cli/api.json')) {
      const api = new URL(u).searchParams.get('api') || ''
      // The old first-layer endpoints refuse exactly like the reported "服务免费额度" failure.
      if (/freetier|ListBailianFreetier|DescribeFqInstance/i.test(u)) return { ok: false, status: 400, async text() { return JSON.stringify({ data: { errorCode: 'Bad Request' } }) } }
      if (api.endsWith('/usage')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: usageWith(2000) })
      if (api.endsWith('/quota-config')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: QUOTA })
      if (api.endsWith('/subscription')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: SUB })
      if (api.includes('queryTokenPlanEquityInfo')) return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: { tokenPlanEquityInfos: [] } })
      return { ok: false, status: 400, async text() { return JSON.stringify({ data: { errorCode: 'Bad Request' } }) } }
    }
    if (u.includes('/models')) return ok({ data: [{ id: 'qwen4-max', object: 'model', owned_by: 'qwen' }] })
    return { ok: false, status: 404, async text() { return 'not found' } }
  }
  try {
    const { ctx, state } = makeCtx()
    apply(ctx, { plan: 'personal-pro', consoleAuth: true, registerProvider: false, proxy: 'none' })
    const r = await call(state.routes[0].handler, 'POST', '/refresh', { scope: 'usage' })
    assert.equal(r.status, 200)
    assert.deepEqual(r.json.refreshFailed, [], 'no failed items after refresh: ' + JSON.stringify(r.json.refreshErrors))
    assert.equal('serviceQuotas' in r.json.refreshErrors, false)
    assert.equal(r.json.usage.serviceQuotas, undefined)
    assert.equal(seen.some((u) => /freetier|ListBailianFreetier|DescribeFqInstance/i.test(u)), false, 'service free quota APIs are never requested')
    for (const d of state.disposers) { try { d(); } catch {} }
  } finally {
    process.env.DSH_HOME = savedHome
    globalThis.fetch = savedFetch
    if (savedAk === undefined) delete process.env.ALIBABA_CLOUD_ACCESS_KEY_ID; else process.env.ALIBABA_CLOUD_ACCESS_KEY_ID = savedAk
    if (savedSk === undefined) delete process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET; else process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = savedSk
  }
})

test('golden example: 1940.326982 used of 200000 is 0.97% / 1,940.33 used / 198,059.67 remaining', () => {
  // Documents the reported real gateway values and the expected display rounding.
  const round2 = (n) => Math.round(n * 100) / 100
  const total = 200000
  const usedRaw = 1940.326982
  const used = round2(usedRaw)
  const remaining = round2(total - used)
  const percentage = Math.round((usedRaw / total * 100) * 1e4) / 1e4
  assert.equal(used, 1940.33)
  assert.equal(remaining, 198059.67)
  assert.equal(percentage, 0.9702)
  assert.equal(round2(used + remaining), total)
})
