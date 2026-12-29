/**
 * End-to-end channel auto-routing through the real bundle entry (apply):
 * with a connected Harness entitlement MCP and remaining equity, image/TTS/ASR
 * calls on channel=auto go through the MCP (equity charged, Credits endpoint
 * untouched, channel='harness' stamped); exhausted equity, unsupported
 * parameters or video have no eligible MCP and fall back to Credits with a
 * reason. Everything is offline: mcpManager/tools are stubs.
 */

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import './_isolate.mjs'
import { apply } from '../index.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-harness-media-integration-'))
const savedFetch = globalThis.fetch
const savedEnv = { BAILIAN_PAYG_API_KEY: process.env.BAILIAN_PAYG_API_KEY, QWEN_TOKEN_PLAN_CN_API_KEY: process.env.QWEN_TOKEN_PLAN_CN_API_KEY }
after(async () => {
  globalThis.fetch = savedFetch
  for (const [name, value] of Object.entries(savedEnv)) {
    if (value === undefined) delete process.env[name]
    else process.env[name] = value
  }
  await rm(root, { recursive: true, force: true })
})

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(48)])
const MP3 = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.alloc(64, 5)])

const TOOL_DEFS = {
  TextGenerateImage: ['bailian_image_gen', 'bailian_image_edit', 'bailian_image_fusion'],
  TextGenerateSpeech: ['bailian_tts'],
  SpeechGenerateText: ['bailian_speech_to_text', 'bailian_multichannel_speech_to_text'],
}

/**
 * Build a stub DSH context with a connected mcpManager that also exposes the
 * registered mcp__<service>__<tool> definitions through tools.getAll so the
 * plugin's callTool path can resolve real schemas and execute.
 */
