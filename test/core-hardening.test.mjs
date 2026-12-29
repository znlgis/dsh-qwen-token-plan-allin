/**
 * Core hardening regressions (task-1 audit).
 *
 * Covers the defects fixed in the core layer:
 *  - signal combination / idle-timeout fallbacks without AbortSignal.any (Node 20.0-20.2);
 *  - SSE + capability-probe readers aborting a pending read instead of hanging;
 *  - adapter timeout / external-abort / prompt_cache_key fallback classification;
 *  - route-guard Host/Origin/sec-fetch-site/remote-address fence;
 *  - proxy bypass matching and NO_PROXY parsing;
 *  - config budget normalization (null/empty/boolean/prototype names);
 *  - model visibility rollback when models.json cannot be persisted;
 *  - credential route validation (empty/control characters/length) and JSON body status;
 *  - error classification boundaries and credential resolution with a null ctx.
 *
 * Offline only, DSH_HOME isolated to a temp directory. Run with:
 *   node --test test/core-hardening.test.mjs
 */

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-core-hardening-'))
process.env.DSH_HOME = HOME

const { requestDeadline, combineAbortSignals } = await import('../lib/timeout.js')
const { iterateSse } = await import('../lib/responses-sse.js')
const { probeModelCapabilities, clearProbeCache } = await import('../lib/capability-probe.js')
const { trustedRouteRequest, isLoopbackAddress, isLoopbackHostname } = await import('../lib/route-guard.js')
const { shouldBypassProxy } = await import('../lib/proxy.js')
const { resolveConfig, ROUTE_PREFIX } = await import('../lib/config.js')
const { resolveApiKey } = await import('../lib/apikey.js')
const { ModelVisibilityStore } = await import('../lib/model-visibility.js')
const { httpFailure, streamFailureCode, retryAfterMs } = await import('../lib/errors.js')
const { QwenTokenPlanAdapter } = await import('../lib/adapter.js')
const { BUILTIN_CATALOG } = await import('../lib/catalog.js')
const { apply } = await import('../lib/app.js')

after(() => { try { rmSync(HOME, { recursive: true, force: true }) } catch { /* best effort */ } })

/** Run an async operation under a ref'd watchdog so an unref'd timeout cannot hang the test. */
async function withWatchdog(promise, ms = 1500, label = 'operation') {
  let timer
  const watchdog = new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error(`${label} did not finish within ${ms}ms`)), ms)
  })
  try { return await Promise.race([promise, watchdog]) } finally { clearTimeout(timer) }
}

/** Temporarily remove AbortSignal.any to exercise the fallback path. */
function withoutAny(fn) {
  const realAny = AbortSignal.any
  AbortSignal.any = undefined
  return Promise.resolve().then(fn).finally(() => { AbortSignal.any = realAny })
}

// ── timeout / abort-signal combination ──────────────────────────────────────────────────────

test('combineAbortSignals follows every input when AbortSignal.any is unavailable', async () => {
  await withoutAny(async () => {
    const a = new AbortController()
    const b = new AbortController()
    const combined = combineAbortSignals([a.signal, b.signal])
    assert.equal(combined.aborted, false)
    b.abort(new Error('from-b'))
    assert.equal(combined.aborted, true)
    assert.equal(combined.reason?.message, 'from-b')

    const pre = new AbortController()
    pre.abort('already')
    const already = combineAbortSignals([pre.signal, a.signal])
    assert.equal(already.aborted, true)
    assert.equal(already.reason, 'already')

    // Single / empty inputs degrade to the same signal / a fresh un-aborted one.
    assert.equal(combineAbortSignals([a.signal]), a.signal)
    assert.equal(combineAbortSignals([]).aborted, false)
  })
})

test('requestDeadline forwards an external abort in the fallback path and still times out', async () => {
  await withoutAny(async () => {
    const ext = new AbortController()
    const deadline = requestDeadline(ext.signal, 5_000)
    let aborted = false
    deadline.signal.addEventListener('abort', () => { aborted = true })
    ext.abort(new Error('user-cancel'))
    assert.equal(deadline.signal.aborted, true)
    assert.equal(aborted, true)
    assert.equal(deadline.timedOut(), false)
    deadline.dispose()

    const short = requestDeadline(new AbortController().signal, 20)
    await withWatchdog(new Promise((resolve) => short.signal.addEventListener('abort', resolve, { once: true })), 1500, 'fallback timeout')
    assert.equal(short.timedOut(), true)
    assert.equal(short.signal.aborted, true)
    short.dispose()
  })
})

