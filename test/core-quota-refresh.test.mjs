/**
 * Unified console quota refresh timer:
 *  - tier Credits and Harness equities share ONE interval driven by quotaRefreshMinutes
 *    (default 10 minutes), and one tick refreshes both together;
 *  - the legacy tierRefreshHours key is still honoured when quotaRefreshMinutes is absent;
 *  - the equity freshness window scales with the shared period (default 15 min, HOST-API);
 *  - a partial console failure (usage refused, quota-config still available) keeps the
 *    previous exact used/remaining Credits instead of overwriting them with an estimate.
 *
 * Offline: fetch is stubbed; timers are captured instead of firing for real.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-quota-refresh-'))
const { apply } = await import('../lib/app.js')
const { ROUTE_PREFIX } = await import('../lib/config.js')

const API_PREFIX = 'zeldaHttp.apikeyMgr./tokenplan/personal/api/v2'
const QUOTA = { pro: { five_hour: 12000, monthly: 200000 }, standard: { five_hour: 3000, monthly: 80000 }, addon_quota: { extrabundle: 20000 } }
const SUB = { specCode: 'pro', remainingDays: 365, startTime: 1798514390000, endTime: 1830096000000, status: 'VALID' }
const usageWith = (used) => ({ per1MonthPercentage: used / 200000, per1MonthUsedCredits: used, per1MonthTotalCredits: 200000, promoUsedCredits: 0, promoTotalCredits: 0, per1MonthResetTime: Date.now() + 20 * 86400000 })
const EQUITIES = [
  { equityType: 'tokenplan_harnesstool_search_pro', availableQuota: 499, totalQuota: 500 },
  { equityType: 'tokenplan_harnesstool_tts', availableQuota: 9991, totalQuota: 10000 },
]

function gwResponse(payload) {
  return { ok: true, status: 200, async text() { return JSON.stringify({ data: { DataV2: { data: payload } } }) } }
}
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
const realSetTimeout = globalThis.setTimeout.bind(globalThis)
const sleep = (ms) => new Promise((r) => realSetTimeout(r, ms))

/** Stub console gateway + timers; returns captured timers and call counters. */
function harness({ cfg = {}, usageRefused = false } = {}) {
  const saved = {
    fetch: globalThis.fetch,
    setInterval: globalThis.setInterval,
    clearInterval: globalThis.clearInterval,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    ak: process.env.ALIBABA_CLOUD_ACCESS_KEY_ID,
    sk: process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET,
  }
  process.env.ALIBABA_CLOUD_ACCESS_KEY_ID = 'LTAI-test-access-key-id'
  process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = 'test-secret-value'
  const timers = []
  const cleared = []
  const calls = { usage: 0, quotaConfig: 0, subscription: 0, equity: 0, cliToken: 0 }
  const flags = { usageRefused: usageRefused === true }
  globalThis.setInterval = (fn, ms) => { const handle = { fn, ms, unref() {} }; timers.push(handle); return handle }
  globalThis.clearInterval = (handle) => { cleared.push(handle) }
  globalThis.setTimeout = (fn, ms) => ({ fn, ms, unref() {} })
  globalThis.clearTimeout = () => {}
  globalThis.fetch = async (url) => {
    const u = String(url)
    if (u.includes('generateAccessToken')) {
      calls.cliToken += 1
      // GenerateCLIAccessToken returns the token at the top level (not under DataV2).
      return { ok: true, status: 200, async text() { return JSON.stringify({ cliAccessToken: 'cli-test-token' }) } }
    }
    if (u.includes('/cli/api.json')) {
      const api = new URL(u).searchParams.get('api') || ''
      if (api.endsWith('/usage')) {
        calls.usage += 1
        if (flags.usageRefused) return { ok: false, status: 403, async text() { return JSON.stringify({ data: { errorMsg: 'NotAuthorised', errorCode: 'NotAuthorised' } }) } }
        return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: usageWith(2110.962454) })
      }
      if (api.endsWith('/quota-config')) { calls.quotaConfig += 1; return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: QUOTA }) }
      if (api.endsWith('/subscription')) { calls.subscription += 1; return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: SUB }) }
      if (api.includes('queryTokenPlanEquityInfo')) { calls.equity += 1; return gwResponse({ success: true, code: 'SUCCESS', msg: 'Success.', data: { tokenPlanEquityInfos: EQUITIES } }) }
      return { ok: false, status: 404, async text() { return 'not found' } }
    }
    return { ok: false, status: 404, async text() { return 'not found' } }
  }
  const { ctx, state } = makeCtx()
  apply(ctx, { plan: 'personal-pro', consoleAuth: true, registerProvider: false, proxy: 'none', ...cfg })
  return {
    timers, cleared, calls, state,
    setUsageRefused(value) { flags.usageRefused = value === true },
    restore() {
      for (const d of state.disposers) { try { d() } catch {} }
      globalThis.fetch = saved.fetch
      globalThis.setInterval = saved.setInterval
      globalThis.clearInterval = saved.clearInterval
      globalThis.setTimeout = saved.setTimeout
      globalThis.clearTimeout = saved.clearTimeout
      if (saved.ak === undefined) delete process.env.ALIBABA_CLOUD_ACCESS_KEY_ID; else process.env.ALIBABA_CLOUD_ACCESS_KEY_ID = saved.ak
      if (saved.sk === undefined) delete process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET; else process.env.ALIBABA_CLOUD_ACCESS_KEY_SECRET = saved.sk
    },
  }
}

