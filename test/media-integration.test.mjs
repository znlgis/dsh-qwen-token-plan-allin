/**
 * End-to-end media flow through the bundle entry (`apply`): TTS/ASR results,
 * unified listing of generated audio, and recordPrompts across image/video/TTS
 * manifests. fetch is stubbed globally, so nothing here touches the network.
 */

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import './_isolate.mjs'
import { apply } from '../index.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-media-integration-'))
const realFetch = globalThis.fetch
after(async () => {
  globalThis.fetch = realFetch
  await rm(root, { recursive: true, force: true })
})

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')
const MP3 = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.alloc(48, 5)])
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom', 'latin1'), Buffer.alloc(16)])

const makePlugin = async (name, config = {}) => {
  const directory = join(root, name)
  await mkdir(directory, { recursive: true })
  const tools = {}
  const ctx = {
    effect: (fn) => { const off = fn(); return off },
    llm: { registerAdapter: () => () => {} },
    get: (service) => {
      if (service === 'credentials') return { resolve: async () => ({ value: 'sk-sp-test' }) }
      if (service === 'workingDirectory') return { ensure: async () => directory }
      return undefined
    },
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  apply(ctx, { videoPollIntervalMs: 5, videoWaitMs: 500, ...config })
  return { directory, tools }
}
const exec = { agent: { id: 'a', options: {}, session: {} }, signal: undefined }

const json = (body) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

test('TTS writes to qwen-audio and qwen_media_list finds it across the unified ledger', async () => {
  const { directory, tools } = await makePlugin('tts-flow')
  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (init?.method === 'POST' && target.endsWith('/SpeechSynthesizer')) {
      const body = JSON.parse(String(init.body))
      assert.equal(body.model, 'qwen-audio-3.0-tts-plus')
      return json({ output: { audio: { url: 'https://cdn.example/tts.mp3' } }, usage: { characters: 4 }, request_id: 'r-tts' })
    }
    if (target === 'https://cdn.example/tts.mp3') return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
    throw new Error('unexpected request ' + target)
  }
  const result = await tools.qwen_tts_synthesize.execute({ text: '你好世界', voice: 'longanhuan_v3.6' }, exec)
  assert.equal(result.channel, 'credits')
  assert.equal(result.path, join(directory, 'qwen-audio', result.path.split(/[\\/]/u).pop()))
  assert.equal(result.path.endsWith('.mp3'), true)
  assert.equal(result.usage.characters, 4)
  // The deprecated alias only reads qwen-images; the unified tool reads qwen-audio too.
  const imageList = await tools.qwen_image_list.execute({ output_dir: 'qwen-images' }, exec)
  assert.equal(imageList.total, 0)
  const unified = await tools.qwen_media_list.execute({}, exec)
  assert.equal(unified.total, 1)
  assert.equal(unified.entries[0].kind, 'audio')
  assert.equal(unified.entries[0].file, result.path)
  assert.equal(unified.entries[0].text, '你好世界')
  assert.equal(unified.entries[0].voice, 'longanhuan_v3.6')
  assert.equal(unified.entries[0].format, 'mp3')
  const audioOnly = await tools.qwen_media_list.execute({ kind: 'audio', limit: 5 }, exec)
  assert.equal(audioOnly.total, 1)
  assert.equal((await tools.qwen_media_list.execute({ kind: 'image' }, exec)).total, 0)
})

test('ASR through the bundle entry sends the default model and returns usage', async () => {
  const { tools } = await makePlugin('asr-flow')
  let seen
  globalThis.fetch = async (url, init) => {
    seen = { url: String(url), body: JSON.parse(String(init.body)), auth: init.headers.Authorization }
    return json({ output: { text: 'hello from token plan', sentence: [{ text: 'hello from token plan' }] }, usage: { duration: 3.2 }, request_id: 'r-asr' })
  }
  const result = await tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/clip.wav' }, exec)
  assert.equal(seen.url, 'https://token-plan.maas.qianwenaiapi.com/api/v1/services/aigc/multimodal-generation/generation')
  assert.equal(seen.auth, 'Bearer sk-sp-test')
  assert.equal(seen.body.model, 'qwen-audio-3.0-asr-flash')
  assert.equal(seen.body.parameters.format, 'wav')
  assert.equal(result.text, 'hello from token plan')
  assert.equal(result.usage.duration, 3.2)
  assert.equal(result.channel, 'credits')
  assert.equal(result.billing.fallback, true)
  assert.equal(result.billing.reason, 'harness-unavailable')
})

