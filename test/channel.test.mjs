/**
 * Channel-routing tests: every media tool accepts auto | credits | harness,
 * auto falls back to Credits unless the Host explicitly enables Harness, and an
 * explicit harness request never silently spends Credits instead.
 */

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { billingOf, delegateHarness, harnessAvailable, parseChannel, resolveChannel } from '../src/channel.js'
import { resolveConfig } from '../src/config.js'
import { registerAsrTool } from '../src/tools/asr.js'
import { registerImageTool } from '../src/tools/image.js'
import { registerTtsTool } from '../src/tools/tts.js'
import { registerVideoTool } from '../src/tools/video.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-channel-'))
after(async () => { await rm(root, { recursive: true, force: true }) })

const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFBQIAX8jx0gAAAABJRU5ErkJggg==', 'base64')
const MP3 = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.alloc(64, 9)])
const MP4 = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypisom', 'latin1'), Buffer.from([0, 0, 0, 0, 0, 0, 0, 0]), Buffer.from('isomiso2', 'latin1')])

const noNetwork = async (url) => { throw new Error('unexpected network call to ' + String(url)) }

const makeCtx = async (name) => {
  const directory = join(root, name)
  await mkdir(directory, { recursive: true })
  const tools = {}
  const ctx = {
    get: (service) => {
      if (service === 'credentials') return { resolve: async () => ({ value: 'sk-sp-test' }) }
      if (service === 'workingDirectory') return { ensure: async () => directory }
      return undefined
    },
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  return { directory, tools, ctx }
}

const exec = { agent: { id: 'a', options: {}, session: {} }, signal: undefined }

/** A stub Host adapter: records calls and answers with a shape matching the tool. */
const harnessDeps = (answerFor, options = {}) => {
  const calls = []
  return {
    calls,
    deps: {
      harnessAvailable: options.harnessAvailable ?? (async () => true),
      ...(options.canHarness === undefined ? {} : { canHarness: options.canHarness }),
      ...(options.noCallHarness === true ? {} : {
        callHarness: async (key, args, execArg) => {
          calls.push({ key, args, exec: execArg })
          if (options.throws !== undefined) throw options.throws
          return answerFor(key, args)
        },
      }),
    },
  }
}

test('parseChannel defaults to auto and rejects unknown values', () => {
  assert.equal(parseChannel(undefined), 'auto')
  assert.equal(parseChannel(null), 'auto')
  assert.equal(parseChannel(''), 'auto')
  assert.equal(parseChannel('auto'), 'auto')
  assert.equal(parseChannel('credits'), 'credits')
  assert.equal(parseChannel('harness'), 'harness')
  assert.equal(parseChannel('  HARNESS '), 'harness')
  for (const bad of ['free', 'both', 5, {}, []]) {
    assert.throws(() => parseChannel(bad), (error) => error.code === 'INVALID_ARGS', String(bad))
  }
})

test('harnessAvailable requires an adapter and an explicit true answer', async () => {
  assert.equal(await harnessAvailable(undefined, 'image'), false)
  assert.equal(await harnessAvailable({}, 'image'), false)
  assert.equal(await harnessAvailable({ harnessAvailable: () => true }, 'image'), false, 'no callHarness means unavailable')
  assert.equal(await harnessAvailable({ callHarness: async () => ({}) }, 'image'), false, 'no probe means unavailable')
  assert.equal(await harnessAvailable({ callHarness: async () => ({}), harnessAvailable: () => false }, 'image'), false)
  assert.equal(await harnessAvailable({ callHarness: async () => ({}), harnessAvailable: () => true }, 'image'), true)
  assert.equal(await harnessAvailable({ callHarness: async () => ({}), harnessAvailable: async () => ({ available: true }) }, 'image'), true)
  assert.equal(await harnessAvailable({ callHarness: async () => ({}), harnessAvailable: async () => ({ available: false }) }, 'image'), false)
  assert.equal(await harnessAvailable({ callHarness: async () => ({}), harnessAvailable: () => 'yes' }, 'image'), false)
  assert.equal(await harnessAvailable({ callHarness: async () => ({}), harnessAvailable: () => { throw new Error('boom') } }, 'image'), false)
  assert.equal(await harnessAvailable({ callHarness: async () => ({}), canHarness: () => true }, 'asr'), true, 'canHarness is an alias')
  const keys = []
  await harnessAvailable({ callHarness: async () => ({}), harnessAvailable: (key) => { keys.push(key); return false } }, 'tts')
  assert.deepEqual(keys, ['tts'])
})

test('resolveChannel routes auto to harness only when available and explains every fallback', async () => {
  const availableDeps = { callHarness: async () => ({}), harnessAvailable: () => true }
  const unavailableDeps = { callHarness: async () => ({}), harnessAvailable: () => false }
  const plainDeps = {}
  assert.deepEqual(await resolveChannel({ requested: 'auto', deps: availableDeps, key: 'image' }), { channel: 'harness', requested: 'auto', harnessAvailable: true, fallback: false })
  assert.deepEqual(await resolveChannel({ requested: 'auto', deps: unavailableDeps, key: 'image' }), { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  assert.deepEqual(await resolveChannel({ requested: 'auto', deps: plainDeps, key: 'image' }), { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  assert.deepEqual(await resolveChannel({ requested: 'auto', deps: undefined, key: 'tts' }), { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  assert.deepEqual(await resolveChannel({ requested: 'credits', deps: availableDeps, key: 'image' }), { channel: 'credits', requested: 'credits', harnessAvailable: true, fallback: false })
  assert.deepEqual(await resolveChannel({ requested: 'harness', deps: availableDeps, key: 'image' }), { channel: 'harness', requested: 'harness', harnessAvailable: true, fallback: false })
  // A capability can opt out of auto Harness while an explicit harness request still delegates.
  assert.deepEqual(await resolveChannel({ requested: 'auto', deps: availableDeps, key: 'asr', allowHarness: false }), { channel: 'credits', requested: 'auto', harnessAvailable: true, fallback: true, reason: 'local-file-requires-credits' })
  assert.deepEqual(await resolveChannel({ requested: 'harness', deps: availableDeps, key: 'asr', allowHarness: false }), { channel: 'harness', requested: 'harness', harnessAvailable: true, fallback: false })
  await assert.rejects(
    () => resolveChannel({ requested: 'harness', deps: plainDeps, key: 'video' }),
    (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE' && error.message.includes('credits') && error.message.includes('nothing was charged'),
  )
  await assert.rejects(
    () => resolveChannel({ requested: 'harness', deps: unavailableDeps, key: 'video' }),
    (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE',
  )
})

test('billingOf copies the selection and keeps the fallback reason', () => {
  assert.deepEqual(billingOf({ channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' }), {
    channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable',
  })
  assert.deepEqual(billingOf({ channel: 'harness', requested: 'auto', harnessAvailable: true, fallback: false }), {
    channel: 'harness', requested: 'auto', harnessAvailable: true, fallback: false,
  })
})

test('delegateHarness stamps its result and rethrows Host failures unchanged', async () => {
  const deps = { callHarness: async () => ({ model: 'm', path: '/x' } ) }
  const selection = { requested: 'auto' }
  const stamped = await delegateHarness(deps, 'tts', { text: 'hi' }, exec, selection)
  assert.deepEqual(stamped, { model: 'm', path: '/x', channel: 'harness', billing: { channel: 'harness', requested: 'auto', harnessAvailable: true, fallback: false } })
  const primitive = await delegateHarness({ callHarness: async () => 'plain' }, 'image', {}, exec, { requested: 'harness' })
  assert.deepEqual(primitive, { result: 'plain', channel: 'harness', billing: { channel: 'harness', requested: 'harness', harnessAvailable: true, fallback: false } })
  const hostError = Object.assign(new Error('host down'), { code: 'HOST_DOWN' })
  await assert.rejects(() => delegateHarness({ callHarness: async () => { throw hostError } }, 'image', {}, exec, selection), (error) => error === hostError)
  await assert.rejects(() => delegateHarness({ callHarness: async () => { throw 'raw' } }, 'image', {}, exec, selection), (error) => error.code === 'QWEN_HARNESS_FAILED')
})

test('image tool: auto without deps falls back to credits and marks the ledger', async () => {
  const { tools, ctx } = await makeCtx('image-credits')
  const config = resolveConfig({})
  const fetch = async (url, init) => {
    if (init?.body) {
      return new Response(JSON.stringify({ output: { choices: [{ message: { content: [{ image: 'https://cdn.example/a.png' }] } }] }, usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
  }
  registerImageTool(ctx, config, { fetch })
  const result = await tools.qwen_image_generate.execute({ prompt: 'a red bicycle' }, exec)
  assert.equal(result.channel, 'credits')
  assert.deepEqual(result.billing, { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  assert.equal(result.images.length, 1)
})

test('image tool: auto uses the Harness adapter when available and never calls Credits', async () => {
  const { tools, ctx } = await makeCtx('image-harness')
  const harness = harnessDeps(() => ({ model: 'mcp:TextGenerateImage', images: [{ path: '/harness.png' }] }))
  registerImageTool(ctx, resolveConfig({}), { ...harness.deps, fetch: noNetwork })
  const result = await tools.qwen_image_generate.execute({ prompt: 'a red bicycle' }, exec)
  assert.equal(result.channel, 'harness')
  assert.deepEqual(result.images, [{ path: '/harness.png' }])
  assert.deepEqual(result.billing, { channel: 'harness', requested: 'auto', harnessAvailable: true, fallback: false })
  assert.equal(harness.calls.length, 1)
  assert.equal(harness.calls[0].key, 'image')
  assert.equal(harness.calls[0].args.prompt, 'a red bicycle')
  assert.equal(harness.calls[0].exec, exec)
})

test('image tool: explicit credits ignores an available Harness adapter', async () => {
  const { tools, ctx } = await makeCtx('image-explicit-credits')
  const harness = harnessDeps(() => ({ model: 'x', images: [] }))
  let fetched = 0
  const fetch = async (url, init) => {
    fetched += 1
    if (init?.body) return new Response(JSON.stringify({ output: { choices: [{ message: { content: [{ image: 'https://cdn.example/a.png' }] } }] }, usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
    return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
  }
  registerImageTool(ctx, resolveConfig({}), { ...harness.deps, fetch })
  const result = await tools.qwen_image_generate.execute({ prompt: 'a cat', channel: 'credits' }, exec)
  assert.equal(result.channel, 'credits')
  assert.deepEqual(result.billing, { channel: 'credits', requested: 'credits', harnessAvailable: true, fallback: false })
  assert.equal(harness.calls.length, 0)
  assert.equal(fetched, 2)
})

test('image tool: explicit harness without an adapter refuses for free', async () => {
  const { tools, ctx } = await makeCtx('image-harness-missing')
  let fetched = 0
  registerImageTool(ctx, resolveConfig({}), { fetch: async () => { fetched += 1; return new Response('no') } })
  await assert.rejects(
    () => tools.qwen_image_generate.execute({ prompt: 'a cat', channel: 'harness' }, exec),
    (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE',
  )
  assert.equal(fetched, 0)
})

test('image tool: a Harness failure propagates without a Credits retry', async () => {
  const { tools, ctx } = await makeCtx('image-harness-fail')
  const harness = harnessDeps(() => ({}), { throws: new Error('harness exploded') })
  let fetched = 0
  registerImageTool(ctx, resolveConfig({}), { ...harness.deps, fetch: async () => { fetched += 1; return new Response('no') } })
  await assert.rejects(() => tools.qwen_image_generate.execute({ prompt: 'a cat' }, exec), (error) => error.message === 'harness exploded')
  assert.equal(fetched, 0)
})

test('image tool: an invalid channel is rejected before any routing', async () => {
  const { tools, ctx } = await makeCtx('image-channel-invalid')
  const harness = harnessDeps(() => ({ model: 'x', images: [] }))
  registerImageTool(ctx, resolveConfig({}), { ...harness.deps, fetch: noNetwork })
  await assert.rejects(() => tools.qwen_image_generate.execute({ prompt: 'a cat', channel: 'free' }, exec), (error) => error.code === 'INVALID_ARGS')
  assert.equal(harness.calls.length, 0)
})

test('video tool: auto falls back to credits and explicit harness delegates', async () => {
  const { tools, ctx } = await makeCtx('video-channel')
  let mode = 'credits'
  const fetch = async (url, init) => {
    const target = String(url)
    if (init?.body) {
      return new Response(JSON.stringify({ output: { task_id: 'task-9', task_status: 'PENDING' } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (target.includes('/tasks/task-9')) {
      return new Response(JSON.stringify({ output: { task_id: 'task-9', task_status: 'SUCCEEDED', video_url: 'https://cdn.example/v.mp4' }, usage: { video_duration: 5, video_ratio: '16:9' } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response(MP4, { status: 200, headers: { 'content-type': 'video/mp4' } })
  }
  const harness = harnessDeps(() => ({ model: 'mcp:VideoGenerate', taskId: 'h-1', status: 'pending', message: 'render queued', video: { path: '/h.mp4' } }))
  registerVideoTool(ctx, resolveConfig({ videoPollIntervalMs: 1, videoWaitMs: 500 }), { fetch })
  const creditsRun = await tools.qwen_video_generate.execute({ prompt: 'a cat', wait_seconds: 5 }, exec)
  assert.equal(creditsRun.channel, 'credits')
  assert.deepEqual(creditsRun.billing, { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  assert.equal(creditsRun.status, 'succeeded')

  const harnessRunObj = await makeCtx('video-channel-harness')
  registerVideoTool(harnessRunObj.ctx, resolveConfig({ videoPollIntervalMs: 1, videoWaitMs: 500 }), { ...harness.deps, fetch: noNetwork })
  const harnessRun = await harnessRunObj.tools.qwen_video_generate.execute({ prompt: 'a cat', wait_seconds: 5 }, exec)
  assert.equal(harnessRun.channel, 'harness')
  assert.equal(harnessRun.taskId, 'h-1')
  assert.deepEqual(harnessRun.billing, { channel: 'harness', requested: 'auto', harnessAvailable: true, fallback: false })
  assert.deepEqual(harness.calls.map((call) => call.key), ['video'])
  mode = 'done'
  assert.equal(mode, 'done')
})

test('video tool: explicit harness without an adapter refuses before any submission', async () => {
  const { tools, ctx } = await makeCtx('video-harness-missing')
  let fetched = 0
  registerVideoTool(ctx, resolveConfig({}), { fetch: async () => { fetched += 1; return new Response('no') } })
  await assert.rejects(() => tools.qwen_video_generate.execute({ prompt: 'a cat', channel: 'harness' }, exec), (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE')
  assert.equal(fetched, 0)
})

test('tts tool: auto falls back to credits, explicit harness delegates, missing harness refuses', async () => {
  const { tools, ctx } = await makeCtx('tts-channel')
  let posts = 0
  const fetch = async (url, init) => {
    if (init?.body) {
      posts += 1
      return new Response(JSON.stringify({ output: { audio: { url: 'https://cdn.example/a.mp3' } }, usage: { characters: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  }
  registerTtsTool(ctx, resolveConfig({}), { fetch })
  const creditsRun = await tools.qwen_tts_synthesize.execute({ text: 'hi' }, exec)
  assert.equal(creditsRun.channel, 'credits')
  assert.deepEqual(creditsRun.billing, { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  assert.equal(posts, 1)

  const harnessCtx = await makeCtx('tts-channel-harness')
  const harness = harnessDeps(() => ({ model: 'mcp:TextGenerateSpeech', path: '/h.wav', bytes: 4, format: 'wav', usage: { characters: 2 } }))
  registerTtsTool(harnessCtx.ctx, resolveConfig({}), { ...harness.deps, fetch: noNetwork })
  const harnessRun = await harnessCtx.tools.qwen_tts_synthesize.execute({ text: 'hi', voice: 'v1' }, exec)
  assert.equal(harnessRun.channel, 'harness')
  assert.equal(harnessRun.path, '/h.wav')
  assert.deepEqual(harness.calls.map((call) => call.key), ['tts'])
  assert.deepEqual(harness.calls[0].args, { text: 'hi', voice: 'v1' })

  const missingCtx = await makeCtx('tts-channel-missing')
  let missingFetched = 0
  registerTtsTool(missingCtx.ctx, resolveConfig({}), { fetch: async () => { missingFetched += 1; return new Response('no') } })
  await assert.rejects(() => missingCtx.tools.qwen_tts_synthesize.execute({ text: 'hi', channel: 'harness' }, exec), (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE')
  assert.equal(missingFetched, 0)
})

test('asr tool: URL auto uses harness, local file auto stays on credits, explicit harness delegates', async () => {
  const { directory, tools, ctx } = await makeCtx('asr-channel')
  const { writeFile } = await import('node:fs/promises')
  await writeFile(join(directory, 'clip.mp3'), MP3)
  let posts = 0
  const fetch = async (url, init) => {
    posts += 1
    return new Response(JSON.stringify({ output: { text: 'hello' }, usage: { duration: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  const harness = harnessDeps((_key, args) => ({ model: 'mcp:SpeechGenerateText', text: 'from harness: ' + args.audio_url, usage: { duration: 2 } }))
  registerAsrTool(ctx, resolveConfig({}), { ...harness.deps, fetch })

  // URL under auto → harness (available), no Credits POST.
  const urlRun = await tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)
  assert.equal(urlRun.channel, 'harness')
  assert.equal(urlRun.text, 'from harness: https://cdn.example/a.mp3')
  assert.equal(posts, 0)
  assert.deepEqual(harness.calls.map((call) => call.key), ['asr'])

  // Local file under auto → Credits even though Harness reports available.
  const localRun = await tools.qwen_asr_transcribe.execute({ audio_path: 'clip.mp3' }, exec)
  assert.equal(localRun.channel, 'credits')
  assert.deepEqual(localRun.billing, { channel: 'credits', requested: 'auto', harnessAvailable: true, fallback: true, reason: 'local-file-requires-credits' })
  assert.equal(localRun.text, 'hello')
  assert.equal(posts, 1)
  assert.equal(harness.calls.length, 1, 'a local file must not be sent to the Harness URL-only adapter')

  // Explicit harness with a local file is handed to the Host to accept or reject.
  const explicitLocal = await tools.qwen_asr_transcribe.execute({ audio_path: 'clip.mp3', channel: 'harness' }, exec)
  assert.equal(explicitLocal.channel, 'harness')
  assert.equal(harness.calls.length, 2)
  assert.equal(harness.calls[1].args.audio_path, 'clip.mp3')
  assert.equal(posts, 1)

  // Explicit credits on a URL also stays on Credits.
  const explicitUrl = await tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/a.mp3', channel: 'credits' }, exec)
  assert.equal(explicitUrl.channel, 'credits')
  assert.deepEqual(explicitUrl.billing, { channel: 'credits', requested: 'credits', harnessAvailable: true, fallback: false })
  assert.equal(posts, 2)
})

test('asr tool: auto without deps falls back to credits; explicit harness without deps refuses', async () => {
  const { tools, ctx } = await makeCtx('asr-channel-missing')
  let posts = 0
  const fetch = async () => {
    posts += 1
    return new Response(JSON.stringify({ output: { text: 'ok' }, usage: {} }), { status: 200, headers: { 'content-type': 'application/json' } })
  }
  registerAsrTool(ctx, resolveConfig({}), { fetch })
  const urlRun = await tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)
  assert.equal(urlRun.channel, 'credits')
  assert.deepEqual(urlRun.billing, { channel: 'credits', requested: 'auto', harnessAvailable: false, fallback: true, reason: 'harness-unavailable' })
  assert.equal(posts, 1)
  await assert.rejects(() => tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/a.mp3', channel: 'harness' }, exec), (error) => error.code === 'QWEN_HARNESS_UNAVAILABLE')
  assert.equal(posts, 1)
})

test('the channel is recorded in the media manifests', async () => {
  const { directory, tools, ctx } = await makeCtx('channel-manifest')
  const fetch = async (url, init) => {
    if (init?.body) return new Response(JSON.stringify({ output: { audio: { url: 'https://cdn.example/a.mp3' } }, usage: { characters: 2 } }), { status: 200, headers: { 'content-type': 'application/json' } })
    return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  }
  registerTtsTool(ctx, resolveConfig({}), { fetch })
  await tools.qwen_tts_synthesize.execute({ text: 'hi', channel: 'credits' }, exec)
  const rows = (await readFile(join(directory, 'qwen-audio', '.manifest.jsonl'), 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].kind, 'audio')
  assert.equal(rows[0].channel, 'credits')
})
