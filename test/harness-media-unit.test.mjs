/**
 * Unit tests for the Harness equity MCP media adapter and the args-aware channel
 * routing: image/TTS/ASR prefer the entitlement MCP when equity remains, fall
 * back to Credits only when unavailable/unsupported/exhausted, and never double
 * bill (a failed Harness call propagates without a Credits retry).
 */

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHarnessMedia, pickAsrMcpTool, pickImageMcpTool, pickTtsMcpTool, MCP_TTS_VOICES } from '../lib/harness-media.js'
import { resolveConfig } from '../src/config.js'
import { resolveChannel } from '../src/channel.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-harness-media-unit-'))
after(async () => { await rm(root, { recursive: true, force: true }) })

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')
const WAV = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WAVEfmt '), Buffer.alloc(48)])
const MP3 = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.alloc(64, 9)])

const makeCtx = async (name, options = {}) => {
  const directory = join(root, name)
  await mkdir(directory, { recursive: true })
  return { directory, ctx: { get: (service) => (service === 'workingDirectory' ? { ensure: async () => directory } : options.values?.[service]) } }
}

/** Fake mcp handle recording every call and tracking reservations. */
const makeMcp = (answerFor, options = {}) => {
  const calls = []
  const reserved = new Map()
  const answered = []
  let refreshCount = 0
  return {
    calls,
    answered,
    get refreshCount() { return refreshCount },
    reserved: (key) => reserved.get(key) ?? 0,
    reserve(key, units) { reserved.set(key, (reserved.get(key) ?? 0) + units) },
    release(key, units) { reserved.set(key, Math.max(0, (reserved.get(key) ?? 0) - units)) },
    refresh() { refreshCount += 1 },
    usesEquity: options.usesEquity ?? (() => true),
    callTool: async (service, exec, pick, buildArgs) => {
      const candidates = options.candidates?.[service] ?? defaultCandidates(service)
      const defs = candidates.map((item) => ({ parameters: item.inputSchema ?? {} }))
      const chosen = pick(candidates, defs)
      if (!chosen) throw new Error('no matching tool for ' + service)
      const args = buildArgs(chosen.definition.parameters ?? {})
      calls.push({ service, tool: chosen.rawName, args })
      if (options.throws !== undefined) throw options.throws
      const value = answerFor(service, chosen.rawName, args)
      answered.push({ service, tool: chosen.rawName, args, value })
      return { tool: chosen.rawName, value }
    },
  }
}

const defaultCandidates = (service) => {
  if (service === 'TextGenerateImage') {
    return [
      { name: 'bailian_image_edit', inputSchema: { properties: { image_url: {}, prompt: {}, negative_prompt: {} } } },
      { name: 'bailian_image_fusion', inputSchema: { properties: { image_urls: {}, prompt: {} } } },
      { name: 'bailian_image_gen', inputSchema: { properties: { size: {}, negative_prompt: {}, prompt_extend: {}, prompt: {}, n: {} } } },
    ]
  }
  if (service === 'TextGenerateSpeech') {
    return [{ name: 'bailian_tts', inputSchema: { properties: { voice: {}, text: {} } } }]
  }
  if (service === 'SpeechGenerateText') {
    return [
      { name: 'bailian_multichannel_speech_to_text', inputSchema: { properties: { file_urls: {} } } },
      { name: 'bailian_speech_to_text', inputSchema: { properties: { file_urls: {} } } },
    ]
  }
  return []
}

const jsonBlock = (obj) => ({ content: [{ type: 'text', text: JSON.stringify(obj) }], isError: false })

test('pickImageMcpTool prefers the text-to-image tool over edit/fusion', () => {
  const candidates = defaultCandidates('TextGenerateImage')
  assert.equal(pickImageMcpTool(candidates).name, 'bailian_image_gen')
  assert.equal(pickImageMcpTool([{ name: 'bailian_image_edit' }, { name: 'bailian_image_fusion' }]), undefined)
  assert.equal(pickImageMcpTool([{ name: 'text_to_image' }]).name, 'text_to_image')
})
test('pickTtsMcpTool and pickAsrMcpTool avoid the opposite capability', () => {
  assert.equal(pickTtsMcpTool(defaultCandidates('TextGenerateSpeech')).name, 'bailian_tts')
  assert.equal(pickAsrMcpTool(defaultCandidates('SpeechGenerateText')).name, 'bailian_speech_to_text')
  assert.equal(pickTtsMcpTool([{ name: 'asr_transcribe' }, { name: 'speech_to_text' }]), undefined)
  assert.equal(pickAsrMcpTool([{ name: 'bailian_tts' }, { name: 'text_to_speech' }]), undefined)
})

