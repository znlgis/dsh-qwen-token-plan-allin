import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-catalog-context-'))
const { DynamicCatalog, BUILTIN_CATALOG } = await import('../lib/catalog.js')
const { QwenTokenPlanAdapter } = await import('../lib/adapter.js')

const provider = 'qwen-token-plan-allin'
function makeAdapter(catalog) {
  return new QwenTokenPlanAdapter({
    ctx: { get: () => undefined },
    catalog,
    providerId: provider,
    displayName: 'Qwen Token Plan',
    apiKeyEnv: 'CORE_CATALOG_TEST_KEY',
    endpoint: 'https://example.invalid/v1/responses',
    harnessMode: { mode: 'none' },
    pluginName: 'qwen-catalog-context-test',
  })
}

test('built-in catalog: auto declares contextWindow and maxTokens like every chat model', () => {
  const auto = BUILTIN_CATALOG.models.find((model) => model.id === 'auto')
  assert.ok(auto, 'auto model exists in built-in catalog')
  assert.equal(auto.contextWindow, 1000000)
  assert.equal(auto.maxTokens, 131072)
  for (const model of BUILTIN_CATALOG.models) {
    assert.ok(Number.isInteger(model.contextWindow) && model.contextWindow > 0, `${model.id} contextWindow`)
    assert.ok(Number.isInteger(model.maxTokens) && model.maxTokens > 0, `${model.id} maxTokens`)
    assert.ok(model.maxTokens <= model.contextWindow, `${model.id} maxTokens <= contextWindow`)
  }
})

test('adapter.resolveModel exposes context capacity for auto (unblocks DSH model-switch compaction)', async () => {
  const catalog = new DynamicCatalog({ modelsUrl: 'https://example.invalid/models', overrides: [], excludes: [] })
  const adapter = makeAdapter(catalog)
  const resolved = await adapter.resolveModel(provider, 'auto')
  assert.deepEqual(resolved.context, { contextWindow: 1000000 })
  assert.equal(resolved.defaultMaxTokens, 131072)
})

test('DynamicCatalog backfills missing context metadata on stale cached models', () => {
  const home = mkdtempSync(path.join(os.tmpdir(), 'qwen-catalog-cache-'))
  const cacheFile = path.join(home, 'catalog-cache.json')
  const staleAuto = {
    id: 'auto',
    brand: '千问',
    capabilities: '智能路由：按请求自动选择模型、文本生成',
    reasoning: false,
    input: ['text'],
    harnessTools: [],
  }
  writeFileSync(cacheFile, JSON.stringify({
    version: 1,
    source: 'live',
    syncedAt: '2026-12-30T03:33:47.000Z',
    modelsUrl: 'https://example.invalid/models',
    models: [staleAuto],
    nonChatIds: [],
    probes: {},
  }))
  const catalog = new DynamicCatalog({ modelsUrl: 'https://example.invalid/models', cacheFile, overrides: [], excludes: [] })
  assert.equal(catalog.source, 'cache')
  const auto = catalog.find('auto')
  assert.equal(auto.contextWindow, 1000000)
  assert.equal(auto.maxTokens, 131072)
})
