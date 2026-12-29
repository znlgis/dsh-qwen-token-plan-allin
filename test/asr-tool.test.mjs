/**
 * Tests for `qwen_asr_transcribe`: local workspace audio (base64 data URL),
 * public https URLs, format derivation, size/containment guards, response
 * parsing, key discipline, timeouts and error mapping. Fully offline.
 */

import { after, test } from 
  'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DEFAULT_ASR_BASE_URL, DEFAULT_ASR_MODEL, resolveConfig } from '../src/config.js'
import { registerAsrTool } from '../src/tools/asr.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-asr-tool-'))
const outside = await mkdtemp(join(tmpdir(), 'qwen-asr-outside-'))
after(async () => {
  await rm(root, { recursive: true, force: true })
  await rm(outside, { recursive: true, force: true })
})

const MP3 = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.alloc(80, 3)])
const WAV = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from([0, 0, 0, 0]), Buffer.from('WAVEfmt ', 'latin1'), Buffer.alloc(40)])
const PCM = Buffer.from([1, 2, 3, 4, 5, 6, 7, 8])
const ASR_OK = { output: { text: 'hello world', sentence: [{ text: 'hello world', words: [{ text: 'hello', begin_time: 0, end_time: 300 }] }] }, usage: { duration: 12 }, request_id: 'req-asr-1' }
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

const setup = async (name, handler, config = {}, options = {}) => {
  const { directory, tools, ctx } = await makeCtx(name, options)
  const calls = []
  const fetch = async (url, init) => {
    calls.push({ url: String(url), init, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    return handler(String(url), init, calls.length)
  }
  registerAsrTool(ctx, resolveConfig(config), { fetch, ...(options.deps ?? {}) })
  return { directory, tools, calls, tool: tools.qwen_asr_transcribe }
}
const okHandler = (body = ASR_OK) => () => jsonResponse(body)
const attempt = async (tool, args, execOverride = exec) => {
  try {
    return { value: await tool.execute(args, execOverride) }
  } catch (error) {
    return { error }
  }
}

test('the tool registers with a deadline, schema, renderer and presentation', async () => {
  const { tool } = await setup('register', okHandler())
  assert.equal(tool.name, 'qwen_asr_transcribe')
  assert.equal(Number.isInteger(tool.timeoutMs) && tool.timeoutMs > 0, true)
  assert.equal(tool.isConcurrencySafe(), true)
  assert.equal(tool.parameters.properties.model.enum.includes(DEFAULT_ASR_MODEL), true)
  assert.deepEqual(tool.parameters.properties.channel.enum, ['auto', 'credits', 'harness'])
  assert.deepEqual(tool.parameters.properties.language_hints.items, { type: 'string' })
  assert.deepEqual(tool.presentCall({ audio_path: 'clip.mp3', format: 'mp3' }), {
    card: 'generic',
    title: 'Transcribe audio (qwen-audio-3.0-asr-flash)',
    kind: 'other',
    rawInput: { audio_path: 'clip.mp3', audio_url: undefined, format: 'mp3' },
  })
  assert.equal(tool.presentCall(null).rawInput.audio_path, undefined)
  assert.deepEqual(tool.output.presentationMeta({}, { text: 'hi' }), { text: 'hi' })
})

test('a local workspace audio file is sent as a base64 data URL with derived format', async () => {
  const { directory, tool, calls } = await setup('local-default', okHandler())
  await writeFile(join(directory, 'clip.mp3'), MP3)
  const result = await tool.execute({ audio_path: 'clip.mp3' }, exec)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].url, DEFAULT_ASR_BASE_URL)
  assert.equal(calls[0].init.method, 'POST')
  assert.equal(calls[0].init.headers.Authorization, 'Bearer sk-sp-test')
  assert.equal(calls[0].init.headers['Content-Type'], 'application/json')
  const body = calls[0].body
  assert.equal(body.model, DEFAULT_ASR_MODEL)
  assert.equal(body.input.messages[0].role, 'user')
  assert.equal(body.input.messages[0].content[0].input_audio.data, 'data:audio/mp3;base64,' + MP3.toString('base64'))
  assert.deepEqual(body.parameters, { format: 'mp3' })
  assert.equal(result.model, DEFAULT_ASR_MODEL)
  assert.equal(result.channel, 'credits')
  assert.equal(result.text, 'hello world')
  assert.deepEqual(result.sentence, ASR_OK.output.sentence)
  assert.deepEqual(result.usage, { duration: 12 })
  assert.equal(result.requestId, 'req-asr-1')
  assert.equal(result.format, 'mp3')
  assert.equal(result.source, 'path')
  assert.equal(result.inputBytes, MP3.byteLength)
  const blocks = tool.output.render({}, result)
  assert.equal(blocks.length, 1)
  assert.equal(blocks[0].text.includes('hello world'), true)
  assert.equal(blocks[0].text.includes('format="mp3"'), true)
})

