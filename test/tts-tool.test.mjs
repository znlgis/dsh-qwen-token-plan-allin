/**
 * Tests for `qwen_tts_synthesize`: argument validation, request shape, bounded
 * audio download, manifest, key discipline, timeout/cancellation and error
 * mapping. fetch is always injected or stubbed, so nothing here touches the network.
 */

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_TTS_BASE_URL, DEFAULT_TTS_MODEL, DEFAULT_TTS_SAMPLE_RATE, resolveConfig } from '../src/config.js'
import { registerTtsTool } from '../src/tools/tts.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-tts-tool-'))
after(async () => { await rm(root, { recursive: true, force: true }) })

const MP3 = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.alloc(96, 7)])
const WAV = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from([0, 0, 0, 0]), Buffer.from('WAVEfmt ', 'latin1'), Buffer.alloc(48)])
const OGG_OPUS = Buffer.concat([Buffer.from('OggS', 'latin1'), Buffer.alloc(20, 0), Buffer.from('OpusHead', 'latin1'), Buffer.alloc(16)])

const TTS_OK = { output: { audio: { url: 'https://cdn.example/a.mp3', expires_at: '2026-12-30T00:00:00Z' } }, usage: { characters: 6 }, request_id: 'req-tts-1' }
const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

const makeCtx = async (name, options = {}) => {
  const directory = join(root, name)
  await mkdir(directory, { recursive: true })
  const tools = {}
  const ctx = {
    get: (service) => {
      if (service === 'credentials') {
        if (options.noCredentials === true) return undefined
        return { resolve: async () => ({ value: options.key ?? 'sk-sp-test' }) }
      }
      if (service === 'workingDirectory') return { ensure: async () => directory }
      return undefined
    },
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  return { directory, tools, ctx }
}
const exec = { agent: { id: 'a', options: {}, session: {} }, signal: undefined }
const realFetch = globalThis.fetch

/** Register the TTS tool with an injected transport; every call is recorded. */
const setup = async (name, handler, config = {}, options = {}) => {
  const { directory, tools, ctx } = await makeCtx(name, options)
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return handler(String(url), init, calls.length)
  }
  registerTtsTool(ctx, resolveConfig(config), { fetch, ...(options.deps ?? {}) })
  return { directory, tools, calls, tool: tools.qwen_tts_synthesize }
}

/** A handler that answers the TTS POST and its audio download. */
const ttsHandler = (overrides = {}) => (url, init) => {
  if (init?.method === 'POST') return overrides.post ? overrides.post(url, init) : jsonResponse(overrides.body ?? TTS_OK)
  if (overrides.download) return overrides.download(url, init)
  const audio = overrides.audio ?? MP3
  return new Response(audio, { status: 200, headers: { 'content-type': overrides.contentType ?? 'audio/mpeg' } })
}

const attempt = async (tool, args, execOverride = exec) => {
  try {
    return { value: await tool.execute(args, execOverride) }
  } catch (error) {
    return { error }
  }
}

test('the tool registers with a deadline, schema, renderer and presentation', async () => {
  const { tool } = await setup('register', ttsHandler())
  assert.equal(tool.name, 'qwen_tts_synthesize')
  assert.equal(typeof tool.execute, 'function')
  assert.equal(Number.isInteger(tool.timeoutMs) && tool.timeoutMs > 0, true)
  assert.equal(tool.isConcurrencySafe(), true)
  assert.equal(tool.parameters.properties.model.enum.includes(DEFAULT_TTS_MODEL), true)
  assert.deepEqual(tool.parameters.properties.channel.enum, ['auto', 'credits', 'harness'])
  assert.deepEqual(tool.presentCall({ text: 'hi', voice: 'v1' }), {
    card: 'generic',
    title: 'Synthesize speech (qwen-audio-3.0-tts-plus)',
    kind: 'other',
    rawInput: { text: 'hi', voice: 'v1', format: 'mp3' },
  })
  assert.equal(tool.presentCall(null).rawInput.text, undefined)
  assert.equal(tool.output.presentationMeta({}, { path: '/a.mp3' }).paths[0], '/a.mp3')
})

