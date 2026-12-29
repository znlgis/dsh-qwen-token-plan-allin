/**
 * pauseCredits / pauseHarness / monthly budgets wired through the real
 * adapter and the bundle composition root:
 *  - pauseCredits blocks model streams, qwen_decide, media tools and realtime voice
 *    locally (no HTTP request is sent, no Credits spent);
 *  - pauseHarness stops the entitlement MCP from mounting and drops every
 *    server-side built-in tool from the model request;
 *  - a monthly budget that is used up removes the matching built-in tool from
 *    the request and the matching MCP service, and surfaces as budgetExceeded.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import fs, { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-pause-channels-'))

const { QwenTokenPlanAdapter } = await import('../lib/adapter.js')
const { HarnessBudget } = await import('../lib/budget.js')
const { apply } = await import('../lib/app.js')
const { ROUTE_PREFIX } = await import('../lib/config.js')

const SSE = [
  'data: {"type":"response.output_item.added","output_index":0,"item":{"type":"message","role":"assistant"}}',
  '',
  'data: {"type":"response.output_text.delta","output_index":0,"delta":"你好"}',
  '',
  'data: {"type":"response.output_item.done","output_index":0,"item":{"type":"message","role":"assistant","content":[{"type":"output_text","text":"你好"}]}}',
  '',
  'data: {"type":"response.completed","response":{"usage":{"input_tokens":3,"output_tokens":2}}}',
  '',
  'data: [DONE]',
  '',
  '',
].join('\n')

const makeModel = () => ({
  id: 'qwen4-max', name: 'qwen4-max', brand: 'qwen', reasoning: true,
  reasoningEfforts: ['low', 'medium', 'xhigh'], defaultReasoningEffort: 'xhigh',
  input: ['text'], maxTokens: 16384, contextWindow: 1000000,
  harnessTools: ['web_search', 'code_interpreter', 'web_extractor'], transport: 'responses',
})

function makeAdapter({ fetchImpl, budget, pauseCredits = false, pauseHarness = false, harnessMode = { mode: 'auto' } } = {}) {
  const model = makeModel()
  const catalog = { snapshot: () => ({ models: [model] }), find: (id) => (id === 'qwen4-max' ? model : undefined) }
  const ctx = { get: (name) => (name === 'credentials' ? { resolve: async () => ({ value: 'sk-sp-test-key' }) } : undefined) }
  return new QwenTokenPlanAdapter({
    ctx, catalog, providerId: 'qwen-token-plan-allin', displayName: 'Test', apiKeyEnv: 'QWEN_TOKEN_PLAN_CN_API_KEY',
    endpoint: 'https://token-plan.example/compatible-mode/v1/responses',
    chatEndpoint: 'https://token-plan.example/compatible-mode/v1/chat/completions',
    harnessMode, pluginName: 'qwen-token-plan-allin', budget, mcp: null, fetchImpl,
    promptCacheKey: false, requestTimeoutMs: 5000, retryPolicy: { mode: 'normal', maxRetries: 0, retryableCodes: ['TIMEOUT'] },
    plan: 'personal-pro', pauseCredits, pauseHarness,
  })
}

const collect = async (iterable) => { const out = []; for await (const chunk of iterable) out.push(chunk); return out }
const streamOptions = () => ({
  provider: 'qwen-token-plan-allin', model: 'qwen4-max',
  messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }],
  tools: [{ name: 'local_fn', description: 'local', parameters: { type: 'object', properties: {} } }],
})

test('pauseCredits blocks model streams before any network request', async () => {
  let fetches = 0
  const adapter = makeAdapter({ pauseCredits: true, fetchImpl: async () => { fetches += 1; return new Response(SSE) } })
  await assert.rejects(() => collect(adapter.stream(streamOptions())), (error) => {
    assert.equal(error.code, 'PROVIDER_ERROR')
    assert.match(error.message, /pauseCredits/)
    assert.match(error.message, /Credits 通道已暂停/)
    return true
  })
  assert.equal(fetches, 0, 'no HTTP request may be sent while Credits is paused')
})

test('without pause flags the request carries the server-side built-in tools and reaches fetch', async () => {
  const bodies = []
  const adapter = makeAdapter({ fetchImpl: async (url, init) => { bodies.push(JSON.parse(init.body)); return new Response(SSE, { status: 200, headers: { 'content-type': 'text/event-stream' } }) } })
  const chunks = await collect(adapter.stream(streamOptions()))
  assert.equal(bodies.length, 1)
  const builtins = (bodies[0].tools ?? []).filter((t) => t.type && !t.name).map((t) => t.type)
  assert.ok(builtins.includes('web_search'), 'baseline declares web_search: ' + JSON.stringify(builtins))
  assert.ok(chunks.some((c) => c.type === 'text-delta'))
})

test('pauseHarness drops every server-side built-in tool from the request while local functions remain', async () => {
  const bodies = []
  const adapter = makeAdapter({ pauseHarness: true, fetchImpl: async (url, init) => { bodies.push(JSON.parse(init.body)); return new Response(SSE, { status: 200, headers: { 'content-type': 'text/event-stream' } }) } })
  await collect(adapter.stream(streamOptions()))
  assert.equal(bodies.length, 1)
  const tools = bodies[0].tools ?? []
  assert.deepEqual(tools.filter((t) => t.type && !t.name), [], 'no server-side built-ins when pauseHarness is on')
  assert.ok(tools.some((t) => t.name === 'local_fn'), 'DSH local function tools stay available')
})

test('an exhausted monthly budget removes only the matching built-in tool from the request', async () => {
  const budget = new HarnessBudget({
    config: { harnessBudget: {}, tier: 'pro', budgets: { search_pro: 1 }, equityFreshMinutes: 15 },
    filePath: path.join(process.env.DSH_HOME, 'budget.json'),
  })
  budget.setTier({ specCode: 'pro', quota: { pro: { monthly: 200000, five_hour: 12000 } }, usage: { per1MonthPercentage: 0.1, per1MonthResetTime: Date.now() + 86400000 }, subscription: { remainingDays: 9 }, fetchedAt: Date.now() })
  budget.setEquities([{ key: 'search_pro', available: 499, total: 500 }, { key: 'code_interpreter', available: 500, total: 500 }, { key: 'webfetch', available: 5000, total: 5000 }])
  budget.record('search_pro', 1)
  const bodies = []
  const adapter = makeAdapter({ budget, fetchImpl: async (url, init) => { bodies.push(JSON.parse(init.body)); return new Response(SSE, { status: 200, headers: { 'content-type': 'text/event-stream' } }) } })
  await collect(adapter.stream(streamOptions()))
  const builtins = (bodies[0].tools ?? []).filter((t) => t.type && !t.name).map((t) => t.type)
  assert.equal(builtins.includes('web_search'), false, 'search built-in is suppressed once its monthly budget is used up')
  assert.equal(builtins.includes('code_interpreter'), true, 'other benefits with budget left stay declared')
})

// ── Bundle-level wiring (real apply()) ────────────────────────────────────────────────────
const flush = () => new Promise((resolve) => setTimeout(resolve, 40))
function makeCtx(options = {}) {
  const state = { tools: [], adapters: [], effectDisposers: [], routes: [], listeners: new Map(), registeredMcp: [] }
  const ctx = {
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    fiber: { entry: { id: 'qwen-token-plan-allin', options: {} } },
    llm: { registerAdapter(providers, adapter) { state.adapters.push({ providers, adapter }); return () => {} }, listProviders: () => [] },
    tools: { register(tool) { state.tools.push(tool); return () => {} } },
    on() { return () => {} },
    effect(fn) { const d = fn(); if (typeof d === 'function') state.effectDisposers.push(d); return d },
    get(key) { if (key === 'credentials') return options.credentials; if (key === 'webServer') return state.webServer; if (key === 'mcpManager') return options.mcpManager; return undefined },
    inject(deps, cb) { if (deps.includes('webServer') && state.webServer) cb(ctx); if (deps.includes('tools')) cb(ctx); if (deps.includes('mcpManager') && options.mcpManager) cb(ctx) },
  }
  state.webServer = { register(route) { state.routes.push(route); return () => { const i = state.routes.indexOf(route); if (i >= 0) state.routes.splice(i, 1) } } }
  return { ctx, state }
}
const makeRes = () => ({ status: 0, headers: {}, body: '', writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers) }, end(body) { this.body = String(body ?? '') } })
const makeReq = (method, url, body) => ({ method, url, headers: { host: '127.0.0.1:3000' }, async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) } })

test('app: pauseHarness prevents MCP mounting and reports reason paused with a diagnostic warning', async () => {
  const registered = { count: 0 }
  const mcpManager = { register(name) { registered.count += 1; return () => {} }, list: () => [] }
  const { ctx, state } = makeCtx({ mcpManager })
  apply(ctx, { plan: 'personal-pro', pauseHarness: true, mcpEquity: 'auto' })
  await flush()
  assert.equal(registered.count, 0, 'no entitlement MCP server may be registered while pauseHarness is on')
  const res = makeRes()
  await state.routes[0].handler(makeReq('GET', `${ROUTE_PREFIX}/status`), res)
  const body = JSON.parse(res.body)
  assert.equal(body.mcp.enabled, false)
  assert.equal(body.mcp.reason, 'paused')
  assert.deepEqual(body.mcp.servers, [])
  assert.equal(body.policy.pauseHarness, true)
  assert.ok(body.diagnostics.warnings.some((w) => w.includes('pauseHarness') && w.includes('权益通道已暂停')))
  assert.equal(body.diagnostics.checks.find((c) => c.id === 'pause').ok, false)
  for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
})

test('app: pauseCredits blocks qwen_decide, media tools and realtime voice locally (no HTTP request)', async () => {
  const originalFetch = globalThis.fetch
  let fetchCalls = 0
  globalThis.fetch = async () => { fetchCalls += 1; throw new Error('no network expected') }
  try {
    const credentials = { resolve: async () => ({ value: 'sk-sp-test-key' }) }
    const { ctx, state } = makeCtx({ credentials })
    apply(ctx, { plan: 'personal-pro', pauseCredits: true, mediaTools: true, decisionTool: true, consoleAuth: false, registerProvider: false, videoPollIntervalMs: 5, videoWaitMs: 50 })
    await flush()
    const decide = state.tools.find((t) => t.name === 'qwen_decide')
    assert.ok(decide, 'qwen_decide registered')
    await assert.rejects(() => decide.execute({ state: 'x', questions: {} }, { signal: undefined }), /pauseCredits|Credits 通道已暂停/)
    const image = state.tools.find((t) => t.name === 'qwen_image_generate')
    assert.ok(image, 'qwen_image_generate registered')
    await assert.rejects(() => image.execute({ prompt: 'a cat' }, { agent: { id: 'a' }, signal: undefined }), (error) => {
      assert.equal(error.code, 'QWEN_CREDITS_PAUSED')
      assert.match(error.message, /pauseCredits/)
      return true
    })
    const res = makeRes()
    await state.routes[0].handler(makeReq('POST', `${ROUTE_PREFIX}/voice/start`, {}), res)
    const body = JSON.parse(res.body)
    assert.equal(body.ok, false)
    assert.match(body.realtime.lastError, /pauseCredits/)
    assert.equal(fetchCalls, 0, 'paused Credits calls must not send HTTP requests')
    // status surfaces the pause and the diagnostic warning
    const statusRes = makeRes()
    await state.routes[0].handler(makeReq('GET', `${ROUTE_PREFIX}/status`), statusRes)
    const status = JSON.parse(statusRes.body)
    assert.equal(status.policy.pauseCredits, true)
    assert.ok(status.diagnostics.warnings.some((w) => w.includes('pauseCredits') && w.includes('Credits 通道已暂停')))
    for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
  } finally { globalThis.fetch = originalFetch }
})

test('app: monthly budgets appear in status, drive chargeSources, and warn when exhausted', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-budget-status-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    // Seed the persisted ledger as if this period already spent the search budget.
    const dir = path.join(home, 'qwen-token-plan-allin')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'budget.json'), JSON.stringify({
      byBudget: { search_pro: 1 },
      periodAnchor: Date.now() + 10 * 86400000,
      periodAnchorSource: 'gateway',
    }))
    const { ctx, state } = makeCtx({})
    apply(ctx, { plan: 'personal-pro', budgets: { search_pro: 1, tts: 500 }, consoleAuth: false, registerProvider: false })
    await flush()
    const res = makeRes()
    await state.routes[0].handler(makeReq('GET', `${ROUTE_PREFIX}/status`), res)
    const body = JSON.parse(res.body)
    assert.equal(body.policy.budgets.search_pro, 1)
    assert.equal(body.policy.budgets.tts, 500)
    assert.ok(Array.isArray(body.usage.budgets))
    const search = body.usage.budgets.find((row) => row.key === 'search_pro')
    assert.equal(search.limit, 1)
    assert.equal(search.used, 1)
    assert.equal(search.exceeded, true)
    assert.equal(body.usage.chargeSources.search_pro, 'budget')
    assert.ok(body.diagnostics.warnings.some((w) => w.includes('月度预算已用尽') && w.includes('联网搜索增强')))
    const tts = body.usage.budgets.find((row) => row.key === 'tts')
    assert.equal(tts.used, 0)
    assert.equal(tts.exceeded, false)
    assert.notEqual(body.usage.chargeSources.tts, 'budget', 'other benefits keep their normal charge source')
    for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
  } finally { process.env.DSH_HOME = savedHome }
})

test('app: status exposes local per-benefit usage and maps video to the Credits channel', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-by-equity-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const dir = path.join(home, 'qwen-token-plan-allin')
    fs.mkdirSync(dir, { recursive: true })
    fs.writeFileSync(path.join(dir, 'budget.json'), JSON.stringify({
      byEquity: { search_pro: 3, tts: 120 },
      byBudget: { search_pro: 3 },
      periodAnchor: Date.now() + 10 * 86400000,
      periodAnchorSource: 'gateway',
    }))
    const { ctx, state } = makeCtx({})
    apply(ctx, { plan: 'personal-pro', consoleAuth: false, registerProvider: false })
    await flush()
    const res = makeRes()
    await state.routes[0].handler(makeReq('GET', `${ROUTE_PREFIX}/status`), res)
    const body = JSON.parse(res.body)
    assert.deepEqual(body.usage.byEquity, { search_pro: 3, tts: 120 }, 'local per-benefit counters reach the panel payload')
    assert.equal(body.usage.chargeSources.video_generation, 'credits', 'video is always a Credits channel (no Harness equity instance)')
    for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
  } finally { process.env.DSH_HOME = savedHome }
})

test('app: default budgets follow the selected plan (Pro gets Pro free quotas, Standard keeps Standard)', async () => {
  for (const [plan, search, image] of [['personal-pro', 500, 50], ['personal-standard', 100, 20]]) {
    const { ctx, state } = makeCtx({})
    apply(ctx, { plan, consoleAuth: false, registerProvider: false })
    await flush()
    const res = makeRes()
    await state.routes[0].handler(makeReq('GET', `${ROUTE_PREFIX}/status`), res)
    const body = JSON.parse(res.body)
    assert.equal(body.policy.budgets.search_pro, search, plan + ' search budget')
    assert.equal(body.policy.budgets.image_generation, image, plan + ' image budget')
    for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
  }
})