test('explicit format, sample_rate and language_hints are forwarded for a wav file', async () => {
  const { directory, tool, calls } = await setup('local-options', okHandler({ output: { text: '你好' }, usage: { duration: 3 } }))
  await writeFile(join(directory, 'recording.bin'), WAV)
  const result = await tool.execute({ audio_path: 'recording.bin', format: 'wav', sample_rate: 16000, language_hints: ['zh', 'en'], model: 'qwen-audio-3.0-asr-flash' }, exec)
  const body = calls[0].body
  assert.deepEqual(body.parameters, { format: 'wav', sample_rate: 16000, language_hints: ['zh', 'en'] })
  assert.equal(body.input.messages[0].content[0].input_audio.data, 'data:audio/wav;base64,' + WAV.toString('base64'))
  assert.equal(result.format, 'wav')
  assert.equal(result.text, '你好')
  assert.equal(Object.hasOwn(result, 'sentence'), false, 'no sentence field when the service returned none')
})

test('a pcm file needs no magic and is accepted with an explicit format', async () => {
  const { directory, tool, calls } = await setup('pcm-input', okHandler())
  await writeFile(join(directory, 'raw.pcm'), PCM)
  const result = await tool.execute({ audio_path: 'raw.pcm' }, exec)
  assert.equal(calls[0].body.parameters.format, 'pcm')
  assert.equal(calls[0].body.input.messages[0].content[0].input_audio.data, 'data:audio/pcm;base64,' + PCM.toString('base64'))
  assert.equal(result.format, 'pcm')
})

test('a public https URL is passed through and its extension derives format', async () => {
  const { tool, calls } = await setup('url-default', okHandler())
  const result = await tool.execute({ audio_url: 'https://cdn.example/audio/clip.wav?sign=abc&x=.mp3' }, exec)
  assert.equal(calls.length, 1)
  assert.equal(calls[0].body.input.messages[0].content[0].input_audio.data, 'https://cdn.example/audio/clip.wav?sign=abc&x=.mp3')
  assert.deepEqual(calls[0].body.parameters, { format: 'wav' })
  assert.equal(result.source, 'url')
  assert.equal(result.format, 'wav')
  assert.equal(Object.hasOwn(result, 'inputBytes'), false)
})

test('a URL without a known suffix needs an explicit format', async () => {
  const { tool, calls } = await setup('url-no-ext', okHandler())
  const missing = await attempt(tool, { audio_url: 'https://cdn.example/download?id=42' })
  assert.equal(missing.error?.code, 'INVALID_ARGS')
  assert.equal(missing.error.message.includes('format is required'), true)
  assert.equal(calls.length, 0)
  const withFormat = await tool.execute({ audio_url: 'https://cdn.example/download?id=42', format: 'MP3' }, exec)
  assert.equal(calls[0].body.parameters.format, 'mp3')
  assert.equal(withFormat.format, 'mp3')
})