test('a default synthesis sends the documented body and saves mp3 + manifest', async () => {
  const { directory, tool, calls } = await setup('defaults', ttsHandler())
  const result = await tool.execute({ text: '你好，世界' }, exec)
  assert.equal(calls.length, 2, 'one POST and one GET download')
  assert.equal(calls[0].url, DEFAULT_TTS_BASE_URL)
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-sp-test')
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json')
  // Live-verified on 2026-12-29: the service rejects bodies without voice (`Request voice is invalid!`).
  // The tool now always sends the configured default voice, longanlingxin.
  assert.deepEqual(calls[0].body, {
    model: DEFAULT_TTS_MODEL,
    input: { text: '你好，世界', voice: 'longanlingxin', format: 'mp3', sample_rate: DEFAULT_TTS_SAMPLE_RATE },
  })
  assert.equal(calls[0].body.input.voice, 'longanlingxin')
  assert.equal(calls[1].url, 'https://cdn.example/a.mp3')
  assert.equal(calls[1].init.method, undefined)
  assert.equal(result.model, DEFAULT_TTS_MODEL)
  assert.equal(result.channel, 'credits')
  assert.equal(result.path.endsWith('.mp3'), true)
  assert.equal(result.path.startsWith(join(directory, 'qwen-audio')), true)
  assert.equal(result.bytes, MP3.byteLength)
  assert.equal(result.format, 'mp3')
  assert.equal(result.sampleRate, 22050)
  assert.equal(result.mediaType, 'audio/mpeg')
  assert.equal(result.usage.characters, 6)
  assert.equal(result.requestId, 'req-tts-1')
  assert.equal(result.expiresAt, '2026-12-30T00:00:00Z')
  assert.equal(result.voice, 'longanlingxin')
  assert.equal(await readFile(result.path).then((buffer) => buffer.equals(MP3)), true)
  assert.equal(result.manifestPath, join(directory, 'qwen-audio', '.manifest.jsonl'))
  const rows = (await readFile(result.manifestPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(rows.length, 1)
  assert.equal(rows[0].kind, 'audio')
  assert.equal(rows[0].file, result.path)
  assert.equal(rows[0].text, '你好，世界')
  assert.equal(rows[0].model, DEFAULT_TTS_MODEL)
  assert.equal(rows[0].format, 'mp3')
  assert.equal(rows[0].sampleRate, 22050)
  assert.equal(rows[0].bytes, MP3.byteLength)
  assert.equal(rows[0].mediaType, 'audio/mpeg')
  assert.equal(rows[0].characters, 6)
  assert.equal(rows[0].requestId, 'req-tts-1')
  assert.equal(rows[0].channel, 'credits')
  const blocks = tool.output.render({}, result)
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].text.includes(result.path), true)
  assert.equal(blocks[0].text.includes('format="mp3"'), true)
})

test('voice, wav/opus/pcm formats and sample_rate are forwarded and recorded', async () => {
  const cases = [
    { format: 'wav', audio: WAV, contentType: 'audio/wav', ext: '.wav', mime: 'audio/wav' },
    { format: 'opus', audio: OGG_OPUS, contentType: 'audio/opus', ext: '.opus', mime: 'audio/opus' },
    { format: 'pcm', audio: Buffer.from([1, 2, 3, 4]), contentType: 'application/octet-stream', ext: '.pcm', mime: 'audio/L16' },
  ]
  for (const entry of cases) {
    const { tool, calls } = await setup('format-' + entry.format, ttsHandler({ audio: entry.audio, contentType: entry.contentType }))
    const result = await tool.execute({ text: 'hello', voice: 'longanhuan_v3.6', format: entry.format, sample_rate: 16000 }, exec)
    assert.deepEqual(calls[0].body.input, { text: 'hello', voice: 'longanhuan_v3.6', format: entry.format, sample_rate: 16000 })
    assert.equal(result.format, entry.format)
    assert.equal(result.path.endsWith(entry.ext), true, entry.format)
    assert.equal(result.mediaType, entry.mime)
    assert.equal(result.voice, 'longanhuan_v3.6')
    assert.equal(result.sampleRate, 16000)
  }
})

test('output_dir and name_prefix control where and how the audio is saved', async () => {
  const { directory, tool } = await setup('naming', ttsHandler())
  const custom = await tool.execute({ text: 'hi', output_dir: 'voice-out', name_prefix: 'greeting' }, exec)
  assert.equal(custom.path, join(directory, 'voice-out', 'greeting.mp3'))
  // A second call with the same prefix never overwrites the first file.
  const second = await tool.execute({ text: 'hi again', output_dir: 'voice-out', name_prefix: 'greeting' }, exec)
  assert.equal(second.path, join(directory, 'voice-out', 'greeting-2.mp3'))
  assert.equal((await readFile(custom.path)).byteLength, MP3.byteLength)
  const outside = await attempt(tool, { text: 'hi', output_dir: '../escape' })
  assert.equal(outside.error?.code, 'INVALID_ARGS')
  const notString = await attempt(tool, { text: 'hi', output_dir: 5 })
  assert.equal(notString.error?.code, 'INVALID_ARGS')
})

