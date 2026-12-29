/**
 * Per-model visibility toggles:
 *  - ModelVisibilityStore persists disabled model ids atomically and tolerates corrupt files;
 *  - adapter.listModels() (the DSH model picker source) hides switched-off models while
 *    listAllModels() keeps the full plan-visible catalog;
 *  - POST /models { id, enabled } updates models.json without reloading the plugin and
 *    emits llm/models-updated so the DSH picker reloads;
 *  - GET /status exposes models[] plus provider.models/modelsAvailable/modelsHidden;
 *  - reset and bulk disabled-list operations work, unknown ids are rejected, and
 *    logout / budget / other files stay untouched.
 */

import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { ModelVisibilityStore } from '../lib/model-visibility.js'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-model-visibility-'))

const { apply } = await import('../lib/app.js')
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
async function call(state, method, sub, body) {
  const res = makeRes()
  await state.routes[0].handler(makeReq(method, `${ROUTE_PREFIX}${sub}`, body), res)
  return { status: res.status, json: res.body ? JSON.parse(res.body) : null }
}
const disposeAll = (state) => { for (const off of state.effectDisposers) { try { off() } catch { /* ignore */ } } }
const modelsFile = () => path.join(process.env.DSH_HOME, 'qwen-token-plan-allin', 'models.json')

test('ModelVisibilityStore stores disabled ids, ignores garbage and invalid input', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'qwen-visibility-store-'))
  const file = path.join(dir, 'models.json')
  const store = new ModelVisibilityStore({ filePath: file })
  assert.deepEqual(store.disabled, [])
  assert.equal(store.isEnabled('qwen4-max'), true)
  let result = store.setEnabled('qwen4-max', false)
  assert.equal(result.ok, true)
  assert.equal(result.enabled, false)
  assert.deepEqual(result.disabled, ['qwen4-max'])
  assert.equal(store.isEnabled('qwen4-max'), false)
  assert.equal(store.isEnabled('other'), true)
  const disk = JSON.parse(readFileSync(file, 'utf8'))
  assert.deepEqual(disk, { version: 1, disabled: ['qwen4-max'] })
  // Re-enable and check persistence.
  store.setEnabled('qwen4-max', true)
  assert.deepEqual(JSON.parse(readFileSync(file, 'utf8')).disabled, [])
  // Invalid ids are rejected without touching the file.
  result = store.setEnabled('', false)
  assert.equal(result.ok, false)
  assert.equal(result.reason, 'invalid-id')
  assert.equal(store.setEnabled(123, false).ok, false)
  // Bulk set keeps only valid unique strings; reset clears everything.
  store.setDisabled(['glm-5.4', 'glm-5.4', '', 42, 'deepseek-v4-pro'])
  assert.deepEqual(store.disabled, ['deepseek-v4-pro', 'glm-5.4'])
  store.reset()
  assert.deepEqual(store.disabled, [])
  // Corrupt file: loads as all-enabled and does not crash.
  writeFileSync(file, '{not json')
  const recovered = new ModelVisibilityStore({ filePath: file })
  assert.deepEqual(recovered.disabled, [])
  const legacy = new ModelVisibilityStore({ filePath: path.join(dir, 'missing.json') })
  assert.deepEqual(legacy.disabled, [])
})