test('unsafe or non-https URLs are refused before any request', async () => {
  const { tool, calls } = await setup('url-safety', okHandler())
  for (const url of [
    'http://cdn.example/a.mp3',
    'ftp://cdn.example/a.mp3',
    'https://user:pass@cdn.example/a.mp3',
    'https://127.0.0.1/a.mp3',
    'https://localhost/a.mp3',
    'https://10.1.2.3/a.mp3',
    'https://[::1]/a.mp3',
    'not a url',
  ]) {
    const outcome = await attempt(tool, { audio_url: url, format: 'mp3' })
    assert.equal(outcome.error?.code, 'INVALID_ARGS', url)
  }
  assert.equal(calls.length, 0)
})

test('local paths are contained, bounded and sniffed before any request', async () => {
  const { tool, calls } = await setup('path-guards', okHandler())
  await writeFile(join(outside, 'ref.mp3'), MP3)
  await writeFile(join(root, 'path-guards', 'notes.mp3'), 'this is not audio at all')
  await writeFile(join(root, 'path-guards', 'empty.wav'), Buffer.alloc(0))
  const cases = [
    ['outside the workspace', join(outside, 'ref.mp3'), 'INVALID_ARGS'],
    ['traversal outside', '../qwen-asr-outside-any/ref.mp3', 'INVALID_ARGS'],
    ['missing file', 'nope.mp3', 'INVALID_ARGS'],
    ['a directory', '.', 'INVALID_ARGS'],
    ['empty file', 'empty.wav', 'INVALID_ARGS'],
    ['not audio', 'notes.mp3', 'INVALID_ARGS'],
  ]
  for (const [label, audioPath, code] of cases) {
    const outcome = await attempt(tool, { audio_path: audioPath })
    assert.equal(outcome.error?.code, code, label)
  }
  assert.equal(calls.length, 0)

  const capped = await setup('path-capped', okHandler(), { maxAudioInputBytes: 16 })
  await writeFile(join(capped.directory, 'big.mp3'), MP3)
  const cappedOutcome = await attempt(capped.tool, { audio_path: 'big.mp3' })
  assert.equal(cappedOutcome.error?.code, 'QWEN_ASR_INPUT_TOO_LARGE')
  assert.equal(cappedOutcome.error.message.includes('maxAudioInputBytes'), true)
  assert.equal(capped.calls.length, 0)
})

test('argument validation refuses malformed calls before any request', async () => {
  const { tool, calls } = await setup('guards', okHandler())
  const cases = [
    ['null args', null],
    ['empty args', {}],
    ['both path and url', { audio_path: 'a.mp3', audio_url: 'https://cdn.example/a.mp3' }],
    ['blank path', { audio_path: '  ' }],
    ['non-string path', { audio_path: 5 }],
    ['blank url', { audio_url: '  ' }],
    ['non-string url', { audio_url: 5 }],
    ['no derivable format', { audio_path: 'clip.unknown' }],
    ['bad format', { audio_path: 'clip.mp3', format: 'm4b' }],
    ['non-string format', { audio_path: 'clip.mp3', format: 5 }],
    ['unknown model', { audio_path: 'clip.mp3', model: 'qwen-audio-9-asr' }],
    ['non-string model', { audio_path: 'clip.mp3', model: 7 }],
    ['sample_rate below range', { audio_path: 'clip.mp3', sample_rate: 4000 }],
    ['sample_rate above range', { audio_path: 'clip.mp3', sample_rate: 192000 }],
    ['fractional sample_rate', { audio_path: 'clip.mp3', sample_rate: 8000.5 }],
    ['empty language_hints', { audio_path: 'clip.mp3', language_hints: [] }],
    ['too many language_hints', { audio_path: 'clip.mp3', language_hints: ['a', 'b', 'c', 'd', 'e'] }],
    ['blank language_hint', { audio_path: 'clip.mp3', language_hints: ['zh', ' '] }],
    ['non-array language_hints', { audio_path: 'clip.mp3', language_hints: 'zh' }],
    ['invalid channel', { audio_path: 'clip.mp3', channel: 'free' }],
  ]
  for (const [label, args] of cases) {
    const outcome = await attempt(tool, args)
    assert.equal(outcome.error?.code, 'INVALID_ARGS', label)
  }
  assert.equal(calls.length, 0)
  assert.equal(tool.parameters.additionalProperties, false)
})

