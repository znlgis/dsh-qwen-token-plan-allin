/**
 * Unit tests for the audio transport layer: container sniffing, URL safety,
 * bounded/redirect-safe downloads, response parsing and Token Plan key checks.
 * Everything is offline: fetch is injected or stubbed per test.
 */

import { afterEach, beforeEach, test } from 'node:test'
import assert from 'node:assert/strict'
import {
  asrResultOf,
  audioDataUrlOf,
  downloadAudio,
  normalizeResultUrl,
  ttsAudioOf,
} from '../src/audio.js'
import { assertTokenPlanKey, resolveCreditsKey } from '../src/keys.js'
import {
  audioExtensionOfFormat,
  audioFormatFromName,
  audioMimeOfFormat,
  looksLikeErrorPage,
  sniffAudioType,
} from '../src/media.js'
import { isPrivateHostLiteral } from '../src/util.js'

const MP3 = Buffer.concat([Buffer.from('ID3', 'latin1'), Buffer.alloc(64, 1)])
const WAV = Buffer.concat([Buffer.from('RIFF', 'latin1'), Buffer.from([0, 0, 0, 0]), Buffer.from('WAVEfmt ', 'latin1'), Buffer.alloc(32)])
const OGG_OPUS = Buffer.concat([Buffer.from('OggS', 'latin1'), Buffer.alloc(20, 0), Buffer.from('OpusHead', 'latin1'), Buffer.alloc(16)])
const OGG_PLAIN = Buffer.concat([Buffer.from('OggS', 'latin1'), Buffer.alloc(32)])
const FLAC = Buffer.concat([Buffer.from('fLaC', 'latin1'), Buffer.alloc(32)])
const M4A = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from('ftypM4A ', 'latin1'), Buffer.alloc(24)])
const AAC = Buffer.from([0xff, 0xf1, 0x50, 0x80, 0x00, 0x1f, 0xfc])
const AMR = Buffer.from('#!AMR' + String.fromCharCode(10) + '0000000000000000', 'latin1')
const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(16)])

const realFetch = globalThis.fetch
const realEnvKey = 'QWEN_AUDIO_TEST_KEY'
beforeEach(() => {
  globalThis.fetch = async () => { throw new Error('the test must inject or stub fetch') }
})
afterEach(() => {
  globalThis.fetch = realFetch
  delete process.env[realEnvKey]
})

const jsonResponse = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })

test('audio containers are identified from their signature bytes', () => {
  assert.equal(sniffAudioType(WAV), 'audio/wav')
  assert.equal(sniffAudioType(MP3), 'audio/mpeg')
  assert.equal(sniffAudioType(Buffer.from([0xff, 0xfb, 0x90, 0x00])), 'audio/mpeg')
  assert.equal(sniffAudioType(OGG_OPUS), 'audio/opus')
  assert.equal(sniffAudioType(OGG_PLAIN), 'audio/ogg')
  assert.equal(sniffAudioType(FLAC), 'audio/flac')
  assert.equal(sniffAudioType(M4A), 'audio/mp4')
  assert.equal(sniffAudioType(AAC), 'audio/aac')
  assert.equal(sniffAudioType(AMR), 'audio/amr')
  assert.equal(sniffAudioType(WEBM), 'audio/webm')
  assert.equal(sniffAudioType(Buffer.from('plain text, not audio')), undefined)
  assert.equal(sniffAudioType(new Uint8Array(0)), undefined)
  assert.equal(sniffAudioType(undefined), undefined)
  assert.equal(sniffAudioType(Buffer.from([0xff])), undefined)
})

test('audio formats map to mime types, extensions and name suffixes', () => {
  assert.equal(audioMimeOfFormat('mp3'), 'audio/mpeg')
  assert.equal(audioMimeOfFormat('pcm'), 'audio/L16')
  assert.equal(audioMimeOfFormat('unknown'), 'application/octet-stream')
  assert.equal(audioExtensionOfFormat('mp3'), '.mp3')
  assert.equal(audioExtensionOfFormat('opus'), '.opus')
  assert.equal(audioExtensionOfFormat('unknown'), '.audio')
  assert.equal(audioFormatFromName('clip.mp3'), 'mp3')
  assert.equal(audioFormatFromName('CLIP.WAV'), 'wav')
  assert.equal(audioFormatFromName('https://cdn.example/a/clip.opus?sign=1&x=.mp3'), 'opus')
  assert.equal(audioFormatFromName('https://cdn.example/a/clip?name=clip.mp3'), undefined)
  assert.equal(audioFormatFromName('no-extension'), undefined)
  assert.equal(audioFormatFromName('x.m4a'), 'm4a')
  assert.equal(audioFormatFromName('x.raw'), 'pcm')
})

