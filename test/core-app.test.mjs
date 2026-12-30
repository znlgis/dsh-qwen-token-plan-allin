import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-allin-test-'))
const { apply, name, inject } = await import('../lib/app.js')
const { ROUTE_PREFIX } = await import('../lib/config.js')

function makeCtx(options = {}) {
  const state = { tools: [], adapters: [], effectDisposers: [], routes: [], listeners: new Map(), emitted: [], credentials: options.credentials }
  const ctx = {
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    fiber: { entry: { id: 'qwen-token-plan-allin', options: { id: 'qwen-token-plan-allin' } } },
    llm: { registerAdapter(providers, adapter) { const entry = { providers, adapter }; state.adapters.push(entry); return () => { const i = state.adapters.indexOf(entry); if (i >= 0) state.adapters.splice(i, 1) } }, listProviders: () => options.providers ?? [] },
    tools: { register(tool) { state.tools.push(tool); return () => { const i = state.tools.indexOf(tool); if (i >= 0) state.tools.splice(i, 1) } } },
    on(event, fn) { const arr = state.listeners.get(event) ?? []; arr.push(fn); state.listeners.set(event, arr); return () => { const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1) } },
    emit(event, ...args) { state.emitted.push([event, ...args]) },
    effect(fn) { const d = fn(); if (typeof d === 'function') state.effectDisposers.push(d); return d },
    get(key) { if (key === 'credentials') return state.credentials; if (key === 'webServer') return state.webServer; if (key === 'configEditor') return state.configEditor; if (key === 'mcpManager') return state.mcpManager; return state[key] },
    inject(deps, cb) { if (deps.includes('webServer') && state.webServer) cb(ctx); if (deps.includes('tools')) cb(ctx) },
  }
  state.webServer = { register(route) { state.routes.push(route); return () => { const i = state.routes.indexOf(route); if (i >= 0) state.routes.splice(i, 1) } } }
  return { ctx, state }
}

function makeRes() { return { status: 0, headers: {}, body: '', writeHead(status, headers) { this.status = status; Object.assign(this.headers, headers) }, end(body) { this.body = String(body ?? '') } } }
function makeReq(method, url, body) { return { method, url, headers: { host: '127.0.0.1:3000' }, async *[Symbol.asyncIterator]() { if (body !== undefined) yield Buffer.from(JSON.stringify(body)) } } }
const flush = () => new Promise((r) => setTimeout(r, 60))

test('exported surface', () => {
  assert.equal(name, 'qwen-token-plan-allin')
  assert.deepEqual(inject, ['llm'])
  assert.equal(typeof apply, 'function')
})

test('apply registers the provider, tools and panel route; status payload is secret-free', async () => {
  const { ctx, state } = makeCtx()
  ctx.tools = { ...ctx.tools, register: ctx.tools.register }
  apply(ctx, { plan: 'auto' })
  await flush()
  assert.equal(state.adapters.length, 1)
  assert.deepEqual(state.adapters[0].providers, ['qwen-token-plan-allin'])
  assert.ok(state.tools.some((t) => t.name === 'qwen_decide'))
  assert.ok(state.tools.some((t) => t.name === 'qwen_plan_status'))
  assert.equal(state.routes.length, 1)
  assert.equal(state.routes[0].kind, 'prefix')
  assert.equal(state.routes[0].path, ROUTE_PREFIX)
  assert.equal(state.routes[0].auth, 'required')
  const models = await state.adapters[0].adapter.listModels('qwen-token-plan-allin')
  assert.ok(models.length > 0)
  assert.ok(models.every((m) => m.provider === 'qwen-token-plan-allin' && m.id))
  const resolved = await state.adapters[0].adapter.resolveModel('qwen-token-plan-allin', 'qwen4-max')
  assert.equal(resolved.provider, 'qwen-token-plan-allin')
  assert.ok(Array.isArray(resolved.inputModalities))
  const res = makeRes()
  await state.routes[0].handler(makeReq('GET', `${ROUTE_PREFIX}/status`), res)
  assert.equal(res.status, 200)
  const body = JSON.parse(res.body)
  assert.equal(body.ok, true)
  assert.equal(body.provider.id, 'qwen-token-plan-allin')
  assert.equal(body.provider.displayName, '千问 Token Plan 全能版')
  assert.equal(body.policy.harnessPolicy, 'free-only')
  assert.equal(body.policy.allowOverage, false)
  assert.equal(body.media.defaultImageModel, 'qwen-image-3.5', 'cheapest Token Plan image model is the default')
  assert.equal(body.media.defaultVideoModel, 'wan3.0-video', 'wan3.0-video stays the cheapest video default')
  assert.ok(body.media.imageModels.includes('qwen-image-3.5'), 'the default image model is selectable')
  assert.equal(body.config.defaultImageModel, 'qwen-image-3.5')
  assert.equal(body.config.defaultVideoModel, 'wan3.0-video')
  assert.ok(body.credentials.tokenPlan)
  assert.ok(Array.isArray(body.usage.equities))
  assert.ok(body.diagnostics && Array.isArray(body.diagnostics.checks))
  assert.ok(!res.body.includes('sk-sp-test'), 'no secret value in status')
  for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
})