test('a missing or wrong-typed key is refused without echoing the value', async () => {
  const missing = await setup('no-key', okHandler(), {}, { noCredentials: true })
  const missingOutcome = await attempt(missing.tool, { audio_url: 'https://cdn.example/a.mp3' })
  assert.equal(missingOutcome.error?.code, 'QWEN_IMAGE_NO_API_KEY')
  assert.equal(missingOutcome.error.message.includes('QWEN_TOKEN_PLAN_CN_API_KEY'), true)
  assert.equal(missing.calls.length, 0)

  const wrong = await setup('wrong-key', okHandler(), {}, { key: 'sk-secret-legacy' })
  const wrongOutcome = await attempt(wrong.tool, { audio_url: 'https://cdn.example/a.mp3' })
  assert.equal(wrongOutcome.error?.code, 'QWEN_API_KEY_WRONG_TYPE')
  assert.equal(wrongOutcome.error.message.includes('sk-secret-legacy'), false)
  assert.equal(wrong.calls.length, 0)
})

test('the Host resolveKey and fetch adapters replace the defaults', async () => {
  const { directory, tools, ctx } = await makeCtx('deps')
  const seen = []
  const fetch = async (url, init) => { seen.push({ url, init }); return jsonResponse(ASR_OK) }
  let seenRef
  registerAsrTool(ctx, resolveConfig({ asrBaseUrl: 'https://proxy.example/asr' }), {
    fetch,
    resolveKey: async (ref) => { seenRef = ref; return 'sk-sp-injected' },
  })
  const originalFetch = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('global fetch must not be used when deps.fetch is injected') }
  try {
    const result = await tools.qwen_asr_transcribe.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)
    assert.equal(result.text, 'hello world')
  } finally {
    globalThis.fetch = originalFetch
  }
  assert.equal(seen.length, 1)
  assert.equal(seen[0].url, 'https://proxy.example/asr')
  assert.equal(seen[0].init.headers.Authorization, 'Bearer sk-sp-injected')
  assert.equal(seenRef, 'QWEN_TOKEN_PLAN_CN_API_KEY')
})

test('a paid transcription is never retried; statuses map to actionable codes', async () => {
  const cases = [
    [401, { message: 'invalid api key', request_id: 'r-401' }, 'QWEN_ASR_FORBIDDEN'],
    [403, { message: 'not entitled' }, 'QWEN_ASR_FORBIDDEN'],
    [429, { message: 'rate limited' }, 'QWEN_ASR_REQUEST_FAILED'],
    [400, { message: 'format is invalid' }, 'QWEN_ASR_REQUEST_FAILED'],
    [500, { message: 'internal' }, 'QWEN_ASR_REQUEST_FAILED'],
    [503, { message: 'busy' }, 'QWEN_ASR_REQUEST_FAILED'],
  ]
  for (const [status, body, code] of cases) {
    const { tool, calls } = await setup('status-' + status, () => jsonResponse(body, status))
    const outcome = await attempt(tool, { audio_url: 'https://cdn.example/a.mp3' })
    assert.equal(outcome.error?.code, code, String(status))
    assert.equal(calls.length, 1, 'status ' + status + ' must not be retried')
    if (status === 401) assert.equal(outcome.error.message.includes('r-401'), true)
  }
  const network = await setup('network', () => { throw new Error('socket closed') })
  const networkOutcome = await attempt(network.tool, { audio_url: 'https://cdn.example/a.mp3' })
  assert.equal(networkOutcome.error?.code, 'QWEN_ASR_NETWORK')
  assert.equal(network.calls.length, 1)
})

test('an over-long clip or 5-minute limit is reported with a split hint', async () => {
  for (const message of [
    'audio duration exceeds the 5 minutes limit',
    'The audio is too long: maximum length is 300 seconds',
    '音频时长超过 5 分钟限制',
  ]) {
    const { tool } = await setup('too-long-' + message.length, () => jsonResponse({ message }, 400))
    const outcome = await attempt(tool, { audio_url: 'https://cdn.example/long.mp3' })
    assert.equal(outcome.error?.code, 'QWEN_ASR_AUDIO_TOO_LONG', message)
    assert.equal(outcome.error.message.includes('5 minutes'), true)
    assert.equal(/split/iu.test(outcome.error.message), true)
  }
})