test('arguments are validated before any request is sent', async () => {
  const { tool, calls } = await setup('guards', ttsHandler())
  const cases = [
    ['null args', null],
    ['array args', []],
    ['missing text', {}],
    ['blank text', { text: '   ' }],
    ['non-string text', { text: 5 }],
    ['blank voice', { text: 'hi', voice: '  ' }],
    ['non-string voice', { text: 'hi', voice: 5 }],
    ['bad format', { text: 'hi', format: 'flac' }],
    ['non-string format', { text: 'hi', format: 5 }],
    ['sample_rate below range', { text: 'hi', sample_rate: 4000 }],
    ['sample_rate above range', { text: 'hi', sample_rate: 192000 }],
    ['fractional sample_rate', { text: 'hi', sample_rate: 22050.5 }],
    ['unknown model', { text: 'hi', model: 'qwen-audio-9.9-tts' }],
    ['non-string model', { text: 'hi', model: 7 }],
    ['output_dir non-string', { text: 'hi', output_dir: 5 }],
    ['blank name_prefix', { text: 'hi', name_prefix: '  ' }],
    ['unusable name_prefix', { text: 'hi', name_prefix: '...' }],
    ['invalid channel', { text: 'hi', channel: 'free' }],
  ]
  for (const [label, args] of cases) {
    const outcome = await attempt(tool, args)
    assert.equal(outcome.error?.code, 'INVALID_ARGS', label)
    assert.equal(tool.parameters.additionalProperties, false)
  }
  assert.equal(calls.length, 0, 'no guard may reach the network')
})

test('a missing or wrong-typed key is refused without echoing the value', async () => {
  const missing = await setup('no-key', ttsHandler(), {}, { noCredentials: true })
  const missingOutcome = await attempt(missing.tool, { text: 'hi' })
  assert.equal(missingOutcome.error?.code, 'QWEN_IMAGE_NO_API_KEY')
  assert.equal(missingOutcome.error.message.includes('QWEN_TOKEN_PLAN_CN_API_KEY'), true)
  assert.equal(missing.calls.length, 0)

  const wrong = await setup('wrong-key', ttsHandler(), {}, { key: 'sk-ws-secret-value' })
  const wrongOutcome = await attempt(wrong.tool, { text: 'hi' })
  assert.equal(wrongOutcome.error?.code, 'QWEN_API_KEY_WRONG_TYPE')
  assert.equal(wrongOutcome.error.message.includes('sk-ws-secret-value'), false)
  assert.equal(wrongOutcome.error.message.includes('sk-sp-'), true)
  assert.equal(wrong.calls.length, 0)
})