// ── SSE reader abort + parsing ───────────────────────────────────────────────────────────────

test('iterateSse cancels a pending read when its signal aborts instead of hanging', async () => {
  const ac = new AbortController()
  let cancelCalls = 0
  const body = new ReadableStream({ start() {} })
  const original = body.getReader.bind(body)
  body.getReader = () => {
    const reader = original()
    const cancel = reader.cancel.bind(reader)
    reader.cancel = (reason) => { cancelCalls += 1; return cancel(reason) }
    return reader
  }
  const timer = setTimeout(() => ac.abort(new Error('idle timeout')), 20)
  const started = Date.now()
  try {
    await withWatchdog((async () => {
      let thrown
      try { for await (const _chunk of iterateSse(body, ac.signal)) { /* nothing arrives */ } }
      catch (error) { thrown = error }
      assert.ok(thrown, 'aborting must throw, never look like clean EOF')
      assert.equal(thrown.message, 'idle timeout')
    })(), 1200, 'iterateSse silent body')
    assert.ok(Date.now() - started < 1000, 'abort should unblock the read promptly')
    assert.ok(cancelCalls >= 1, 'reader.cancel was called on abort')
  } finally {
    clearTimeout(timer)
  }
})

test('iterateSse yields parsed events across CRLF/LF/CR splits and stops at [DONE]', async () => {
  const text = 'data: {"n":1}\r\n\r\ndata: ping\n\ndata: {"n":2}\r\r\ndata: [DONE]\n\ndata: {"n":3}\n\n'
  const bytes = Buffer.from(text, 'utf8')
  let offset = 0
  const body = {
    getReader() {
      return {
        async read() {
          if (offset >= bytes.length) return { done: true }
          const value = bytes.subarray(offset, offset + 3)
          offset += 3
          return { done: false, value }
        },
        async cancel() {},
        releaseLock() {},
      }
    },
  }
  const seen = []
  for await (const ev of iterateSse(body)) seen.push(ev)
  assert.deepEqual(seen, [{ n: 1 }, { n: 2 }])
})

// ── capability probe abort ───────────────────────────────────────────────────────────────────

test('capability probe reports incomplete (and does not cache) when aborted during a silent read', async () => {
  clearProbeCache()
  try {
    const ac = new AbortController()
    const fetchImpl = async () => new Response(new ReadableStream({ start() {} }), { status: 200 })
    const timer = setTimeout(() => ac.abort(new Error('probe budget')), 20)
    try {
      const result = await withWatchdog(
        probeModelCapabilities('probe-silent-model', { endpoint: 'https://probe.invalid/v1/responses', key: 'sk-sp-test', fetchImpl, signal: ac.signal }),
        1500,
        'capability probe silent read',
      )
      assert.equal(result.incomplete, true)
    } finally {
      clearTimeout(timer)
    }
  } finally {
    clearProbeCache()
  }
})

// ── adapter: silent body TIMEOUT, external abort, prompt_cache_key downgrade ────────────────