test('malformed or text-less responses are reported clearly', async () => {
  const malformed = await setup('bad-json', () => new Response('<html>oops</html>', { status: 200 }))
  assert.equal((await attempt(malformed.tool, { audio_url: 'https://cdn.example/a.mp3' })).error?.code, 'QWEN_ASR_BAD_RESPONSE')
  for (const body of [{}, { output: {} }, { output: { sentence: [] } }]) {
    const empty = await setup('no-text-' + JSON.stringify(body).length, () => jsonResponse(body))
    assert.equal((await attempt(empty.tool, { audio_url: 'https://cdn.example/a.mp3' })).error?.code, 'QWEN_ASR_BAD_RESPONSE', JSON.stringify(body))
  }
})

test('sentence variants and usage survive parsing', async () => {
  const { tool } = await setup('sentence-object', () => jsonResponse({ output: { sentence: { text: 'only sentence' } }, usage: { duration: 4.5 } }))
  const result = await tool.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)
  assert.equal(result.text, 'only sentence')
  assert.deepEqual(result.sentence, { text: 'only sentence' })
  assert.deepEqual(result.usage, { duration: 4.5 })

  const fromList = await setup('sentence-list', () => jsonResponse({ output: { sentence: [{ text: 'a' }, { text: 'b' }] } }))
  assert.equal((await fromList.tool.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)).text, 'ab')
  const withTranscription = await setup('transcription-field', () => jsonResponse({ output: { transcription: ' alt ' } }))
  assert.equal((await withTranscription.tool.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)).text, 'alt')
  // Empty text is a valid answer for silent audio.
  const silent = await setup('silent', () => jsonResponse({ output: { text: '' } }))
  assert.equal((await silent.tool.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)).text, '')
})

test('a spent transcription budget reports its own timeout; caller cancellation keeps its shape', async () => {
  const hang = (_url, init) => new Promise((_resolve, reject) => {
    const watchdog = setTimeout(() => reject(new Error('the test request was never aborted')), 2_000)
    const abort = () => { clearTimeout(watchdog); reject(Object.assign(new Error('slow'), { name: 'TimeoutError' })) }
    if (init?.signal?.aborted) abort()
    else init?.signal?.addEventListener('abort', abort, { once: true })
  })
  const slow = await setup('timeout', hang, { asrTimeoutMs: 40 })
  const started = Date.now()
  const outcome = await attempt(slow.tool, { audio_url: 'https://cdn.example/a.mp3' })
  assert.equal(outcome.error?.code, 'QWEN_ASR_TIMEOUT')
  assert.equal(outcome.error.message.includes('billed'), true)
  assert.equal(outcome.error.message.includes('asrTimeoutMs'), true)
  assert.equal(Date.now() - started < 1_500, true)

  const controller = new AbortController()
  const cancelledSetup = await setup('cancel', (_url, init) => new Promise((_resolve, reject) => {
    const abort = () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' }))
    if (init?.signal?.aborted) abort()
    else init?.signal?.addEventListener('abort', abort, { once: true })
  }))
  setTimeout(() => controller.abort(), 30)
  const cancelled = await attempt(cancelledSetup.tool, { audio_url: 'https://cdn.example/a.mp3' }, { agent: exec.agent, signal: controller.signal })
  assert.equal(cancelled.error?.name, 'AbortError')
})

test('the tool works without touching global fetch when a transport is injected', async () => {
  const previous = globalThis.fetch
  globalThis.fetch = async () => { throw new Error('unexpected global fetch') }
  try {
    const { tool } = await setup('no-global', okHandler())
    const result = await tool.execute({ audio_url: 'https://cdn.example/a.mp3' }, exec)
    assert.equal(result.text, 'hello world')
  } finally {
    globalThis.fetch = previous
  }
})