test('Credits and equities share one default 10-minute timer and refresh together in a single tick', async () => {
  const h = harness()
  try {
    // Two intervals: models catalog (default 30 min) + one unified quota timer (10 min).
    const quotaTimers = h.timers.filter((t) => t.ms === 10 * 60_000)
    assert.equal(quotaTimers.length, 1, 'exactly one 10-minute quota timer, got: ' + JSON.stringify(h.timers.map((t) => t.ms)))
    assert.equal(h.timers.length, 2, 'only the catalog timer and the shared quota timer are scheduled')
    assert.ok(h.timers.some((t) => t.ms === 30 * 60_000), 'catalog timer keeps its 30-minute default')
    await sleep(120) // initial refresh (2 s timer was captured, not fired) + any background work
    const before = { ...h.calls }
    // Firing the shared timer must refresh BOTH tier Credits and Harness equities.
    await quotaTimers[0].fn()
    await sleep(120)
    assert.ok(h.calls.usage > before.usage, 'tier usage API called by the shared timer')
    assert.ok(h.calls.quotaConfig > before.quotaConfig, 'quota-config API called by the shared timer')
    assert.ok(h.calls.equity > before.equity, 'equity API called by the shared timer')
    const r = await call(h.state.routes[0].handler, 'GET', '/status')
    assert.equal(r.json.tier.source, 'gateway')
    assert.equal(r.json.tier.credits.used, 2110.96)
    assert.equal(r.json.tier.credits.remaining, 197889.04)
    assert.equal(r.json.usage.equities.find((e) => e.key === 'search_pro').remaining, 499)
    // status exposes the freshness window the UI can use to explain the refresh cadence (10 min × 1.5 = 15 min).
    assert.equal(r.json.usage.equityFreshMinutes, 15)
    assert.equal(r.json.usage.equitiesFresh, true)
    assert.equal(r.json.config.quotaRefreshMinutes, 10)
  } finally { h.restore() }
})

test('quotaRefreshMinutes overrides the shared interval and scales the equity freshness window', async () => {
  const h = harness({ cfg: { quotaRefreshMinutes: 20 } })
  try {
    const quotaTimers = h.timers.filter((t) => t.ms === 20 * 60_000)
    assert.equal(quotaTimers.length, 1, 'shared timer uses the configured 20 minutes: ' + JSON.stringify(h.timers.map((t) => t.ms)))
    await call(h.state.routes[0].handler, 'GET', '/status')
    h.calls.usage = 0
    h.calls.equity = 0
    await quotaTimers[0].fn()
    await sleep(150)
    assert.ok(h.calls.usage > 0 && h.calls.equity > 0, '20-minute timer refreshes both')
    const r = await call(h.state.routes[0].handler, 'GET', '/status')
    assert.equal(r.json.config.quotaRefreshMinutes, 20)
    assert.equal(r.json.usage.equityFreshMinutes, 30, 'freshness window is 1.5x the refresh period')
  } finally { h.restore() }
})

test('legacy tierRefreshHours still drives the shared timer when quotaRefreshMinutes is absent', async () => {
  const h = harness({ cfg: { tierRefreshHours: 1 } })
  try {
    const legacyTimers = h.timers.filter((t) => t.ms === 60 * 60_000)
    assert.equal(legacyTimers.length, 1, 'legacy 1h becomes a 60-minute shared timer')
    await call(h.state.routes[0].handler, 'GET', '/status')
    h.calls.usage = 0
    h.calls.equity = 0
    await legacyTimers[0].fn()
    await sleep(150)
    assert.ok(h.calls.usage > 0 && h.calls.equity > 0, 'legacy-interval timer refreshes both tier and equities')
    const r = await call(h.state.routes[0].handler, 'GET', '/status')
    assert.equal(r.json.config.quotaRefreshMinutes, 60)
    assert.equal(r.json.usage.equityFreshMinutes, 90)
  } finally { h.restore() }
})

test('a partial console failure keeps the previous exact Credits snapshot instead of overwriting it', async () => {
  const h = harness()
  try {
    const first = await call(h.state.routes[0].handler, 'POST', '/refresh', { scope: 'usage' })
    assert.equal(first.status, 200)
    assert.deepEqual(first.json.refreshFailed, [])
    assert.equal(first.json.tier.credits.used, 2110.96)
    assert.equal(first.json.tier.credits.remaining, 197889.04)
    const firstResetAt = first.json.tier.resetAt
    const firstFetchedAt = first.json.tier.fetchedAt
    assert.ok(firstResetAt, 'reset time comes from the usage snapshot')
    // Now the usage endpoint is refused (e.g. RAM sub-account without usage permission)
    // while quota-config still answers: the exact used/remaining must survive.
    h.calls.usage = 0
    h.setUsageRefused(true)
    const second = await call(h.state.routes[0].handler, 'POST', '/refresh', { scope: 'usage' })
    assert.equal(second.status, 200)
    assert.ok(second.json.refreshFailed.includes('plan'), 'partial failure is reported: ' + JSON.stringify(second.json.refreshFailed))
    assert.deepEqual(second.json.refreshFailed, ['plan'], 'only the plan scope is reported as partial')
    assert.ok(String(second.json.tier.error || '').length > 0, 'tier error is surfaced')
    assert.equal(second.json.tier.credits.used, 2110.96, 'previous exact used Credits kept')
    assert.equal(second.json.tier.credits.remaining, 197889.04, 'previous exact remaining Credits kept')
    assert.equal(second.json.tier.credits.total, 200000)
    assert.equal(second.json.tier.resetAt, firstResetAt, 'cycle reset time is not lost on a partial refresh')
    assert.equal(second.json.tier.fetchedAt, firstFetchedAt, 'partial outcome keeps the last real usage collection time')
  } finally { h.restore() }
})