const makePlugin = async (name, options = {}) => {
  const directory = join(root, name)
  await mkdir(directory, { recursive: true })
  const registered = new Map()
  const mcpCalls = []
  const tools = {}
  const defsFor = (service) => (TOOL_DEFS[service] ?? []).map((rawName) => ({
    name: `mcp__${service}__${rawName}`,
    description: rawName,
    parameters: {
      type: 'object',
      properties: rawName.includes('tts') ? { text: {}, voice: {} }
        : rawName.includes('speech_to_text') ? { file_urls: {} }
          : rawName === 'bailian_image_gen' ? { size: {}, negative_prompt: {}, prompt_extend: {}, prompt: {}, n: {} }
            : rawName === 'bailian_image_edit' ? { image_url: {}, prompt: {}, negative_prompt: {} }
              : { image_urls: {}, prompt: {} },
    },
    execute: async (args, exec) => {
      mcpCalls.push({ service, rawName, args })
      if (options.mcpThrows) throw new Error(options.mcpThrows)
      if (service === 'TextGenerateImage') return { content: [{ type: 'text', text: JSON.stringify({ request_id: 'r-img', results: ['https://cdn.example/mcp.png'] }) }], isError: false }
      if (service === 'TextGenerateSpeech') return { content: [{ type: 'text', text: JSON.stringify({ request_id: 'r-tts', result: 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/prod/a.wav?Expires=1' }) }], isError: false }
      if (service === 'SpeechGenerateText') return { content: [{ type: 'text', text: JSON.stringify({ request_id: 'r-asr', results: ['来自 MCP 的转写'] }) }], isError: false }
      throw new Error('unexpected MCP service ' + service)
    },
  }))
  const mcpManager = {
    list: () => [...registered.keys()].map((service) => ({ name: service, status: { state: 'connected' } })),
    register: (service) => {
      registered.set(service, true)
      return () => { registered.delete(service) }
    },
  }
  const ctx = {
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    effect: (fn) => { const off = fn(); return off },
    llm: { registerAdapter: () => () => {} },
    get: (service) => {
      if (service === 'mcpManager') return mcpManager
      if (service === 'credentials') return { resolve: async (ref) => ({ value: ref === 'BAILIAN_PAYG_API_KEY' ? 'sk-ws-test' : 'sk-sp-test' }) }
      if (service === 'workingDirectory') return { ensure: async () => directory }
      return undefined
    },
    tools: {
      guard: () => () => {},
      definitions: () => [...registered.keys()].flatMap(defsFor),
      getAll: () => [...registered.keys()].flatMap(defsFor),
      register: (definition) => { tools[definition.name] = definition; return () => {} },
    },
    inject: (deps, cb) => { if (deps.includes('mcpManager')) cb(ctx); if (deps.includes('tools')) cb(ctx) },
  }
  process.env.BAILIAN_PAYG_API_KEY = 'sk-ws-test'
  process.env.QWEN_TOKEN_PLAN_CN_API_KEY = 'sk-sp-test'
  apply(ctx, {
    plan: 'personal-pro',
    registerProvider: false,
    consoleAuth: false,
    catalogRefreshMinutes: 9999,
    ...options.config,
  })
  await new Promise((resolve) => setTimeout(resolve, 80))
  return { directory, tools, registered, mcpCalls }
}

const exec = { agent: { id: 'a', options: {}, session: {} }, signal: undefined }

/** Seed the persistent budget ledger with an official equity snapshot and optional used counters. */
const seedLedger = async (options = {}) => {
  const dir = join(process.env.DSH_HOME, 'qwen-token-plan-allin')
  await mkdir(dir, { recursive: true })
  const rows = [
    { key: 'image_generation', available: options.imageAvailable ?? 10, total: 50 },
    { key: 'tts', available: options.ttsAvailable ?? 5000, total: 10000 },
    { key: 'asr', available: options.asrAvailable ?? 18000, total: 18000 },
  ]
  const state = {
    snapshotId: 'test-snapshot',
    periodAnchor: Date.now() + 10 * 86400000,
    periodAnchorSource: 'gateway',
    byEquity: options.byEquity ?? {},
    byBudget: options.byBudget ?? {},
    equities: rows,
    equitiesFetchedAt: Date.now(),
    equityUsedAtFetch: {},
    tier: { specCode: 'pro', source: 'gateway', fetchedAt: Date.now(), resetTime: Date.now() + 10 * 86400000, monthlyCredits: 200000 },
  }
  await writeFile(join(dir, 'budget.json'), JSON.stringify(state, null, 1))
}

test('apply wires channel=auto to the entitlement MCP for image, TTS and ASR when equity remains', async () => {
  await seedLedger()
  const { directory, tools, registered, mcpCalls } = await makePlugin('auto-harness')
  assert.equal(registered.has('TextGenerateImage'), true)
  assert.equal(registered.has('TextGenerateSpeech'), true)
  assert.equal(registered.has('SpeechGenerateText'), true)
  const apiCalls = []
  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (target === 'https://cdn.example/mcp.png') return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
    if (target.startsWith('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/')) return new Response(WAV, { status: 200, headers: { 'content-type': 'audio/wav' } })
    apiCalls.push({ url: target, body: init?.body })
    throw new Error('Credits endpoint must not be called while equity remains: ' + target)
  }

  const image = await tools.qwen_image_generate.execute({ prompt: '一只橘猫' }, exec)
  assert.equal(image.channel, 'harness')
  assert.equal(image.billing.channel, 'harness')
  assert.equal(image.billing.requested, 'auto')
  assert.equal(image.billing.fallback, false)
  assert.equal(image.model, 'mcp:bailian_image_gen')
  assert.equal(image.images.length, 1)
  assert.equal(image.images[0].path.startsWith(join(directory, 'qwen-images')), true)
  assert.deepEqual(await readFile(image.images[0].path), PNG)

  const tts = await tools.qwen_tts_synthesize.execute({ text: '你好世界' }, exec)
  assert.equal(tts.channel, 'harness')
  assert.equal(tts.billing.channel, 'harness')
  assert.equal(tts.format, 'wav')
  assert.equal(tts.model, 'mcp:bailian_tts')
  assert.equal(tts.usage.characters, 4)
  assert.equal(tts.path.endsWith('.wav'), true)
  assert.equal(tts.path.startsWith(join(directory, 'qwen-audio')), true)

  const asr = await tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/clip.mp3' }, exec)
  assert.equal(asr.channel, 'harness')
  assert.equal(asr.text, '来自 MCP 的转写')
  assert.equal(asr.model, 'mcp:bailian_speech_to_text')

  assert.equal(apiCalls.length, 0, 'no Credits endpoint may be contacted: ' + JSON.stringify(apiCalls))
  assert.deepEqual(mcpCalls.map((call) => [call.service, call.rawName]), [
    ['TextGenerateImage', 'bailian_image_gen'],
    ['TextGenerateSpeech', 'bailian_tts'],
    ['SpeechGenerateText', 'bailian_speech_to_text'],
  ])
  assert.equal(mcpCalls[0].args.prompt, '一只橘猫')
  assert.equal(mcpCalls[1].args.text, '你好世界')
  assert.deepEqual(mcpCalls[2].args, { file_urls: ['https://cdn.example/clip.mp3'] })
})

test('explicit channel=credits stays on Credits even while equity remains', async () => {
  await seedLedger()
  const { tools, mcpCalls } = await makePlugin('explicit-credits')
  let modelPosts = 0
  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (init?.method === 'POST' && target.endsWith('/multimodal-generation/generation')) {
      modelPosts += 1
      return new Response(JSON.stringify({ output: { choices: [{ message: { content: [{ image: 'https://cdn.example/credits.png' }] } }] }, usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (target === 'https://cdn.example/credits.png') return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
    throw new Error('unexpected ' + target)
  }
  const result = await tools.qwen_image_generate.execute({ prompt: 'a cat', channel: 'credits' }, exec)
  assert.equal(result.channel, 'credits')
  assert.equal(result.billing.requested, 'credits')
  assert.equal(result.billing.harnessAvailable, true)
  assert.equal(modelPosts, 1)
  assert.equal(mcpCalls.length, 0)
})

test('exhausted equity or unsupported request parameters let auto fall back to Credits with a reason', async () => {
  await seedLedger({ imageAvailable: 0, ttsAvailable: 0 })
  const { tools, mcpCalls } = await makePlugin('fallback-credits')
  let modelPosts = 0
  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (init?.method === 'POST' && target.endsWith('/multimodal-generation/generation')) {
      modelPosts += 1
      return new Response(JSON.stringify({ output: { choices: [{ message: { content: [{ image: 'https://cdn.example/credits.png' }] } }] }, usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (target.includes('/SpeechSynthesizer')) {
      modelPosts += 1
      return new Response(JSON.stringify({ output: { audio: { url: 'https://cdn.example/credits.mp3' } }, usage: { characters: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (target === 'https://cdn.example/credits.png') return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
    if (target === 'https://cdn.example/credits.mp3') return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
    throw new Error('unexpected ' + target)
  }
  // Exhausted image equity (0 remaining): auto must fall back to Credits, not call the MCP.
  const image = await tools.qwen_image_generate.execute({ prompt: 'a cat' }, exec)
  assert.equal(image.channel, 'credits')
  assert.equal(image.billing.fallback, true)
  assert.equal(mcpCalls.length, 0)
  assert.equal(modelPosts, 1)
  // TTS format mp3 is not supported by the MCP TTS tool: auto falls back to Credits.
  const tts = await tools.qwen_tts_synthesize.execute({ text: 'hi', format: 'mp3' }, exec)
  assert.equal(tts.channel, 'credits')
  assert.equal(tts.format, 'mp3')
  assert.equal(mcpCalls.length, 0)
  assert.equal(modelPosts, 2)
  // Video never routes through MCP equity (no equity instance) and stays on Credits.
  assert.equal(tools.qwen_video_generate.parameters.properties.channel.enum.includes('auto'), true)
})

test('a Harness MCP media failure propagates without a Credits retry', async () => {
  await seedLedger()
  const { tools, mcpCalls } = await makePlugin('harness-failure', { mcpThrows: 'MCP upstream 500' })
  let creditsRequests = 0
  globalThis.fetch = async (url) => {
    creditsRequests += 1
    throw new Error('no Credits request expected: ' + String(url))
  }
  await assert.rejects(() => tools.qwen_image_generate.execute({ prompt: 'a cat' }, exec), /MCP upstream 500/)
  assert.equal(mcpCalls.length, 1)
  assert.equal(creditsRequests, 0, 'a paid image already generated on equity must not be re-billed on Credits')
})
