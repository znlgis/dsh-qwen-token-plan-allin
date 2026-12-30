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
  assert.equal(c.defaultImageModel, 'qwen-image-3.5')
  assert.ok(DEFAULT_IMAGE_MODELS.includes('qwen-image-3.0-pro'))
  assert.ok(DEFAULT_IMAGE_MODELS.includes('qwen-image-3.5'))
  assert.ok(c.videoModels.includes('happywan'))
  assert.equal(c.defaultVideoModel, 'wan3.0-video')
  assert.equal(c.defaultTtsModel, 'qwen-audio-3.0-tts-plus')
  assert.equal(c.defaultAsrModel, 'qwen-audio-3.0-asr-flash')
  // 套餐 Credits 与 Harness 权益额度共用同一刷新周期，默认 10 分钟。
  assert.equal(c.quotaRefreshMinutes, 10)
  assert.ok(!('tierRefreshHours' in c), 'legacy tierRefreshHours is not emitted')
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
  assert.equal(c.defaultImageModel, 'qwen-image-3.5')
  assert.equal(c.billingDay, 0)
})

test('overage requires explicit opt-in and editable keys are allow-listed', () => {
  const c = resolveConfig({ harnessPolicy: 'allow-overage' })
  assert.equal(c.harnessPolicy, 'allow-overage')
  assert.ok(EDITABLE_CONFIG_KEYS.includes('plan'))
  assert.ok(EDITABLE_CONFIG_KEYS.includes('quotaRefreshMinutes'))
  assert.ok(!EDITABLE_CONFIG_KEYS.includes('apiKeyEnv'))
  assert.ok(!EDITABLE_CONFIG_KEYS.includes('providerId'))
})

test('quotaRefreshMinutes normalizes input and migrates the legacy tierRefreshHours key', () => {
  // Explicit minutes: rounded, floored at 1 minute (keeps the 10-minute default safe).
  assert.equal(resolveConfig({ quotaRefreshMinutes: 10 }).quotaRefreshMinutes, 10)
  assert.equal(resolveConfig({ quotaRefreshMinutes: 15 }).quotaRefreshMinutes, 15)
  assert.equal(resolveConfig({ quotaRefreshMinutes: 1 }).quotaRefreshMinutes, 1)
  assert.equal(resolveConfig({ quotaRefreshMinutes: '10' }).quotaRefreshMinutes, 10)
  assert.equal(resolveConfig({ quotaRefreshMinutes: 10.6 }).quotaRefreshMinutes, 11)
  assert.equal(resolveConfig({ quotaRefreshMinutes: 0.2 }).quotaRefreshMinutes, 1, 'below the one-minute floor clamps to 1')
  assert.equal(resolveConfig({ quotaRefreshMinutes: -5 }).quotaRefreshMinutes, 10, 'negative falls back to default')
  assert.equal(resolveConfig({ quotaRefreshMinutes: 'bad' }).quotaRefreshMinutes, 10, 'non-numeric falls back to default')
  for (const bad of [true, false, null, '', '   ', {}, []]) {
    assert.equal(resolveConfig({ quotaRefreshMinutes: bad }).quotaRefreshMinutes, 10, 'invalid value ' + JSON.stringify(bad) + ' falls back to default')
    assert.equal(resolveConfig({ tierRefreshHours: bad }).quotaRefreshMinutes, 10, 'invalid legacy value ' + JSON.stringify(bad) + ' is ignored')
  }
  // Legacy tierRefreshHours keeps working when quotaRefreshMinutes is absent.
  assert.equal(resolveConfig({ tierRefreshHours: 1 }).quotaRefreshMinutes, 60)
  assert.equal(resolveConfig({ tierRefreshHours: 0.5 }).quotaRefreshMinutes, 30)
  assert.equal(resolveConfig({ tierRefreshHours: 0.1 }).quotaRefreshMinutes, 6)
  // The new explicit key wins over the legacy one.
  assert.equal(resolveConfig({ quotaRefreshMinutes: 10, tierRefreshHours: 1 }).quotaRefreshMinutes, 10)
})