const envKey = 'CORE_HARDENING_TEST_KEY'
process.env[envKey] = 'sk-sp-test-key'
const fakeCatalog = { snapshot: () => BUILTIN_CATALOG, find: (id) => BUILTIN_CATALOG.models.find((m) => m.id === id) }
const fakeCtx = { get: () => undefined, logger: { info() {}, warn() {} } }
function makeAdapter(fetchImpl, extra = {}) {
  return new QwenTokenPlanAdapter({
    ctx: fakeCtx, catalog: fakeCatalog, providerId: 'qwen-token-plan-allin', displayName: 'Qwen Token Plan',
    apiKeyEnv: envKey, endpoint: 'https://example.invalid/v1/responses', harnessMode: { mode: 'none' },
    pluginName: 'qwen-core-hardening', fetchImpl, ...extra,
  })
}
const okSse = () => new Response(
  [
    { type: 'response.output_item.added', output_index: 0, item: { type: 'message' } },
    { type: 'response.output_text.delta', output_index: 0, delta: 'ok' },
    { type: 'response.output_item.done', output_index: 0, item: { type: 'message', content: [{ type: 'output_text', text: 'ok' }] } },
    { type: 'response.completed', response: { usage: { input_tokens: 1, output_tokens: 1 } } },
  ].map((e) => 'data: ' + JSON.stringify(e) + '\n\n').join(''),
  { status: 200, headers: { 'content-type': 'text/event-stream' } },
)
const hangFetch = (url, init) => new Promise((_, reject) => {
  const fail = () => reject(init.signal.reason ?? Object.assign(new Error('aborted'), { name: 'AbortError' }))
  if (init.signal.aborted) fail()
  else init.signal.addEventListener('abort', fail, { once: true })
})

test('adapter turns a silent response body into TIMEOUT instead of hanging on the idle deadline', async () => {
  const silentFetch = async () => new Response(new ReadableStream({ start() {} }), { status: 200, headers: { 'content-type': 'text/event-stream' } })
  const adapter = makeAdapter(silentFetch, { requestTimeoutMs: 30 })
  await withWatchdog((async () => {
    let failure
    try { for await (const _chunk of adapter.stream({ model: 'qwen4-max', messages: [], signal: new AbortController().signal })) { /* none */ } }
    catch (error) { failure = error }
    assert.equal(failure?.code, 'TIMEOUT')
    assert.equal(failure.failure?.code, 'TIMEOUT')
  })(), 1500, 'adapter silent body timeout')
})

test('adapter keeps ABORTED distinct from TIMEOUT when the caller cancels', async () => {
  const adapter = makeAdapter(hangFetch, { requestTimeoutMs: 5_000 })
  const ac = new AbortController()
  setTimeout(() => ac.abort(new Error('user stop')), 15)
  await withWatchdog((async () => {
    let failure
    try { for await (const _chunk of adapter.stream({ model: 'qwen4-max', messages: [], signal: ac.signal })) { /* none */ } }
    catch (error) { failure = error }
    assert.equal(failure?.code, 'ABORTED')
  })(), 1500, 'adapter external abort')
})

test('adapter retries once without prompt_cache_key on a 400 mentioning it, then remembers the route', async () => {
  const bodies = []
  let calls = 0
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body)
    bodies.push(body)
    calls += 1
    if (body.prompt_cache_key && calls === 1) {
      return new Response(JSON.stringify({ error: { message: 'Unknown parameter: prompt_cache_key' } }), { status: 400 })
    }
    return okSse()
  }
  const adapter = makeAdapter(fetchImpl)
  const consume = async () => {
    let finish
    for await (const chunk of adapter.stream({ model: 'qwen4-max', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }], sessionId: 'sess-1', system: 'sys' })) {
      if (chunk.type === 'finish') finish = chunk
    }
    return finish
  }
  const first = await withWatchdog(consume(), 1500, 'adapter fallback')
  assert.equal(first?.reason?.kind, 'stop')
  assert.equal(bodies.length, 2)
  assert.equal(typeof bodies[0].prompt_cache_key, 'string')
  assert.equal('prompt_cache_key' in bodies[1], false)
  assert.equal(bodies[1].model, 'qwen4-max')
  // Second call skips the rejected field up-front: one request only.
  calls = 0
  bodies.length = 0
  await withWatchdog(consume(), 1500, 'adapter cached fallback')
  assert.equal(bodies.length, 1)
  assert.equal('prompt_cache_key' in bodies[0], false)
})

// ── route guard ──────────────────────────────────────────────────────────────────────────────