test('a data URL carries the requested audio format and round-trips its bytes', () => {
  const url = audioDataUrlOf(MP3, 'mp3')
  assert.equal(url.startsWith('data:audio/mp3;base64,'), true)
  assert.deepEqual(Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'), MP3)
})

test('error pages are recognized without mistaking binary media for one', () => {
  assert.equal(looksLikeErrorPage(Buffer.from('<!DOCTYPE html><html>')), true)
  assert.equal(looksLikeErrorPage(Buffer.from('<?xml version="1.0"?><Error>')), true)
  assert.equal(looksLikeErrorPage(Buffer.from('{"code":"AccessDenied","message":"no"}')), true)
  assert.equal(looksLikeErrorPage(Buffer.from('plain text body')), false)
  assert.equal(looksLikeErrorPage(MP3), false)
  assert.equal(looksLikeErrorPage(WAV), false)
  assert.equal(looksLikeErrorPage(new Uint8Array(0)), false)
  assert.equal(looksLikeErrorPage(undefined), false)
})

test('private host literals are recognized across IPv4, IPv6 and localhost', () => {
  for (const host of ['localhost', 'localhost.', 'a.localhost', '127.0.0.1', '10.1.2.3', '172.16.0.1', '172.31.255.255', '192.168.0.1', '169.254.1.1', '100.64.0.1', '0.0.0.0', '224.0.0.1', '198.18.0.1', '[::1]', '::1', '::', 'fc00::1', 'fd12::1', 'fe80::1', '::ffff:127.0.0.1', '::ffff:7f00:1']) {
    assert.equal(isPrivateHostLiteral(host), true, host)
  }
  for (const host of ['8.8.8.8', '1.1.1.1', '203.0.113.10', 'example.com', 'cdn.example', '172.32.0.1', '192.169.0.1']) {
    assert.equal(isPrivateHostLiteral(host), false, host)
  }
  assert.equal(isPrivateHostLiteral(''), true)
})

test('result URLs are restricted to https and non-private hosts', () => {
  assert.equal(normalizeResultUrl('https://cdn.example/a.mp3').href, 'https://cdn.example/a.mp3')
  // Legacy OSS result links are upgraded to https on the same host.
  assert.equal(normalizeResultUrl('http://oss-cn-beijing.aliyuncs.com/a.mp3?x=1').href, 'https://oss-cn-beijing.aliyuncs.com/a.mp3?x=1')
  for (const bad of ['http://cdn.example/a.mp3', 'ftp://cdn.example/a.mp3', 'file:///etc/passwd', 'https://user:pass@cdn.example/a.mp3', 'https://127.0.0.1/a.mp3', 'https://localhost/a.mp3', 'https://10.0.0.5/a.mp3', 'https://[::1]/a.mp3', 'not a url']) {
    assert.throws(() => normalizeResultUrl(bad), (error) => error.code === 'QWEN_AUDIO_BAD_URL', bad)
  }
})

test('downloadAudio streams a bounded body and reports its media type', async () => {
  const seen = []
  const fetchImpl = async (url, init) => {
    seen.push({ url, init })
    return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  }
  const downloaded = await downloadAudio('https://cdn.example/a.mp3', { signal: undefined, maxBytes: 1024, format: 'mp3', fetchImpl, codePrefix: 'QWEN_TTS' })
  assert.deepEqual(Buffer.from(downloaded.data), MP3)
  assert.equal(downloaded.mediaType, 'audio/mpeg')
  assert.equal(seen.length, 1)
  assert.equal(seen[0].init.redirect, 'manual')
})

test('downloadAudio sniffs a generic content type and accepts headerless PCM', async () => {
  const wavFetch = async () => new Response(WAV, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
  const wav = await downloadAudio('https://cdn.example/a.wav', { maxBytes: 1024, format: 'wav', fetchImpl: wavFetch, codePrefix: 'QWEN_TTS' })
  assert.equal(wav.mediaType, 'audio/wav')
  const pcmBytes = Buffer.from([1, 2, 3, 4, 5, 6])
  const pcmFetch = async () => new Response(pcmBytes, { status: 200, headers: { 'content-type': 'application/octet-stream' } })
  const pcm = await downloadAudio('https://cdn.example/a.pcm', { maxBytes: 1024, format: 'pcm', fetchImpl: pcmFetch, codePrefix: 'QWEN_TTS' })
  assert.equal(pcm.mediaType, 'audio/L16')
  assert.deepEqual(Buffer.from(pcm.data), pcmBytes)
})

test('downloadAudio refuses error pages, non-audio bodies and HTTP failures', async () => {
  const htmlFetch = async () => new Response('<!DOCTYPE html><html>bad gateway</html>', { status: 200, headers: { 'content-type': 'text/html' } })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: htmlFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_FAILED')
  const jsonFetch = async () => jsonResponse({ code: 'AccessDenied', message: 'no' })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: jsonFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_FAILED')
  const octetErrorFetch = async () => new Response('{"code":"AccessDenied"}', { status: 200, headers: { 'content-type': 'application/octet-stream' } })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: octetErrorFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_FAILED')
  const junkFetch = async () => new Response('not audio at all', { status: 200, headers: { 'content-type': 'application/octet-stream' } })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: junkFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_FAILED')
  const missingFetch = async () => new Response('gone', { status: 404 })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: missingFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_FAILED' && error.status === 404)
  const emptyFetch = async () => new Response(new Uint8Array(0), { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: emptyFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_FAILED')
})

test('downloadAudio follows redirects manually and re-validates every hop', async () => {
  const seen = []
  const redirectFetch = async (url, init) => {
    seen.push(url)
    if (url === 'https://cdn.example/start.mp3') {
      return new Response(null, { status: 302, headers: { location: 'https://cdn.example/real.mp3' } })
    }
    return new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg' } })
  }
  const downloaded = await downloadAudio('https://cdn.example/start.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: redirectFetch, codePrefix: 'QWEN_TTS' })
  assert.equal(downloaded.data.byteLength, MP3.byteLength)
  assert.deepEqual(seen, ['https://cdn.example/start.mp3', 'https://cdn.example/real.mp3'])
  const evilFetch = async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } })
  await assert.rejects(() => downloadAudio('https://cdn.example/start.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: evilFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_AUDIO_BAD_URL')
  let hops = 0
  const loopFetch = async () => { hops += 1; return new Response(null, { status: 302, headers: { location: 'https://cdn.example/loop.mp3' } }) }
  await assert.rejects(() => downloadAudio('https://cdn.example/loop.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: loopFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_FAILED')
  assert.equal(hops, 6)
})

test('downloadAudio refuses a stated or streamed body over the cap', async () => {
  const statedFetch = async () => new Response(MP3, { status: 200, headers: { 'content-type': 'audio/mpeg', 'content-length': '99999' } })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 16, format: 'mp3', fetchImpl: statedFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_TOO_LARGE' && error.message.includes('maxAudioBytes'))
  let cancelled = false
  let index = 0
  const chunks = [new Uint8Array(6), new Uint8Array(6), new Uint8Array(6)]
  const stream = {
    getReader: () => ({
      read: async () => (index < chunks.length ? { done: false, value: chunks[index++] } : { done: true }),
      cancel: async () => { cancelled = true },
      releaseLock: () => {},
    }),
  }
  const streamedFetch = async () => ({ status: 200, ok: true, headers: new Map([['content-type', 'audio/mpeg']]), body: stream })
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 10, format: 'mp3', fetchImpl: streamedFetch, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_DOWNLOAD_TOO_LARGE')
  assert.equal(cancelled, true)
})

test('downloadAudio separates network failures from cancellation', async () => {
  const offline = async () => { throw new Error('socket closed') }
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: offline, codePrefix: 'QWEN_TTS' }), (error) => error.code === 'QWEN_TTS_NETWORK')
  const aborted = async () => { const error = new Error('cancelled'); error.name = 'AbortError'; throw error }
  await assert.rejects(() => downloadAudio('https://cdn.example/a.mp3', { maxBytes: 1024, format: 'mp3', fetchImpl: aborted, codePrefix: 'QWEN_TTS' }), (error) => error.name === 'AbortError')
})

test('ttsAudioOf reads output.audio.url and its fallbacks', () => {
  assert.deepEqual(ttsAudioOf({ output: { audio: { url: ' https://cdn/a.mp3 ', expires_at: '2026-12-29T00:00:00Z' } } }), { url: 'https://cdn/a.mp3', expiresAt: '2026-12-29T00:00:00Z' })
  assert.deepEqual(ttsAudioOf({ output: { audio: { url: 'https://cdn/a.wav' } } }), { url: 'https://cdn/a.wav', expiresAt: undefined })
  assert.deepEqual(ttsAudioOf({ output: { audio: 'https://cdn/a.opus' } }), { url: 'https://cdn/a.opus', expiresAt: undefined })
  assert.deepEqual(ttsAudioOf({ output: { audio_url: 'https://cdn/a.pcm' } }), { url: 'https://cdn/a.pcm', expiresAt: undefined })
  assert.deepEqual(ttsAudioOf({ output: { audio: { url: '   ' } } }), { url: undefined, expiresAt: undefined })
  assert.deepEqual(ttsAudioOf({}), { url: undefined, expiresAt: undefined })
})

test('asrResultOf normalizes text, sentence, usage and request id', () => {
  const rich = asrResultOf({ output: { text: ' hello world ', sentence: [{ text: 'hello world', words: [{ text: 'hello' }] }] }, usage: { duration: 12 }, request_id: 'req-1' })
  assert.equal(rich.text, 'hello world')
  assert.deepEqual(rich.sentence, [{ text: 'hello world', words: [{ text: 'hello' }] }])
  assert.deepEqual(rich.usage, { duration: 12 })
  assert.equal(rich.requestId, 'req-1')
  const fromSentences = asrResultOf({ output: { sentence: [{ text: 'a' }, { text: 'b' }] }, usage: { duration: 3 } })
  assert.equal(fromSentences.text, 'ab')
  const objectSentence = asrResultOf({ output: { sentence: { text: 'single' } } })
  assert.equal(objectSentence.text, 'single')
  assert.equal(objectSentence.usage.duration, undefined)
  assert.equal(asrResultOf({ output: { transcription: ' alt ' } }).text, 'alt')
  // An empty transcript is a valid answer for silence.
  assert.equal(asrResultOf({ output: { text: '' } }).text, '')
  assert.throws(() => asrResultOf({ output: {} }), (error) => error.code === 'QWEN_ASR_BAD_RESPONSE')
  assert.throws(() => asrResultOf({}), (error) => error.code === 'QWEN_ASR_BAD_RESPONSE')
})

test('assertTokenPlanKey enforces the sk-sp- prefix without echoing the value', () => {
  assert.equal(assertTokenPlanKey('  sk-sp-abc  ', 'REF'), 'sk-sp-abc')
  for (const [value, hint] of [['sk-ws-secret-value', true], ['sk-legacy-secret', true], ['other-secret', false]]) {
    assert.throws(() => assertTokenPlanKey(value, 'QWEN_X'), (error) => {
      assert.equal(error.code, 'QWEN_API_KEY_WRONG_TYPE')
      assert.equal(error.message.includes('sk-sp-'), true)
      assert.equal(error.message.includes(value), false, 'the key value must never be echoed')
      assert.equal(error.message.includes('sk-ws-'), hint)
      return true
    })
  }
  for (const blank of ['', '   ', undefined, null, 5]) {
    assert.throws(() => assertTokenPlanKey(blank, 'QWEN_X'), (error) => error.code === 'QWEN_IMAGE_NO_API_KEY')
  }
})

test('resolveCreditsKey prefers deps.resolveKey and still validates its result', async () => {
  const config = { apiKeyEnv: realEnvKey }
  const ctx = { get: () => undefined }
  const injected = await resolveCreditsKey(ctx, config, { resolveKey: async (ref) => { assert.equal(ref, realEnvKey); return 'sk-sp-injected' } })
  assert.equal(injected, 'sk-sp-injected')
  const fromObject = await resolveCreditsKey(ctx, config, { resolveKey: () => ({ value: 'sk-sp-object' }) })
  assert.equal(fromObject, 'sk-sp-object')
  await assert.rejects(() => resolveCreditsKey(ctx, config, { resolveKey: async () => 'sk-ws-wrong' }), (error) => error.code === 'QWEN_API_KEY_WRONG_TYPE')
  await assert.rejects(() => resolveCreditsKey(ctx, config, { resolveKey: async () => undefined }), (error) => error.code === 'QWEN_IMAGE_NO_API_KEY')
  await assert.rejects(() => resolveCreditsKey(ctx, config, { resolveKey: async () => { throw Object.assign(new Error('missing'), { code: 'MISSING_CREDENTIAL' }) } }), (error) => error.code === 'QWEN_IMAGE_NO_API_KEY')
  await assert.rejects(() => resolveCreditsKey(ctx, config, { resolveKey: async () => { throw Object.assign(new Error('bad chars'), { code: 'INVALID_CREDENTIAL' }) } }), (error) => error.code === 'INVALID_CREDENTIAL')
  // Without an injected resolver the credential store then the environment are used.
  process.env[realEnvKey] = 'sk-sp-env'
  assert.equal(await resolveCreditsKey(ctx, config, {}), 'sk-sp-env')
  const store = { get: () => ({ resolve: async () => ({ value: 'sk-sp-store' }) }) }
  assert.equal(await resolveCreditsKey(store, config, {}), 'sk-sp-store')
  process.env[realEnvKey] = 'sk-env-wrong'
  // A wrong-typed environment key is refused when the store has nothing; a valid
  // stored key still wins over the environment.
  await assert.rejects(() => resolveCreditsKey(ctx, config, {}), (error) => error.code === 'QWEN_API_KEY_WRONG_TYPE')
  assert.equal(await resolveCreditsKey(store, config, {}), 'sk-sp-store')
})