test('harnessAvailable gates image calls on equity units and MCP-supported parameters', async () => {
  const { ctx } = await makeCtx('avail-image')
  const seen = []
  const mcp = makeMcp(() => jsonBlock({ results: [] }), { usesEquity: (key, units) => { seen.push([key, units]); return true } })
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget: null })
  assert.equal(adapter.harnessAvailable('image', { prompt: 'a cat' }), true)
  assert.deepEqual(seen.at(-1), ['image_generation', 1])
  assert.equal(adapter.harnessAvailable('image', { prompt: 'a cat', model: 'wan2.7-image-pro' }), true, 'the default model keeps MCP priority')
  assert.equal(adapter.harnessAvailable('image', { prompt: 'a cat', count: 3, size: '1024*1024', negative_prompt: 'blur', prompt_extend: false }), true)
  assert.deepEqual(seen.at(-1), ['image_generation', 3])
  assert.equal(adapter.harnessAvailable('image', { prompts: ['a', 'b'], count: 2 }), true)
  assert.deepEqual(seen.at(-1), ['image_generation', 4])
  // Parameters the MCP gen tool cannot carry stay on Credits.
  const unavailable = (value) => value === false || (value !== null && typeof value === 'object' && value.available === false)
  for (const unsupported of [
    { prompt: 'x', image_paths: ['a.png'] },
    { prompt: 'x', image_urls: ['https://cdn.example/a.png'] },
    { prompt: 'x', edit_region: { x: 0, y: 0, width: 0.5, height: 0.5 } },
    { prompt: 'x', seed: 42 },
    { prompt: 'x', watermark: true },
    { prompt: 'x', model: 'qwen-image-3.0-pro' },
  ]) {
    assert.equal(unavailable(adapter.harnessAvailable('image', unsupported)), true, JSON.stringify(unsupported))
    assert.equal(adapter.harnessAvailable('image', unsupported).reason, 'harness-unsupported')
  }
})

test('harnessAvailable gates TTS/ASR on supported fields and units and rejects video', async () => {
  const { ctx } = await makeCtx('avail-tts-asr')
  const seen = []
  const mcp = makeMcp(() => jsonBlock({}), { usesEquity: (key, units) => { seen.push([key, units]); return true } })
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({ defaultTtsVoice: 'longanlingxin' }), mcp, budget: null })
  assert.equal(adapter.harnessAvailable('tts', { text: '你好世界' }), true)
  assert.deepEqual(seen.at(-1), ['tts', 4])
  assert.equal(adapter.harnessAvailable('tts', { text: 'hi', format: 'wav', voice: '温柔女声' }), true)
  assert.deepEqual(seen.at(-1), ['tts', 2])
  // MCP TTS returns WAV only and takes no model/sample_rate; unsupported values stay on Credits.
  const unavailable = (value) => value === false || (value !== null && typeof value === 'object' && value.available === false)
  assert.equal(unavailable(adapter.harnessAvailable('tts', { text: 'hi', format: 'mp3' })), true)
  assert.equal(unavailable(adapter.harnessAvailable('tts', { text: 'hi', voice: 'longanhuan_v3.6' })), true)
  assert.equal(unavailable(adapter.harnessAvailable('tts', { text: 'hi', voice: 'longanlingxin' })), true, 'a non-MCP explicit voice falls back rather than being silently swapped')
  assert.equal(unavailable(adapter.harnessAvailable('tts', { text: 'hi', model: 'qwen-audio-3.0-tts-plus' })), true)
  assert.equal(unavailable(adapter.harnessAvailable('tts', { text: 'hi', sample_rate: 24000 })), true)
  assert.equal(adapter.harnessAvailable('asr', { audio_url: 'https://cdn.example/a.mp3' }), true)
  assert.deepEqual(seen.at(-1), ['asr', 1])
  assert.equal(unavailable(adapter.harnessAvailable('asr', { audio_path: 'clip.mp3' })), true)
  assert.equal(adapter.harnessAvailable('asr', { audio_url: 'https://cdn.example/a.mp3', format: 'mp3' }), true)
  assert.equal(unavailable(adapter.harnessAvailable('asr', { audio_url: 'https://cdn.example/a.mp3', language_hints: ['zh'] })), true)
  assert.equal(unavailable(adapter.harnessAvailable('asr', { audio_url: 'https://cdn.example/a.mp3', sample_rate: 16000 })), true)
  assert.equal(unavailable(adapter.harnessAvailable('asr', { audio_url: 'https://cdn.example/a.mp3', model: 'qwen-audio-3.0-asr-flash' })), true)
  // Video has no equity instance.
  assert.equal(adapter.harnessAvailable('video', { prompt: 'a cat' }), false)
  assert.equal(adapter.harnessAvailable('unknown', {}), false)
  assert.deepEqual(MCP_TTS_VOICES, ['电商直播男', '电商直播女', '温柔女声', '沉稳男声', '英文男声', '英文女生', '老年女声', '老年男声', '童声男', '童声女'])
})