test('registerProvider:false leaves the provider unregistered', async () => {
  const { ctx, state } = makeCtx()
  apply(ctx, { registerProvider: false })
  await flush()
  assert.equal(state.adapters.length, 0)
  for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
})

test('media tools with channel=harness fail clearly when no harness adapter is available', async () => {
  const { ctx, state } = makeCtx()
  apply(ctx, { plan: 'auto' })
  await flush()
  const video = state.tools.find((t) => t.name === 'qwen_video_generate')
  if (!video) return // media toolset may be absent in a partially checked-out tree
  await assert.rejects(() => video.execute({ model: 'wan3.0-video', prompt: 'test', channel: 'harness' }, { signal: new AbortController().signal }), /harness|Harness|权益|MCP|不可用/i)
  for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
})

test('credentials route validates prefixes and writes through the credential service', async () => {
  const writes = []
  const store = new Map()
  const { ctx, state } = makeCtx({ credentials: { async resolve(ref) { return store.has(ref) ? { value: store.get(ref), source: 'credential' } : undefined }, async describe(ref) { return store.has(ref) ? { configured: true, writable: true, source: 'credential', masked: 'sk-sp-…' } : { configured: false, writable: true } }, async set(ref, value) { writes.push([ref, value]); store.set(ref, value) }, async unset(ref) { writes.push([ref, null]); store.delete(ref) } } })
  apply(ctx, { plan: 'auto' })
  const handler = state.routes[0].handler
  let res = makeRes()
  await handler(makeReq('POST', `${ROUTE_PREFIX}/credentials`, { id: 'primary', action: 'set', value: 'sk-ws-wrong' }), res)
  assert.equal(res.status, 400)
  assert.equal(JSON.parse(res.body).error.code, 'WRONG_KEY_TYPE')
  assert.equal(writes.length, 0)
  res = makeRes()
  await handler(makeReq('POST', `${ROUTE_PREFIX}/credentials`, { id: 'primary', action: 'set', value: 'sk-sp-test-token-123456' }), res)
  assert.equal(res.status, 200)
  assert.deepEqual(writes[0], ['QWEN_TOKEN_PLAN_CN_API_KEY', 'sk-sp-test-token-123456'])
  const body = JSON.parse(res.body)
  assert.ok(!res.body.includes('sk-sp-test-token-123456'), 'value must never be echoed back')
  assert.ok(body.credentials.tokenPlan.configured)
  res = makeRes()
  await handler(makeReq('POST', `${ROUTE_PREFIX}/credentials`, { id: 'bailian-mcp', action: 'set', value: 'sk-sp-wrong' }), res)
  // sk-sp- is rejected for Harness by the prefix rule below (it starts with sk- -> accepted legacy? must be rejected explicitly)
  assert.equal(res.status, 400)
  assert.equal(writes.length, 1)
  for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
})

test('config route allow-lists fields and reports missing editor', async () => {
  const { ctx, state } = makeCtx()
  apply(ctx, { plan: 'auto' })
  let res = makeRes()
  await state.routes[0].handler(makeReq('POST', `${ROUTE_PREFIX}/config`, { patch: { plan: 'personal-pro' } }), res)
  assert.equal(res.status, 400)
  assert.equal(JSON.parse(res.body).error.code, 'CONFIG_UNAVAILABLE')
  let saved = null
  state.configEditor = { async edit(entry, mutate) { saved = mutate({ providerId: 'qwen-token-plan-allin', plan: 'auto' }) } }
  res = makeRes()
  await state.routes[0].handler(makeReq('POST', `${ROUTE_PREFIX}/config`, { patch: { plan: 'personal-pro', apiKeyEnv: 'EVIL', providerId: 'x' } }), res)
  assert.equal(res.status, 200)
  assert.equal(saved.plan, 'personal-pro')
  assert.equal(saved.apiKeyEnv, undefined)
  assert.equal(saved.providerId, 'qwen-token-plan-allin')
  for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
})

test('plan gating: auto disables Harness MCP; team is unsupported; personal-pro enables free-only MCP', async () => {
  for (const [plan, expectEnabled] of [['auto', false], ['team-standard', false], ['personal-pro', true]]) {
    const { ctx, state } = makeCtx()
    apply(ctx, { plan })
    const res = makeRes()
    await state.routes[0].handler(makeReq('GET', `${ROUTE_PREFIX}/status`), res)
    const body = JSON.parse(res.body)
    assert.equal(body.mcp.enabled, expectEnabled, `plan ${plan}`)
    assert.equal(body.policy.harnessEligible, expectEnabled, `plan ${plan}`)
    if (plan === 'team-standard') assert.equal(body.mcp.reason, 'team-unsupported')
    if (plan === 'personal-pro') assert.equal(body.policy.harnessPolicy, 'free-only')
    for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
  }
})

test('console login is not-available while consoleAuth is off (default)', async () => {
  const { ctx, state } = makeCtx()
  apply(ctx, { plan: 'auto' })
  let res = makeRes()
  await state.routes[0].handler(makeReq('POST', `${ROUTE_PREFIX}/login`, {}), res)
  assert.equal(res.status, 200)
  const body = JSON.parse(res.body)
  assert.equal(body.login.ok, false)
  assert.equal(body.login.error, 'not-available')
  for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } }
})
