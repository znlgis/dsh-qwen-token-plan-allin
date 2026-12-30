/**
 * Media configuration and registration tests: new-package defaults, model-list
 * additions (happywan, team qwen-image-2.0 pair), endpoint derivation, the
 * resolved-config keys the Host passes, recordPrompts and registerMediaToolset
 * (disposer, rollback and registration order).
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  AUDIO_LEAF,
  DEFAULT_ASR_BASE_URL,
  DEFAULT_ASR_MODEL,
  DEFAULT_BASE_URL,
  DEFAULT_MAX_AUDIO_BYTES,
  DEFAULT_MAX_AUDIO_INPUT_BYTES,
  DEFAULT_MODEL,
  DEFAULT_TTS_BASE_URL,
  DEFAULT_TTS_FORMAT,
  DEFAULT_TTS_MODEL,
  DEFAULT_TTS_SAMPLE_RATE,
  DEFAULT_VIDEO_BASE_URL,
  DEFAULT_VIDEO_MODEL,
  KNOWN_ASR_MODELS,
  KNOWN_MODELS,
  KNOWN_TTS_MODELS,
  KNOWN_VIDEO_MODELS,
  MEDIA_DIR_LEAVES,
  TEAM_IMAGE_MODELS,
  asrToolTimeoutMs,
  resolveConfig,
  ttsToolTimeoutMs,
} from '../src/config.js'
import { MEDIA_TOOL_NAMES, registerMediaToolset } from '../src/register.js'

test('the four service URLs default to the official Token Plan origin', () => {
  const config = resolveConfig({})
  for (const url of [config.baseUrl, config.videoBaseUrl, config.ttsBaseUrl, config.asrBaseUrl]) {
    assert.equal(url.startsWith('https://token-plan.maas.qianwenaiapi.com/'), true, url)
  }
  assert.equal(config.baseUrl, DEFAULT_BASE_URL)
  assert.equal(config.baseUrl.endsWith('/api/v1/services/aigc/multimodal-generation/generation'), true)
  assert.equal(config.videoBaseUrl, DEFAULT_VIDEO_BASE_URL)
  assert.equal(config.videoBaseUrl.endsWith('/api/v1/services/aigc/video-generation/video-synthesis'), true)
  assert.equal(config.ttsBaseUrl, DEFAULT_TTS_BASE_URL)
  assert.equal(config.ttsBaseUrl.endsWith('/api/v1/services/audio/tts/SpeechSynthesizer'), true)
  assert.equal(config.asrBaseUrl, DEFAULT_ASR_BASE_URL)
  assert.equal(config.asrBaseUrl.endsWith('/api/v1/services/aigc/multimodal-generation/generation'), true)
  assert.equal(config.apiKeyEnv, 'QWEN_TOKEN_PLAN_CN_API_KEY')
})

test('model lists cover the documented image, video, TTS and ASR models', () => {
  assert.equal(KNOWN_VIDEO_MODELS.includes('happywan'), true)
  assert.equal(KNOWN_VIDEO_MODELS.includes('wan3.0-video'), true)
  for (const horse of ['happyhorse-1.1-t2v', 'happyhorse-1.1-i2v', 'happyhorse-1.1-r2v']) assert.equal(KNOWN_VIDEO_MODELS.includes(horse), true, horse)
  // Team-only image models are part of the shared catalogue and labelled as team models.
  for (const teamModel of ['qwen-image-2.0', 'qwen-image-2.0-pro']) {
    assert.equal(KNOWN_MODELS.includes(teamModel), true, teamModel)
    assert.equal(TEAM_IMAGE_MODELS.includes(teamModel), true, teamModel)
  }
  assert.equal(KNOWN_MODELS.includes('qwen-image-3.0-pro'), true)
  assert.equal(KNOWN_MODELS.includes('wan2.7-image-pro'), true)
  assert.equal(KNOWN_MODELS.includes('qwen-image-3.5'), true)
  assert.deepEqual(KNOWN_TTS_MODELS, ['qwen-audio-3.0-tts-plus'])
  assert.deepEqual(KNOWN_ASR_MODELS, ['qwen-audio-3.0-asr-flash'])
  const config = resolveConfig({})
  assert.equal(config.defaultModel, 'qwen-image-3.5')
  assert.equal(config.defaultModel, DEFAULT_MODEL)
  assert.equal(config.defaultVideoModel, DEFAULT_VIDEO_MODEL)
  assert.equal(config.defaultTtsModel, DEFAULT_TTS_MODEL)
  assert.equal(config.defaultAsrModel, DEFAULT_ASR_MODEL)
  assert.equal(config.videoModels.includes('happywan'), true)
  assert.equal(config.imageModels.includes('qwen-image-2.0-pro'), true)
})

test('media defaults for TTS/ASR and the audio caps are resolved', () => {
  const config = resolveConfig({})
  assert.equal(DEFAULT_TTS_FORMAT, 'mp3')
  assert.equal(DEFAULT_TTS_SAMPLE_RATE, 22050)
  assert.equal(config.maxAudioBytes, DEFAULT_MAX_AUDIO_BYTES)
  assert.equal(config.maxAudioBytes, 32 * 1024 * 1024)
  assert.equal(config.maxAudioInputBytes, DEFAULT_MAX_AUDIO_INPUT_BYTES)
  assert.equal(config.maxAudioInputBytes, 20 * 1024 * 1024)
  assert.equal(config.recordPrompts, true)
  assert.equal(config.ttsTimeoutMs, 120_000)
  assert.equal(config.asrTimeoutMs, 120_000)
  assert.equal(AUDIO_LEAF, 'qwen-audio')
  assert.equal(MEDIA_DIR_LEAVES.includes('qwen-images'), true)
  assert.equal(MEDIA_DIR_LEAVES.includes('qwen-videos'), true)
  assert.equal(MEDIA_DIR_LEAVES.includes('qwen-audio'), true)
  assert.equal(MEDIA_DIR_LEAVES.includes('qwen-media-output'), true)
  const raised = resolveConfig({ ttsTimeoutMs: 5000, asrTimeoutMs: 6000, maxAudioBytes: 1024, maxAudioInputBytes: 512, recordPrompts: false })
  assert.equal(raised.ttsTimeoutMs, 5000)
  assert.equal(raised.asrTimeoutMs, 6000)
  assert.equal(raised.maxAudioBytes, 1024)
  assert.equal(raised.maxAudioInputBytes, 512)
  assert.equal(raised.recordPrompts, false)
  assert.equal(ttsToolTimeoutMs(raised) > raised.ttsTimeoutMs, true)
  assert.equal(asrToolTimeoutMs(raised) > raised.asrTimeoutMs, true)
})

test('a Host endpoint or origin moves only the defaults; explicit URLs still win', () => {
  const fromEndpoint = resolveConfig({ endpoint: 'https://compat.example/compatible-mode/v1/responses' })
  assert.equal(fromEndpoint.baseUrl, 'https://compat.example/api/v1/services/aigc/multimodal-generation/generation')
  assert.equal(fromEndpoint.videoBaseUrl, 'https://compat.example/api/v1/services/aigc/video-generation/video-synthesis')
  assert.equal(fromEndpoint.ttsBaseUrl, 'https://compat.example/api/v1/services/audio/tts/SpeechSynthesizer')
  assert.equal(fromEndpoint.asrBaseUrl, 'https://compat.example/api/v1/services/aigc/multimodal-generation/generation')
  // The official compatible-mode endpoint derives the official defaults.
  const official = resolveConfig({ endpoint: 'https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/responses' })
  assert.equal(official.baseUrl, DEFAULT_BASE_URL)
  assert.equal(official.ttsBaseUrl, DEFAULT_TTS_BASE_URL)
  const explicit = resolveConfig({
    endpoint: 'https://compat.example/compatible-mode/v1/responses',
    baseUrl: 'https://images.example/gen',
    ttsBaseUrl: 'https://tts.example/synth',
  })
  assert.equal(explicit.baseUrl, 'https://images.example/gen')
  assert.equal(explicit.ttsBaseUrl, 'https://tts.example/synth')
  assert.equal(explicit.videoBaseUrl, 'https://compat.example/api/v1/services/aigc/video-generation/video-synthesis')
  const origin = resolveConfig({ origin: 'https://origin.example/', endpoint: 'https://ignored.example/x' })
  assert.equal(origin.baseUrl.startsWith('https://origin.example/'), true)
  // A malformed endpoint leaves the official defaults untouched.
  const malformed = resolveConfig({ endpoint: 'not a url' })
  assert.equal(malformed.baseUrl, DEFAULT_BASE_URL)
})

test('resolved Host config keys are accepted alongside the baseline spellings', () => {
  // Mirrors the shape lib/config.js passes into registerMediaToolset.
  const hostConfig = resolveConfig({
    apiKeyEnv: 'QWEN_TOKEN_PLAN_CN_API_KEY',
    imageModels: ['qwen-image-3.0-pro', 'wan2.7-image-pro', 'qwen-image-2.0-pro', 'qwen-image-2.0'],
    videoModels: ['wan3.0-video', 'happyhorse-1.1-t2v', 'happyhorse-1.1-i2v', 'happyhorse-1.1-r2v', 'happywan'],
    ttsModels: ['qwen-audio-3.0-tts-plus'],
    asrModels: ['qwen-audio-3.0-asr-flash'],
    defaultImageModel: 'wan2.7-image-pro',
    defaultVideoModel: 'wan3.0-video',
    defaultTtsModel: 'qwen-audio-3.0-tts-plus',
    defaultAsrModel: 'qwen-audio-3.0-asr-flash',
    outputDir: 'out',
    recordPrompts: false,
    maxAudioBytes: 2048,
    requestTimeoutMs: 60_000,
    videoPollIntervalMs: 50,
    videoWaitMs: 1000,
    timeoutMs: 110_000,
  })
  assert.equal(hostConfig.defaultModel, 'wan2.7-image-pro')
  assert.deepEqual(hostConfig.imageModels, ['qwen-image-3.0-pro', 'wan2.7-image-pro', 'qwen-image-2.0-pro', 'qwen-image-2.0'])
  assert.equal(hostConfig.videoModels.includes('happywan'), true)
  assert.equal(hostConfig.outputDir, 'out')
  assert.equal(hostConfig.recordPrompts, false)
  assert.equal(hostConfig.maxAudioBytes, 2048)
  // ttsTimeoutMs/asrTimeoutMs fall back to the Host requestTimeoutMs when unset.
  assert.equal(hostConfig.ttsTimeoutMs, 60_000)
  assert.equal(hostConfig.asrTimeoutMs, 60_000)
  // defaultModel wins over defaultImageModel when both are present (baseline contract).
  const both = resolveConfig({ defaultModel: 'qwen-image-3.0-pro', defaultImageModel: 'wan2.7-image-pro' })
  assert.equal(both.defaultModel, 'qwen-image-3.0-pro')
  // Custom model lists become the allow-list used by the argument parsers.
  const custom = resolveConfig({ imageModels: ['qwen-image-3.0-pro'], videoModels: ['happywan'], ttsModels: ['qwen-audio-3.0-tts-plus'], asrModels: ['qwen-audio-3.0-asr-flash'] })
  assert.deepEqual(custom.imageModels, ['qwen-image-3.0-pro'])
  assert.deepEqual(custom.videoModels, ['happywan'])
})

test('registerMediaToolset registers all six tools and returns a working disposer', () => {
  const tools = {}
  const order = []
  const removed = []
  const ctx = {
    get: () => undefined,
    tools: {
      register: (definition) => {
        order.push(definition.name)
        tools[definition.name] = definition
        return () => { removed.push(definition.name); delete tools[definition.name] }
      },
    },
  }
  const dispose = registerMediaToolset(ctx, {}, {})
  assert.deepEqual(order, [...MEDIA_TOOL_NAMES])
  assert.deepEqual(Object.keys(tools).sort(), [...MEDIA_TOOL_NAMES].sort())
  for (const definition of Object.values(tools)) {
    assert.equal(typeof definition.execute, 'function')
    assert.equal(Number.isInteger(definition.timeoutMs) && definition.timeoutMs > 0, true, definition.name)
  }
  assert.equal(typeof dispose, 'function')
  dispose()
  assert.deepEqual(Object.keys(tools), [])
  assert.deepEqual(removed.sort(), [...MEDIA_TOOL_NAMES].sort())
  dispose() // idempotent: a second call removes nothing
  assert.equal(removed.length, MEDIA_TOOL_NAMES.length)
})

test('registerMediaToolset rolls back already-registered tools when one registration fails', () => {
  const registered = []
  const removed = []
  let count = 0
  const ctx = {
    get: () => undefined,
    tools: {
      register: (definition) => {
        count += 1
        if (count === 4) throw new Error('registry rejected tts')
        registered.push(definition.name)
        return () => removed.push(definition.name)
      },
    },
  }
  assert.throws(() => registerMediaToolset(ctx, {}, {}), /registry rejected tts/u)
  assert.deepEqual(registered, ['qwen_image_generate', 'qwen_video_generate', 'qwen_tts_synthesize'])
  assert.deepEqual(removed.sort(), [...registered].sort())
})

test('registerMediaToolset accepts the alternative disposer shapes and validates its ctx', () => {
  const removed = []
  const disposerObject = { dispose: () => removed.push('object') }
  const ctx = {
    get: () => undefined,
    tools: {
      register: (definition) => (definition.name === 'qwen_image_generate' ? disposerObject : () => removed.push(definition.name)),
    },
  }
  const dispose = registerMediaToolset(ctx, {}, {})
  dispose()
  assert.equal(removed.includes('object'), true)
  assert.equal(removed.includes('qwen_media_list'), true)
  assert.throws(() => registerMediaToolset(null, {}, {}), TypeError)
  assert.throws(() => registerMediaToolset({}, {}, {}), TypeError)
  assert.throws(() => registerMediaToolset({ tools: {} }, {}, {}), TypeError)
})

test('registerMediaToolset passes deps through so auto stays on Credits and harness refuses when disabled', async () => {
  const tools = {}
  const ctx = {
    get: (name) => {
      if (name === 'credentials') return { resolve: async () => ({ value: 'sk-sp-test' }) }
      if (name === 'workingDirectory') return { ensure: async () => process.cwd() }
      return undefined
    },
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  // Mirrors the Host: Harness is disabled for V1 media, so auto must report the fallback.
  const dispose = registerMediaToolset(ctx, {}, { fetch: async () => { throw new Error('no request expected') }, harnessAvailable: () => false })
  const outcome = await tools.qwen_tts_synthesize.execute({ text: 'hi', channel: 'harness' }, { agent: { id: 'a', options: {}, session: {} } })
    .then(() => undefined, (error) => error)
  assert.equal(outcome?.code, 'QWEN_HARNESS_UNAVAILABLE')
  const autoOutcome = await tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/a.mp3', channel: 'auto' }, { agent: { id: 'a', options: {}, session: {} } })
    .then(() => undefined, (error) => error)
  // No real request is expected: the injected fetch throws before any network use,
  // and the ASR transport wraps that as its network error without retrying.
  assert.equal(autoOutcome?.code, 'QWEN_ASR_NETWORK')
  assert.equal(autoOutcome.message.includes('no request expected'), true)
  dispose()
})