test('callHarness(image) records equity, releases reservation, downloads and writes harness manifest', async () => {
  const { directory, ctx } = await makeCtx('run-image')
  const records = []
  const budget = { record: (key, units) => records.push([key, units]) }
  const mcp = makeMcp(() => jsonBlock({ request_id: 'r-img-1', results: ['https://cdn.example/mcp.png', 'https://cdn.example/mcp2.png'] }))
  const fetch = async (url, init) => {
    assert.equal(String(url).startsWith('https://cdn.example/'), true)
    return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
  }
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget, fetchImpl: fetch })
  const exec = { agent: { id: 'a', options: {}, session: {} }, signal: undefined }
  const result = await adapter.callHarness('image', { prompt: 'a cat', size: '1024*1024', count: 2, negative_prompt: 'blur', prompt_extend: false }, exec)
  assert.equal(mcp.calls.length, 1)
  assert.equal(mcp.calls[0].tool, 'bailian_image_gen')
  assert.deepEqual(mcp.calls[0].args, { prompt: 'a cat', size: '1024*1024', negative_prompt: 'blur', prompt_extend: false, n: 2 })
  assert.deepEqual(records, [['image_generation', 2]])
  assert.equal(mcp.reserved('image_generation'), 0, 'in-flight reservation must be released')
  assert.ok(mcp.refreshCount >= 1, 'recording refreshes the MCP mount/unmount state')
  assert.equal(result.model, 'mcp:bailian_image_gen')
  assert.equal(result.images.length, 2)
  for (const image of result.images) {
    assert.equal(image.path.startsWith(join(directory, 'qwen-images')), true)
    assert.equal(image.width, 1)
    assert.equal(image.height, 1)
    assert.deepEqual(await readFile(image.path), PNG)
  }
  assert.equal(result.manifestPath, join(directory, 'qwen-images', '.manifest.jsonl'))
  const rows = (await readFile(result.manifestPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(rows.length, 2)
  assert.equal(rows[0].channel, 'harness')
  assert.equal(rows[0].model, 'mcp:bailian_image_gen')
  assert.equal(rows[0].prompt, 'a cat')
  assert.equal(rows[0].requestId, 'r-img-1')
})

test('callHarness(image) sends one MCP request per prompt and records every returned image', async () => {
  const { ctx } = await makeCtx('run-image-batch')
  const records = []
  const budget = { record: (key, units) => records.push([key, units]) }
  const mcp = makeMcp((_service, _tool, args) => jsonBlock({ results: Array.from({ length: args.n ?? 1 }, (_v, i) => 'https://cdn.example/p-' + args.prompt + '-' + i + '.png') }))
  const fetch = async () => new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget, fetchImpl: fetch })
  const result = await adapter.callHarness('image', { prompts: ['cat', 'dog'], count: 2 }, { agent: { id: 'a' } })
  assert.equal(mcp.calls.length, 2)
  assert.deepEqual(mcp.calls.map((call) => [call.args.prompt, call.args.n]), [['cat', 2], ['dog', 2]])
  assert.equal(result.images.length, 4)
  assert.deepEqual(result.images.map((image) => image.promptIndex), [0, 0, 1, 1])
  assert.deepEqual(records, [['image_generation', 2], ['image_generation', 2]])
})

