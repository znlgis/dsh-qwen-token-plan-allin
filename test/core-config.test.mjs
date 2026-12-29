import test from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig, planSpecCode, isTeamPlan, PROVIDER_ID, OFFICIAL_RESPONSES, OFFICIAL_IMAGE, OFFICIAL_TTS, OFFICIAL_DECISION, HARVEST_POLICY, EDITABLE_CONFIG_KEYS, DEFAULT_IMAGE_MODELS } from '../lib/config.js'

test('defaults are safe and target the official Token Plan origin', () => {
  const c = resolveConfig({})
  assert.equal(c.providerId, PROVIDER_ID)
  assert.equal(c.providerId, 'qwen-token-plan-allin')
  assert.equal(c.apiKeyEnv, 'QWEN_TOKEN_PLAN_CN_API_KEY')
  assert.equal(c.bailianApiKeyEnv, 'BAILIAN_PAYG_API_KEY')
  assert.equal(c.endpoint, OFFICIAL_RESPONSES)
  assert.equal(c.endpoint, 'https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/responses')
  assert.equal(OFFICIAL_IMAGE, 'https://token-plan.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation')
  assert.equal(OFFICIAL_TTS, 'https://token-plan.maas.qianwenaiapi.com/api/v1/services/audio/tts/SpeechSynthesizer')
  assert.equal(OFFICIAL_DECISION, 'https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/systemone')
  assert.equal(c.harnessPolicy, HARVEST_POLICY.FREE_ONLY)
  assert.equal(c.allowOverage, false)
  assert.equal(c.consoleAuth, false)
  assert.equal(c.registerProvider, true)
  assert.equal(c.mcpToolLoading, 'on-demand')
  assert.equal(c.plan, 'auto')
  assert.equal(c.recordPrompts, true)
  assert.equal(c.defaultImageModel, 'wan2.7-image-pro')
  assert.ok(DEFAULT_IMAGE_MODELS.includes('qwen-image-3.0-pro'))
  assert.ok(c.videoModels.includes('happywan'))
  assert.equal(c.defaultTtsModel, 'qwen-audio-3.0-tts-plus')
  assert.equal(c.defaultAsrModel, 'qwen-audio-3.0-asr-flash')
})

test('plan helpers map selectors correctly', () => {
  assert.equal(planSpecCode('personal-standard'), 'standard')
  assert.equal(planSpecCode('personal-pro'), 'pro')
  assert.equal(planSpecCode('personal-lite'), 'lite')
  assert.equal(planSpecCode('team-advanced'), 'team')
  assert.equal(planSpecCode('auto'), '')
  assert.equal(isTeamPlan('team-premium'), true)
  assert.equal(isTeamPlan('personal-pro'), false)
})

test('unknown or malformed config values fall back', () => {
  const c = resolveConfig({ plan: 'bogus', harnessPolicy: 'whatever', budgets: { tts: 50, garbage: 9 }, mcpToolLoading: 'fast', catalogRefreshMinutes: -3, defaultImageModel: '  ', billingDay: 40 })
  assert.equal(c.plan, 'auto')
  assert.equal(c.harnessPolicy, 'free-only')
  assert.equal(c.budgets.tts, 50)
  assert.equal(c.mcpToolLoading, 'on-demand')
  assert.equal(c.catalogRefreshMinutes, 30)
  assert.equal(c.defaultImageModel, 'wan2.7-image-pro')
  assert.equal(c.billingDay, 0)
})

test('overage requires explicit opt-in and editable keys are allow-listed', () => {
  const c = resolveConfig({ harnessPolicy: 'allow-overage' })
  assert.equal(c.harnessPolicy, 'allow-overage')
  assert.ok(EDITABLE_CONFIG_KEYS.includes('plan'))
  assert.ok(!EDITABLE_CONFIG_KEYS.includes('apiKeyEnv'))
  assert.ok(!EDITABLE_CONFIG_KEYS.includes('providerId'))
})