const mkReq = (headers, extra = {}) => ({ method: 'GET', socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:3000', ...headers }, ...extra })

test('route guard rejects DNS rebinding, cross-site and cross-port origins', () => {
  assert.equal(trustedRouteRequest(mkReq({ host: 'evil.example:49419', origin: 'http://evil.example:49419' }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ origin: 'http://evil.example', 'sec-fetch-site': 'cross-site' }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-site' }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ origin: 'http://127.0.0.1:3001' }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ origin: 'null' }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ origin: '' }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ host: 'http://127.0.0.1:3000' }), '127.0.0.1'), false, 'Host is an authority, not a URL')
  assert.equal(trustedRouteRequest(mkReq({}, { socket: { remoteAddress: '192.168.1.9' } }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ host: '0.0.0.0:3000' }), '0.0.0.0'), false, 'wildcard bind never widens the Host fence')
  assert.equal(trustedRouteRequest(mkReq({ host: '[::1]:3000', origin: 'http://[::1]:3000' }), '127.0.0.1'), true)
  assert.equal(trustedRouteRequest(mkReq({ host: '192.168.1.9:3000' }), '192.168.1.9'), true)
})

test('route guard accepts same-origin requests and strips sec-fetch-site:none to safe methods only', () => {
  assert.equal(trustedRouteRequest(mkReq({ origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin' }), '127.0.0.1'), true)
  assert.equal(trustedRouteRequest(mkReq({ host: 'localhost:3000' }), '127.0.0.1'), true)
  assert.equal(trustedRouteRequest(mkReq({ 'sec-fetch-site': 'none' }), '127.0.0.1'), true)
  assert.equal(trustedRouteRequest(mkReq({ 'sec-fetch-site': 'none' }, { method: 'POST' }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest({ method: 'POST', socket: { remoteAddress: '127.0.0.1' }, headers: { host: '127.0.0.1:3000', origin: 'http://127.0.0.1:3000', 'sec-fetch-site': 'same-origin' } }, '127.0.0.1'), true)
  // Duplicate / malformed headers fail closed.
  assert.equal(trustedRouteRequest(mkReq({ origin: ['http://127.0.0.1:3000', 'http://evil.example'] }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ 'sec-fetch-site': ['same-origin'] }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ host: ['127.0.0.1:3000'] }), '127.0.0.1'), false)
  assert.equal(trustedRouteRequest(mkReq({ host: '127.0.0.1:3000@evil.example' }), '127.0.0.1'), false)
})

test('loopback address/hostname helpers recognise IPv4, IPv6 and IPv4-mapped loopback only', () => {
  assert.equal(isLoopbackAddress('127.0.0.1'), true)
  assert.equal(isLoopbackAddress('127.255.255.254'), true)
  assert.equal(isLoopbackAddress('::1'), true)
  assert.equal(isLoopbackAddress('::ffff:127.0.0.1'), true)
  assert.equal(isLoopbackAddress('::ffff:7f00:1'), true)
  assert.equal(isLoopbackAddress('::ffff:128.0.0.1'), false)
  assert.equal(isLoopbackAddress('192.168.1.2'), false)
  assert.equal(isLoopbackAddress(''), false)
  assert.equal(isLoopbackHostname('localhost'), true)
  assert.equal(isLoopbackHostname('[::1]'), true)
  assert.equal(isLoopbackHostname('localhost.evil.example'), false)
  assert.equal(isLoopbackHostname('127.0.0.1.evil.example'), false)
})

// ── proxy bypass ─────────────────────────────────────────────────────────────────────────────

test('proxy bypass matches real loopback literals and parses NO_PROXY IPv6/port entries', () => {
  assert.equal(shouldBypassProxy('https://127.0.0.1.evil.example/x', {}), false)
  assert.equal(shouldBypassProxy('http://127.0.0.1:8080/', {}), true)
  assert.equal(shouldBypassProxy('http://localhost:3000/', {}), true)
  assert.equal(shouldBypassProxy('http://[::1]:3000/', {}), true)
  assert.equal(shouldBypassProxy('http://[fd00::1]:8080/', { NO_PROXY: 'fd00::1' }), true)
  assert.equal(shouldBypassProxy('https://api.example.com:8443/x', { NO_PROXY: 'example.com:443' }), false)
  assert.equal(shouldBypassProxy('https://api.example.com:8443/x', { NO_PROXY: 'example.com:8443' }), true)
  assert.equal(shouldBypassProxy('https://api.example.com/x', { NO_PROXY: '.example.com' }), true)
  assert.equal(shouldBypassProxy('https://evil-example.com/x', { NO_PROXY: 'example.com' }), false)
  assert.equal(shouldBypassProxy('https://anything.invalid/x', { NO_PROXY: '*' }), true)
})

// ── config budgets ───────────────────────────────────────────────────────────────────────────

test('config budgets ignore null/empty/boolean/prototype keys but keep numeric strings', () => {
  const c = resolveConfig({
    budgets: { tts: null, asr: '', search_pro: false, webfetch: '50', image_generation: 0, constructor: 5, garbage: 3 },
  })
  assert.equal(c.budgets.tts, 10000)
  assert.equal(c.budgets.asr, 18000)
  assert.equal(c.budgets.search_pro, 100)
  assert.equal(c.budgets.webfetch, 50)
  assert.equal(c.budgets.image_generation, 0)
  assert.equal(Object.hasOwn(c.budgets, 'constructor'), false)
  assert.equal(Object.hasOwn(c.budgets, 'garbage'), false)
  assert.equal(resolveConfig({ plan: 'personal-pro', budgets: { search_pro: null } }).budgets.search_pro, 500)
})

// ── model visibility rollback ────────────────────────────────────────────────────────────────

test('ModelVisibilityStore rolls back in-memory toggles when models.json cannot be written', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qwen-visibility-rollback-'))
  try {
    const file = path.join(dir, 'models.json')
    const store = new ModelVisibilityStore({ filePath: file })
    assert.equal(store.setEnabled('qwen4-max', false).ok, true)
    assert.deepEqual(store.disabled, ['qwen4-max'])
    // Replace the directory with a plain file so the next save (mkdir/tmp write) fails.
    rmSync(dir, { recursive: true, force: true })
    writeFileSync(dir, 'not a directory')
    const failedToggle = store.setEnabled('qwen3.8-max', false)
    assert.equal(failedToggle.ok, false)
    assert.equal(failedToggle.enabled, true)
    assert.equal(store.isEnabled('qwen3.8-max'), true)
    assert.deepEqual(store.disabled, ['qwen4-max'], 'previous state survives a failed save')
    const failedReset = store.reset()
    assert.equal(failedReset.ok, false)
    assert.deepEqual(store.disabled, ['qwen4-max'], 'reset rolls back on write failure')
    const failedBulk = store.setDisabled(['glm-5.3'])
    assert.equal(failedBulk.ok, false)
    assert.deepEqual(store.disabled, ['qwen4-max'])
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

// ── credential resolution & error classification ─────────────────────────────────────────────

test('resolveApiKey tolerates a null/missing ctx and reports MISSING_CREDENTIAL instead of a TypeError', async () => {
  const ref = 'CORE_HARDENING_MISSING_KEY'
  delete process.env[ref]
  await assert.rejects(() => resolveApiKey(null, ref, 'plugin'), (error) => error.code === 'MISSING_CREDENTIAL')
  await assert.rejects(() => resolveApiKey(undefined, ref, 'plugin'), (error) => error.code === 'MISSING_CREDENTIAL')
  process.env[ref] = '  sk-sp-from-env  '
  try {
    assert.equal(await resolveApiKey(null, ref, 'plugin'), 'sk-sp-from-env')
  } finally {
    delete process.env[ref]
  }
})

test('httpFailure keeps structured rate limits as RATE_LIMIT on 429 and maps the remaining statuses', () => {
  const json = (value) => JSON.stringify(value)
  assert.equal(httpFailure(429, json({ error: { code: 'rate_limit_exceeded', message: 'quota exceeded, slow down' } })), 'RATE_LIMIT')
  assert.equal(httpFailure(429, json({ error: { code: 'insufficient_quota', message: 'quota' } })), 'QUOTA')
  assert.equal(httpFailure(429, json({ error: { message: 'insufficient_quota' } })), 'QUOTA')
  assert.equal(httpFailure(429, 'insufficient_quota'), 'QUOTA')
  assert.equal(httpFailure(429, 'slow down'), 'RATE_LIMIT')
  assert.equal(httpFailure(401, 'unauthorized'), 'AUTH')
  assert.equal(httpFailure(403, 'forbidden'), 'AUTH')
  assert.equal(httpFailure(408, 'timeout'), 'TIMEOUT')
  assert.equal(httpFailure(500, 'boom'), 'SERVER')
  assert.equal(httpFailure(503, 'boom'), 'SERVER')
  assert.equal(httpFailure(400, 'maximum context length exceeded'), 'CONTEXT_WINDOW_EXCEEDED')
  assert.equal(httpFailure(400, 'bad parameter'), 'PROVIDER_ERROR')
})

test('streamFailureCode prefers structured codes over quota wording in the message', () => {
  assert.equal(streamFailureCode({ code: 'rate_limit_exceeded', message: 'quota exceeded, slow down' }), 'RATE_LIMIT')
  assert.equal(streamFailureCode({ code: 'server_error', message: 'upstream' }), 'SERVER')
  assert.equal(streamFailureCode({ code: 'request_timeout' }), 'TIMEOUT')
  assert.equal(streamFailureCode({ code: 'insufficient_quota' }), 'QUOTA')
  assert.equal(streamFailureCode({ message: '余额不足' }), 'QUOTA')
  assert.equal(streamFailureCode({ message: 'context_length_exceeded' }), 'CONTEXT_WINDOW_EXCEEDED')
  assert.equal(streamFailureCode({ message: 'unexplained failure' }), 'PROVIDER_ERROR')
})

test('retryAfterMs parses seconds and clamps at zero; garbage is ignored', () => {
  assert.equal(retryAfterMs(new Headers({ 'retry-after': '2' })), 2000)
  assert.equal(retryAfterMs(new Headers({ 'retry-after': '0' })), 0)
  assert.equal(retryAfterMs(new Headers({ 'retry-after': 'soon' })), undefined)
  assert.equal(retryAfterMs(new Headers()), undefined)
  assert.equal(retryAfterMs(null), undefined)
  const future = new Date(Date.now() + 60_000).toUTCString()
  const parsed = retryAfterMs(new Headers({ 'retry-after': future }))
  assert.ok(Number.isFinite(parsed) && parsed > 0 && parsed <= 60_000, String(parsed))
})

// ── panel route: credential & JSON body hardening ────────────────────────────────────────────

function makeCtx() {
  const state = { tools: [], adapters: [], effectDisposers: [], routes: [], listeners: new Map(), emitted: [], credentials: null }
  const ctx = {
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    fiber: { entry: { id: 'qwen-token-plan-allin', options: { id: 'qwen-token-plan-allin' } } },
    llm: { registerAdapter(providers, adapter) { state.adapters.push({ providers, adapter }); return () => {} }, listProviders: () => [] },
    tools: { register(tool) { state.tools.push(tool); return () => {} } },
    on() { return () => {} },
    emit(...args) { state.emitted.push(args) },
    effect(fn) { const d = fn(); if (typeof d === 'function') state.effectDisposers.push(d); return d },
    get(key) { return state[key] },
    inject(deps, cb) { if (deps.includes('webServer') && state.webServer) cb(ctx); if (deps.includes('tools')) cb(ctx) },
  }
  state.webServer = { register(route) { state.routes.push(route); return () => {} } }
  return { ctx, state }
}
function makeRes() { return { status: 0, headers: {}, body: '', writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers) }, end(body) { this.body = String(body ?? '') } } }
function makeReq(method, url, body) {
  return {
    method, url, headers: { host: '127.0.0.1:3000' },
    async *[Symbol.asyncIterator]() {
      if (body instanceof Buffer) yield body
      else if (typeof body === 'string') yield body // exercises non-Buffer chunk coercion
      else if (body !== undefined) yield Buffer.from(JSON.stringify(body))
    },
  }
}
const disposeAll = (state) => { for (const off of state.effectDisposers.splice(0)) { try { off() } catch { /* best effort */ } } }

test('POST /credentials rejects malformed/empty keys server-side and never echoes the stored secret', async () => {
  const { ctx, state } = makeCtx()
  const writes = []
  const store = new Map()
  state.credentials = {
    async resolve(ref) { return store.has(ref) ? { value: store.get(ref), source: 'credential' } : undefined },
    async describe(ref) { return store.has(ref) ? { configured: true, writable: true, source: 'credential' } : { configured: false, writable: true } },
    async set(ref, value) { writes.push([ref, value]); store.set(ref, value) },
    async unset(ref) { writes.push([ref, null]); store.delete(ref) },
  }
  apply(ctx, { plan: 'auto', mediaTools: false, decisionTool: false, registerProvider: false })
  const handler = state.routes[0].handler
  const post = async (body) => {
    const res = makeRes()
    await handler(makeReq('POST', `${ROUTE_PREFIX}/credentials`, body), res)
    return { status: res.status, body: JSON.parse(res.body) }
  }
  try {
    let r = await post({ id: 'primary', action: 'set', value: 'sk-sp-abc\nX-Injected: 1' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, 'INVALID_KEY_CHARS')
    r = await post({ id: 'primary', action: 'set', value: '   ' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, 'EMPTY_KEY')
    r = await post({ id: 'primary', action: 'set', value: 'sk-sp-' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, 'WRONG_KEY_TYPE')
    r = await post({ id: 'bailian-mcp', action: 'set', value: 'sk-ws-abc def' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, 'INVALID_KEY_CHARS')
    r = await post({ id: 'aliyun-ak', action: 'set', value: '' })
    assert.equal(r.status, 400)
    assert.equal(r.body.error.code, 'EMPTY_KEY')
    // Prototype-named ids must not resolve to inherited Object.prototype members
    // (old code passed a function/object ref into credentials.set/unset).
    for (const id of ['constructor', '__proto__', 'toString', 'hasOwnProperty', 'prototype']) {
      r = await post({ id, action: 'set', value: 'sk-sp-valid-token-123456' })
      assert.equal(r.status, 400, 'set id ' + id + ' must be rejected')
      assert.equal(r.body.error.code, 'BAD_CREDENTIAL_ID', 'set id ' + id)
      r = await post({ id, action: 'remove' })
      assert.equal(r.status, 400, 'remove id ' + id + ' must be rejected')
      assert.equal(r.body.error.code, 'BAD_CREDENTIAL_ID', 'remove id ' + id)
    }
    r = await post({ id: 'aliyun-sk', action: 'set', value: 'secret\nline' })
    assert.equal(r.status, 400)
    assert.equal(writes.length, 0, 'rejected keys must never reach the credential store')

    r = await post({ id: 'primary', action: 'set', value: '  sk-sp-valid-token-123456  ' })
    assert.equal(r.status, 200)
    assert.deepEqual(writes[0], ['QWEN_TOKEN_PLAN_CN_API_KEY', 'sk-sp-valid-token-123456'])
    assert.equal(r.body.credentials.tokenPlan.configured, true)
    assert.equal(r.body.credentials.tokenPlan.masked.includes('valid-token'), false, 'only a short mask, never the full key')
    r = await post({ id: 'aliyun-ak', action: 'set', value: '  LTAI-abc  ' })
    assert.equal(r.status, 200)
    assert.deepEqual(writes[1], ['ALIBABA_CLOUD_ACCESS_KEY_ID', 'LTAI-abc'])
  } finally {
    disposeAll(state)
  }
})

test('panel routes map malformed JSON to 400 and oversized bodies to 413', async () => {
  const { ctx, state } = makeCtx()
  apply(ctx, { plan: 'auto', mediaTools: false, decisionTool: false, registerProvider: false })
  const handler = state.routes[0].handler
  try {
    let res = makeRes()
    await handler(makeReq('POST', `${ROUTE_PREFIX}/config`, '{not json'), res)
    assert.equal(res.status, 400)
    assert.equal(JSON.parse(res.body).error.code, 'BAD_JSON')

    res = makeRes()
    await handler(makeReq('POST', `${ROUTE_PREFIX}/refresh`, 'x'.repeat(300 * 1024)), res)
    assert.equal(res.status, 413)
    assert.equal(JSON.parse(res.body).error.code, 'BODY_TOO_LARGE')

    res = makeRes()
    await handler(makeReq('GET', `${ROUTE_PREFIX}/does-not-exist`), res)
    assert.equal(res.status, 404)
    assert.equal(JSON.parse(res.body).error.code, 'NOT_FOUND')
  } finally {
    disposeAll(state)
  }
})