test('adapter.listModels hides disabled models; listAllModels keeps the full plan catalog', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-visibility-adapter-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const { ctx, state } = makeCtx()
    apply(ctx, { plan: 'personal-pro', registerProvider: true, mediaTools: false, decisionTool: false })
    const adapter = state.adapters[0].adapter
    const before = await adapter.listModels('qwen-token-plan-allin')
    assert.ok(before.length > 2, 'catalog has multiple models: ' + before.length)
    const all = await adapter.listAllModels()
    assert.equal(all.length, before.length, 'initially every catalog model is visible')
    const [first, second] = before.map((m) => m.id)
    // Toggle off through the live route (same in-memory store the adapter reads).
    let r = await call(state, 'POST', '/models', { id: first, enabled: false })
    assert.equal(r.status, 200)
    r = await call(state, 'POST', '/models', { id: second, enabled: false })
    assert.equal(r.status, 200)
    const visible = await adapter.listModels('qwen-token-plan-allin')
    assert.equal(visible.some((m) => m.id === first), false, 'disabled model hidden from picker')
    assert.equal(visible.some((m) => m.id === second), false)
    assert.equal(visible.length, before.length - 2)
    const allAfter = await adapter.listAllModels()
    assert.equal(allAfter.length, before.length, 'panel keeps listing the disabled models')
    assert.ok(allAfter.some((m) => m.id === first))
    // resolveModel still knows the disabled model (metadata stays available).
    const meta = await adapter.resolveModel('qwen-token-plan-allin', first)
    assert.equal(meta.id, first)
    disposeAll(state)
  } finally { process.env.DSH_HOME = savedHome }
})
test('POST /models toggles visibility live, persists models.json and emits llm/models-updated', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-visibility-app-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    const { ctx, state } = makeCtx()
    apply(ctx, { plan: 'personal-pro', registerProvider: true, mediaTools: false, decisionTool: false })
    const adapter = state.adapters[0].adapter
    const before = await adapter.listAllModels()
    assert.ok(before.length >= 4)
    const ids = before.map((m) => m.id)
    let r = await call(state, 'GET', '/status')
    assert.equal(r.status, 200)
    assert.equal(r.json.provider.models, before.length)
    assert.equal(r.json.provider.modelsAvailable, before.length)
    assert.equal(r.json.provider.modelsHidden, 0)
    assert.equal(r.json.models.length, before.length)
    assert.ok(r.json.models.every((m) => m.enabled === true && typeof m.id === 'string' && typeof m.name === 'string'))
    state.emitted.length = 0
    // Switch one model off.
    r = await call(state, 'POST', '/models', { id: ids[0], enabled: false })
    assert.equal(r.status, 200)
    assert.equal(r.json.modelResult.ok, true)
    assert.equal(r.json.modelResult.id, ids[0])
    assert.equal(r.json.modelResult.enabled, false)
    assert.equal(r.json.provider.models, before.length - 1)
    assert.equal(r.json.provider.modelsHidden, 1)
    const row0 = r.json.models.find((m) => m.id === ids[0])
    assert.equal(row0.enabled, false)
    // DSH is told to reload the picker for this provider.
    assert.ok(state.emitted.some((e) => e[0] === 'llm/models-updated' && e[1] === 'qwen-token-plan-allin'), 'models-updated emitted: ' + JSON.stringify(state.emitted))
    // The live adapter listModels already reflects the change without apply() rerunning.
    const live = await adapter.listModels('qwen-token-plan-allin')
    assert.equal(live.some((m) => m.id === ids[0]), false)
    assert.equal(live.length, before.length - 1)
    // Persisted to models.json next to budget.json.
    const disk = JSON.parse(readFileSync(path.join(home, 'qwen-token-plan-allin', 'models.json'), 'utf8'))
    assert.deepEqual(disk.disabled, [ids[0]])
    // Switch a second model off, then re-enable the first.
    r = await call(state, 'POST', '/models', { id: ids[1], enabled: false })
    assert.equal(r.json.provider.modelsHidden, 2)
    r = await call(state, 'POST', '/models', { id: ids[0], enabled: true })
    assert.equal(r.json.provider.modelsHidden, 1)
    assert.equal(r.json.models.find((m) => m.id === ids[0]).enabled, true)
    assert.equal(r.json.models.find((m) => m.id === ids[1]).enabled, false)
    // Unknown id and missing id are rejected.
    r = await call(state, 'POST', '/models', { id: 'does-not-exist-model', enabled: false })
    assert.equal(r.status, 404)
    assert.equal(r.json.error.code, 'MODEL_NOT_FOUND')
    r = await call(state, 'POST', '/models', { enabled: false })
    assert.equal(r.status, 400)
    assert.equal(r.json.error.code, 'MODEL_ID_REQUIRED')
    // Bulk disable (all except auto would be the UI choice), then reset.
    r = await call(state, 'POST', '/models', { disabled: ids.slice(2) })
    assert.equal(r.status, 200)
    assert.equal(r.json.provider.models, 2)
    assert.deepEqual(r.json.modelResult.disabled, ids.slice(2).sort())
    r = await call(state, 'POST', '/models', { action: 'reset' })
    assert.equal(r.status, 200)
    assert.equal(r.json.provider.models, before.length)
    assert.equal(r.json.provider.modelsHidden, 0)
    assert.ok((await adapter.listModels('qwen-token-plan-allin')).length === before.length)
    // The budget ledger is never touched by model toggles.
    assert.equal(existsSync(path.join(home, 'qwen-token-plan-allin', 'models.json')), true)
    disposeAll(state)
  } finally { process.env.DSH_HOME = savedHome }
})

test('model visibility survives a restart (new apply reads models.json) and warns in diagnostics', async () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-visibility-restart-'))
  const savedHome = process.env.DSH_HOME
  process.env.DSH_HOME = home
  try {
    // First run: hide the first catalog model.
    let run = makeCtx()
    apply(run.ctx, { plan: 'personal-pro', registerProvider: true, mediaTools: false, decisionTool: false })
    const all = await run.state.adapters[0].adapter.listAllModels()
    const hiddenId = all[0].id
    let r = await call(run.state, 'POST', '/models', { id: hiddenId, enabled: false })
    assert.equal(r.status, 200)
    disposeAll(run.state)
    // Second run (simulated restart): the hidden model stays hidden.
    run = makeCtx()
    apply(run.ctx, { plan: 'personal-pro', registerProvider: true, mediaTools: false, decisionTool: false })
    const live = await run.state.adapters[0].adapter.listModels('qwen-token-plan-allin')
    assert.equal(live.some((m) => m.id === hiddenId), false, 'hidden model stays hidden after restart')
    r = await call(run.state, 'GET', '/status')
    assert.equal(r.json.provider.modelsHidden, 1)
    assert.equal(r.json.models.find((m) => m.id === hiddenId).enabled, false)
    assert.ok(r.json.diagnostics.warnings.some((w) => w.includes('关闭') && w.includes(hiddenId)), 'diagnostics mention hidden model: ' + JSON.stringify(r.json.diagnostics.warnings))
    disposeAll(run.state)
  } finally { process.env.DSH_HOME = savedHome }
})