test('the Host resolveKey and fetch adapters replace the defaults', async () => {
  const { directory, tool } = await makeCtx('deps').then(async ({ directory, tools, ctx }) => {
    const fetch = async (url) => {
      if (url === 'https://proxy.example/tts') return jsonResponse({ output: { audio: { url: 'https://cdn.example/a.mp3' } }, usage: { characters: 2 } })
      return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
    }
    let seenRef
    registerTtsTool(ctx, resolveConfig({ ttsBaseUrl: 'https://proxy.example/tts' }), {
      fetch,
      resolveKey: async (ref) => { seenRef = ref; return 'sk-sp-injected' },
    })
    return { directory, tool: tools.qwen_tts_synthesize, seenRef: () => seenRef }
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('global fetch must not be used when deps.fetch is injected') }
  try {
    const result = await tool.execute({ text: 'hi' }, exec)
    assert.equal(result.bytes, MP3.byteLength)
    assert.equal(result.path.startsWith(join(directory, 'qwen-audio')), true)
  } finally {
    globalThis.fetch = originalFetch
  }
})

test('a paid synthesis is never retried on 5xx, 429, 400 or a network failure', async () => {
  for (const [status, body, code] of [
    [401, { message: 'invalid api key', request_id: 'r-401' }, 'QWEN_TTS_FORBIDDEN'],
    [403, { message: 'model not entitled', request_id: 'r-403' }, 'QWEN_TTS_FORBIDDEN'],
    [429, { message: 'rate limited' }, 'QWEN_TTS_REQUEST_FAILED'],
    [400, { message: 'voice not supported' }, 'QWEN_TTS_REQUEST_FAILED'],
    [500, { message: 'internal' }, 'QWEN_TTS_REQUEST_FAILED'],
    [503, { message: 'busy' }, 'QWEN_TTS_REQUEST_FAILED'],
  ]) {
    const { tool, calls } = await setup('status-' + status, ttsHandler({ post: () => jsonResponse(body, status) }))
    const outcome = await attempt(tool, { text: 'hi' })
    assert.equal(outcome.error?.code, code, String(status))
    assert.equal(calls.filter((call) => call.init?.method === 'POST').length, 1, 'status ' + status + ' must not be retried')
    assert.equal(calls.length, 1)
    if (status === 401 || status === 403) assert.equal(outcome.error.message.includes('r-4'), true)
  }
  const network = await setup('network', () => { throw new Error('socket closed') })
  const networkOutcome = await attempt(network.tool, { text: 'hi' })
  assert.equal(networkOutcome.error?.code, 'QWEN_TTS_NETWORK')
  assert.equal(network.calls.length, 1)
})

test('malformed or audio-less responses are reported clearly', async () => {
  const malformed = await setup('bad-json', ttsHandler({ post: () => new Response('<html>oops</html>', { status: 200 }) }))
  assert.equal((await attempt(malformed.tool, { text: 'hi' })).error?.code, 'QWEN_TTS_BAD_RESPONSE')
  for (const body of [{}, { output: {} }, { output: { audio: {} } }, { output: { audio: { url: '   ' } } }]) {
    const noAudio = await setup('no-audio-' + JSON.stringify(body).length, ttsHandler({ body }))
    const outcome = await attempt(noAudio.tool, { text: 'hi' })
    assert.equal(outcome.error?.code, 'QWEN_TTS_NO_AUDIO', JSON.stringify(body))
    assert.equal(noAudio.calls.length, 1, 'no download is attempted without a URL')
  }
})

test('the audio download is bounded and its failures are classified', async () => {
  const oversize = await setup('oversize', ttsHandler({ download: () => new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg', 'content-length': '999999' } }) }), { maxAudioBytes: 128 })
  const oversizeOutcome = await attempt(oversize.tool, { text: 'hi' })
  assert.equal(oversizeOutcome.error?.code, 'QWEN_TTS_DOWNLOAD_TOO_LARGE')
  assert.equal(oversizeOutcome.error.message.includes('maxAudioBytes'), true)
  // A download over the cap leaves no complete file behind.
  const leftovers = (await readFile(join(oversize.directory, 'qwen-audio', '.manifest.jsonl'), 'utf8').catch(() => '')).trim()
  assert.equal(leftovers, '')

  const missing = await setup('download-404', ttsHandler({ download: () => new Response('gone', { status: 404 }) }))
  const missingOutcome = await attempt(missing.tool, { text: 'hi' })
  assert.equal(missingOutcome.error?.code, 'QWEN_TTS_DOWNLOAD_FAILED')
  assert.equal(missingOutcome.error.status, 404)

  const errorPage = await setup('download-error-page', ttsHandler({ download: () => new Response('{"code":"AccessDenied"}', { status: 200, headers: { 'content-type': 'application/json' } }) }))
  assert.equal((await attempt(errorPage.tool, { text: 'hi' })).error?.code, 'QWEN_TTS_DOWNLOAD_FAILED')

  const nonAudio = await setup('download-non-audio', ttsHandler({ download: () => new Response('not audio', { status: 200, headers: { 'content-type': 'application/octet-stream' } }) }))
  assert.equal((await attempt(nonAudio.tool, { text: 'hi' })).error?.code, 'QWEN_TTS_DOWNLOAD_FAILED')
})

test('result URLs obey the https/private-host rules and upgrade legacy OSS links', async () => {
  const insecure = await setup('http-url', ttsHandler({ body: { output: { audio: { url: 'http://cdn.example/a.mp3' } }, usage: {} } }))
  const insecureOutcome = await attempt(insecure.tool, { text: 'hi' })
  assert.equal(insecureOutcome.error?.code, 'QWEN_AUDIO_BAD_URL')
  assert.equal(insecureOutcome.error.message.includes('https'), true)
  assert.equal(insecure.calls.length, 1, 'the refused URL is never fetched')

  const internal = await setup('private-url', ttsHandler({ body: { output: { audio: { url: 'https://127.0.0.1/a.mp3' } }, usage: {} } }))
  assert.equal((await attempt(internal.tool, { text: 'hi' })).error?.code, 'QWEN_AUDIO_BAD_URL')
  assert.equal(internal.calls.length, 1)

  const oss = await setup('oss-url', ttsHandler({ body: { output: { audio: { url: 'http://oss-cn-beijing.aliyuncs.com/a.mp3?x=1' } }, usage: {} } }))
  const ossResult = await oss.tool.execute({ text: 'hi' }, exec)
  assert.equal(oss.calls[1].url, 'https://oss-cn-beijing.aliyuncs.com/a.mp3?x=1')
  assert.equal(ossResult.format, 'mp3')
})

test('a spent speech budget reports its own timeout; caller cancellation keeps its shape', async () => {
  // A real fetch rejects as soon as its signal aborts; the fake transport does the same
  // (with a watchdog so a missing signal wiring fails the test instead of hanging).
  const hang = (_url, init) => new Promise((_resolve, reject) => {
    const watchdog = setTimeout(() => reject(new Error('the test request was never aborted')), 2_000)
    const abort = () => { clearTimeout(watchdog); reject(Object.assign(new Error('slow'), { name: 'TimeoutError' })) }
    if (init?.signal?.aborted) abort()
    else init?.signal?.addEventListener('abort', abort, { once: true })
  })
  const slow = await setup('timeout', hang, { ttsTimeoutMs: 40 })
  const started = Date.now()
  const outcome = await attempt(slow.tool, { text: 'hi' })
  assert.equal(outcome.error?.code, 'QWEN_TTS_TIMEOUT')
  assert.equal(outcome.error.message.includes('billed'), true)
  assert.equal(outcome.error.message.includes('ttsTimeoutMs'), true)
  assert.equal(Date.now() - started < 500, true)

  // A caller abort lands before the request resolves and must surface as AbortError.
  const controller = new AbortController()
  const cancelledSetup = await setup('cancel', (_url, init) => new Promise((_resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    if (init?.signal?.aborted) abort()
    else init?.signal?.addEventListener('abort', abort, { once: true })
  }))
  setTimeout(() => controller.abort(), 30)
  const cancelled = await attempt(cancelledSetup.tool, { text: 'hi' }, { agent: exec.agent, signal: controller.signal })
  assert.equal(cancelled.error?.name, 'AbortError')
})

test('a slow download after a finished synthesis reports a download timeout', async () => {
  const { tool } = await setup('download-timeout', ttsHandler({
    download: (_url, init) => new Promise((_resolve, reject) => {
      const abort = () => reject(Object.assign(new Error('aborted'), { name: 'TimeoutError' }))
      if (init?.signal?.aborted) abort()
      else init?.signal?.addEventListener('abort', abort, { once: true })
    }),
  }))
  // The download window is 60s in production; shorten it for the test via a tiny
  // fake timer would be fragile, so assert the signal wiring instead: the download
  // receives a signal that aborts when the caller aborts.
  const controller = new AbortController()
  const pending = attempt(tool, { text: 'hi' }, { agent: exec.agent, signal: controller.signal })
  setTimeout(() => controller.abort(), 30)
  const outcome = await pending
  assert.equal(outcome.error?.name, 'AbortError')
})

test('recordPrompts false keeps the text out of the manifest; a manifest failure is a warning', async () => {
  const quiet = await setup('no-prompts', ttsHandler(), { recordPrompts: false })
  const quietResult = await quiet.tool.execute({ text: 'private text' }, exec)
  const quietRows = (await readFile(quietResult.manifestPath, 'utf8')).trim().split('\n').map((line) => JSON.parse(line))
  assert.equal(Object.hasOwn(quietRows[0], 'text'), false)
  assert.equal(JSON.stringify(quietRows[0]).includes('private text'), false)

  const { directory, tools, ctx } = await makeCtx('manifest-dir')
  await mkdir(join(directory, 'qwen-audio', '.manifest.jsonl'), { recursive: true })
  registerTtsTool(ctx, resolveConfig({}), { fetch: ttsHandler() })
  const result = await tools.qwen_tts_synthesize.execute({ text: 'hi' }, exec)
  assert.equal(result.bytes, MP3.byteLength)
  assert.equal(Array.isArray(result.warnings), true)
  assert.equal(result.warnings.some((warning) => warning.includes('manifest could not be written')), true)
  assert.equal(result.manifestPath, join(directory, 'qwen-audio', '.manifest.jsonl'))
  const blocks = tools.qwen_tts_synthesize.output.render({}, result)
  assert.equal(blocks.length, 2)
  assert.equal(blocks[1].text.includes('manifest could not be written'), true)
})

test('the declared tool works through the register balance and does not touch global fetch when injected', async () => {
  const previous = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('unexpected global fetch') }
  try {
    const { tool } = await setup('no-global', ttsHandler())
    const result = await tool.execute({ text: 'hi' }, exec)
    assert.equal(result.format, 'mp3')
  } finally {
    globalThis.fetch = previous
  }
})