test('callHarness(image) failure releases the reservation, charges nothing and propagates without Credits retry', async () => {
  const { ctx } = await makeCtx('run-image-fail')
  let recorded = 0
  const budget = { record: () => { recorded += 1 } }
  const mcp = makeMcp(() => jsonBlock({}), { throws: new Error('upstream 500') })
  let fetched = 0
  const fetch = async () => { fetched += 1; return new Response('no') }
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget, fetchImpl: fetch })
  await assert.rejects(() => adapter.callHarness('image', { prompt: 'a cat' }, { agent: { id: 'a' } }), /upstream 500/)
  assert.equal(recorded, 0)
  assert.equal(mcp.reserved('image_generation'), 0)
  assert.equal(fetched, 0)
})

test('callHarness(image) download failure still keeps the equity record (already charged)', async () => {
  const { ctx } = await makeCtx('run-image-dl-fail')
  const records = []
  const budget = { record: (key, units) => records.push([key, units]) }
  const mcp = makeMcp(() => jsonBlock({ results: ['https://cdn.example/gone.png'] }))
  const fetch = async () => new Response('not found', { status: 404 })
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget, fetchImpl: fetch })
  await assert.rejects(() => adapter.callHarness('image', { prompt: 'a cat' }, { agent: { id: 'a' } }), /could not be saved|download/i)
  assert.deepEqual(records, [['image_generation', 1]], 'the image was generated and equity charged even though download failed')
  assert.equal(mcp.reserved('image_generation'), 0)
})

test('callHarness(image) rejects unsupported reference/edit arguments', async () => {
  const { ctx } = await makeCtx('run-image-ref')
  const mcp = makeMcp(() => jsonBlock({ results: [] }))
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget: null })
  await assert.rejects(() => adapter.callHarness('image', { prompt: 'x', image_paths: ['a.png'] }, { agent: { id: 'a' } }), (error) => error.code === 'QWEN_HARNESS_UNSUPPORTED')
  assert.equal(mcp.calls.length, 0)
})

test('callHarness(tts) records characters and downloads the wav result into the audio ledger', async () => {
  const { directory, ctx } = await makeCtx('run-tts')
  const records = []
  const budget = { record: (key, units) => records.push([key, units]) }
  const mcp = makeMcp(() => jsonBlock({ result: 'http://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/prod/a.wav?Expires=1', request_id: 'r-tts-1' }))
  const fetch = async (url, init) => {
    assert.equal(String(url).startsWith('https://dashscope-result-bj.oss-cn-beijing.aliyuncs.com/'), true)
    return new Response(WAV, { status: 200, headers: { 'content-type': 'audio/wav' } })
  }
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget, fetchImpl: fetch })
  const result = await adapter.callHarness('tts', { text: '你好' }, { agent: { id: 'a' } })
  assert.equal(mcp.calls.length, 1)
  assert.equal(mcp.calls[0].tool, 'bailian_tts')
  assert.deepEqual(mcp.calls[0].args, { text: '你好' })
  assert.deepEqual(records, [['tts', 2]])
  assert.equal(mcp.reserved('tts'), 0)
  assert.equal(result.model, 'mcp:bailian_tts')
  assert.equal(result.format, 'wav')
  assert.equal(result.bytes, WAV.byteLength)
  assert.deepEqual(result.usage, { characters: 2 })
  assert.equal(result.requestId, 'r-tts-1')
  assert.equal(result.path.startsWith(join(directory, 'qwen-audio')), true)
  assert.equal(result.path.endsWith('.wav'), true)
  assert.deepEqual(await readFile(result.path), WAV)
  const rows = (await readFile(result.manifestPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(rows[0].channel, 'harness')
  assert.equal(rows[0].format, 'wav')
  assert.equal(rows[0].characters, 2)
  assert.equal(rows[0].text, '你好')
})