test('Harness is disabled in the V1 bundle: auto falls back to credits, explicit harness refuses for free', async () => {
  const { tools } = await makePlugin('harness-off')
  let requests = 0
  globalThis.fetch = async (url, init) => {
    requests += 1
    const target = String(url)
    if (init?.method === 'POST' && target.endsWith('/SpeechSynthesizer')) {
      return json({ output: { audio: { url: 'https://cdn.example/a.mp3' } }, usage: { characters: 2 } })
    }
    if (target === 'https://cdn.example/a.mp3') return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
    if (init?.method === 'POST' && target.endsWith('/multimodal-generation/generation')) {
      return json({ output: { text: 'ok' }, usage: {} })
    }
    throw new Error('unexpected request ' + target)
  }
  const autoTts = await tools.qwen_tts_synthesize.execute({ text: 'hi', channel: 'auto' }, exec)
  assert.equal(autoTts.channel, 'credits')
  assert.equal(autoTts.billing.fallback, true)
  const before = requests
  for (const [tool, args] of [
    [tools.qwen_tts_synthesize, { text: 'hi', channel: 'harness' }],
    [tools.qwen_asr_transcribe, { audio_url: 'https://cdn.example/a.mp3', channel: 'harness' }],
    [tools.qwen_image_generate, { prompt: 'a cat', channel: 'harness' }],
    [tools.qwen_video_generate, { prompt: 'a cat', channel: 'harness' }],
  ]) {
    await assert.rejects(() => tool.execute(args, exec), (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE')
  }
  assert.equal(requests, before, 'an explicit harness request without an adapter must not send anything')
})

test('images, videos and TTS all carry channel/billing in their results', async () => {
  const { tools } = await makePlugin('billing-fields')
  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (target.endsWith('/video-synthesis') && init?.method === 'POST') return json({ output: { task_id: 'task-7', task_status: 'PENDING' } })
    if (target.includes('/tasks/task-7')) return json({ output: { task_id: 'task-7', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/v.mp4' }, usage: { video_duration: 5, video_ratio: '16:9' } })
    if (target === 'https://cdn.example/v.mp4') return new Response(MP4, { status: 200, headers: { 'content-type': 'video/mp4' } })
    if (init?.method === 'POST' && target.endsWith('/SpeechSynthesizer')) return json({ output: { audio: { url: 'https://cdn.example/a.mp3' } }, usage: { characters: 2 } })
    if (target === 'https://cdn.example/a.mp3') return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
    if (init?.method === 'POST' && target.endsWith('/multimodal-generation/generation')) {
      return json({ output: { choices: [{ message: { content: [{ image: 'https://cdn.example/i.png' }] } }] }, usage: { output_width: 1, output_height: 1 } })
    }
    if (target === 'https://cdn.example/i.png') return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
    throw new Error('unexpected request ' + target)
  }
  const image = await tools.qwen_image_generate.execute({ prompt: 'a cat' }, exec)
  assert.equal(image.channel, 'credits')
  assert.deepEqual(image.billing, { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  const video = await tools.qwen_video_generate.execute({ prompt: 'a cat', wait_seconds: 5 }, exec)
  assert.equal(video.channel, 'credits')
  assert.equal(video.billing.fallback, true)
  assert.equal(video.status, 'succeeded')
  const tts = await tools.qwen_tts_synthesize.execute({ text: 'hi' }, exec)
  assert.equal(tts.channel, 'credits')
  assert.equal(tts.billing.requested, 'auto')
})

test('recordPrompts false keeps prompt text out of image, video and audio manifests', async () => {
  const { directory, tools } = await makePlugin('record-prompts-off', { recordPrompts: false })
  globalThis.fetch = async (url, init) => {
    const target = String(url)
    if (target.endsWith('/video-synthesis') && init?.method === 'POST') return json({ output: { task_id: 'task-8', task_status: 'PENDING' } })
    if (target.includes('/tasks/task-8')) return json({ output: { task_id: 'task-8', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/v.mp4' } })
    if (target === 'https://cdn.example/v.mp4') return new Response(MP4, { status: 200, headers: { 'content-type': 'video/mp4' } })
    if (init?.method === 'POST' && target.endsWith('/SpeechSynthesizer')) return json({ output: { audio: { url: 'https://cdn.example/a.mp3' } }, usage: { characters: 2 } })
    if (target === 'https://cdn.example/a.mp3') return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
    if (init?.method === 'POST' && target.endsWith('/multimodal-generation/generation')) {
      return json({ output: { choices: [{ message: { content: [{ image: 'https://cdn.example/i.png' }] } }] }, usage: {} })
    }
    if (target === 'https://cdn.example/i.png') return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
    throw new Error('unexpected request ' + target)
  }
  const secret = 'TOP-SECRET-PROMPT-TEXT'
  await tools.qwen_image_generate.execute({ prompt: secret }, exec)
  await tools.qwen_video_generate.execute({ prompt: secret, wait_seconds: 5 }, exec)
  await tools.qwen_tts_synthesize.execute({ text: secret }, exec)
  for (const leaf of ['qwen-images', 'qwen-videos', 'qwen-audio']) {
    const text = await readFile(join(directory, leaf, '.manifest.jsonl'), 'utf8')
    assert.equal(text.includes(secret), false, leaf + ' manifest must not record the prompt when recordPrompts is false')
  }
  const listed = await tools.qwen_media_list.execute({}, exec)
  assert.equal(listed.total, 3)
  assert.equal(listed.entries.every((entry) => entry.prompt === undefined && entry.text === undefined), true)
})