test('callHarness(tts) passes an MCP voice through and rejects unknown voices', async () => {
  const { ctx } = await makeCtx('run-tts-voice')
  const mcp = makeMcp(() => jsonBlock({ result: 'https://cdn.example/a.wav' }))
  const fetch = async () => new Response(WAV, { status: 200, headers: { 'content-type': 'audio/wav' } })
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({ defaultTtsVoice: 'longanlingxin' }), mcp, budget: null, fetchImpl: fetch })
  const result = await adapter.callHarness('tts', { text: 'hi', voice: '温柔女声' }, { agent: { id: 'a' } })
  assert.deepEqual(mcp.calls[0].args, { text: 'hi', voice: '温柔女声' })
  assert.equal(result.voice, '温柔女声')
  await assert.rejects(() => adapter.callHarness('tts', { text: 'hi', voice: 'alloy' }, { agent: { id: 'a' } }), (error) => error.code === 'QWEN_HARNESS_UNSUPPORTED')
})

test('callHarness(asr) sends a file_urls array and parses the transcribed results', async () => {
  const { ctx } = await makeCtx('run-asr')
  const records = []
  const budget = { record: (key, units) => records.push([key, units]) }
  const mcp = makeMcp(() => jsonBlock({ request_id: 'r-asr-1', results: ['你好。'] }))
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget })
  const result = await adapter.callHarness('asr', { audio_url: 'https://cdn.example/clip.mp3', format: 'mp3' }, { agent: { id: 'a' } })
  assert.equal(mcp.calls.length, 1)
  assert.equal(mcp.calls[0].tool, 'bailian_speech_to_text')
  assert.deepEqual(mcp.calls[0].args, { file_urls: ['https://cdn.example/clip.mp3'] })
  assert.equal(result.model, 'mcp:bailian_speech_to_text')
  assert.equal(result.text, '你好。')
  assert.equal(result.source, 'url')
  assert.equal(result.requestId, 'r-asr-1')
  assert.equal(records.length, 1)
  assert.equal(records[0][0], 'asr')
  assert.ok(records[0][1] >= 1)
  assert.equal(mcp.reserved('asr'), 0)
})

test('callHarness(asr) rejects local file paths and video has no Harness channel', async () => {
  const { ctx } = await makeCtx('run-asr-video')
  const mcp = makeMcp(() => jsonBlock({ results: ['x'] }))
  const adapter = createHarnessMedia({ ctx, config: resolveConfig({}), mcp, budget: null })
  await assert.rejects(() => adapter.callHarness('asr', { audio_path: 'a.mp3' }, { agent: { id: 'a' } }), (error) => error.code === 'QWEN_HARNESS_UNSUPPORTED')
  await assert.rejects(() => adapter.callHarness('video', { prompt: 'a cat' }, { agent: { id: 'a' } }), (error) => error.code === 'QWEN_HARNESS_UNSUPPORTED')
  assert.equal(mcp.calls.length, 0)
})

test('channel routing passes args to the probe and keeps the probe reason on fallback', async () => {
  const calls = []
  const deps = {
    callHarness: async () => ({}),
    harnessAvailable: (key, args) => {
      calls.push([key, args])
      if (args?.supported === true) return true
      return { available: false, reason: 'harness-unsupported' }
    },
  }
  const args = { prompt: 'x', supported: false }
  const fallback = await resolveChannel({ requested: 'auto', deps, key: 'image', args })
  assert.deepEqual(fallback, { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unsupported' })
  assert.deepEqual(calls[0], ['image', args])
  const chosen = await resolveChannel({ requested: 'auto', deps, key: 'image', args: { prompt: 'x', supported: true } })
  assert.deepEqual(chosen, { channel: 'harness', requested: 'auto', harnessAvailable: true, fallback: false })
  await assert.rejects(() => resolveChannel({ requested: 'harness', deps, key: 'image', args }), (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE' && error.message.includes('harness-unsupported'))
})
