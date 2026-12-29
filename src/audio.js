/**
 * Audio HTTP surface: TTS synthesis, ASR transcription, bounded audio downloads
 * and response parsing. Every call uses the Token Plan subscription key
 * (sk-sp-) and never retries a paid synthesis/transcription request: a timeout
 * or 5xx may already be billed, so it is reported instead of silently re-sent.
 *
 * @module dsh-qwen-token-plan-allin/audio
 */

import { KNOWN_ASR_MODELS, KNOWN_TTS_MODELS } from './config.js'
import { QwenImageError } from './errors.js'
import { fetchOf, providerMessage, readBodyLimited } from './http.js'
import { audioMimeOfFormat, looksLikeErrorPage, sniffAudioType } from './media.js'
import { isAbortError, isNonBlankString, isPrivateHostLiteral } from './util.js'

const AUDIO_CONTENT_TYPE = /^audio\/[a-z0-9.+-]+$/u
const ERROR_CONTENT_TYPE = /^(?:text\/|application\/(?:json|xml|xhtml\+xml|x-www-form-urlencoded)|.*\+(?:json|xml)$)/u
const MAX_DOWNLOAD_REDIRECTS = 5

/** One `data:audio/<format>;base64,...` URL for an ASR request body. */
export function audioDataUrlOf(buffer, format) {
  return 'data:audio/' + format + ';base64,' + Buffer.from(buffer).toString('base64')
}

/**
 * Validate a media URL before downloading it. Result URLs come from upstream
 * responses, so only https is followed (legacy OSS `http://*.aliyuncs.com` links
 * are upgraded to the same host over https), embedded credentials are refused,
 * and literal loopback/private hosts are rejected to keep fetch from becoming a
 * local-network proxy.
 */
export function normalizeResultUrl(raw, what = 'the audio URL') {
  let url
  try {
    url = new URL(String(raw ?? '').trim())
  } catch {
    throw new QwenImageError(what + ' is not a valid URL: ' + String(raw ?? '').slice(0, 120), 'QWEN_AUDIO_BAD_URL')
  }
  if (url.protocol === 'http:' && /(^|\.)aliyuncs\.com$/iu.test(url.hostname)) {
    url.protocol = 'https:'
    if (url.port === '80') url.port = ''
  }
  if (url.protocol !== 'https:') {
    throw new QwenImageError(what + ' must be an https URL; refusing ' + url.protocol + '//' + url.host + url.pathname, 'QWEN_AUDIO_BAD_URL')
  }
  if (url.username !== '' || url.password !== '') {
    throw new QwenImageError(what + ' must not carry embedded credentials', 'QWEN_AUDIO_BAD_URL')
  }
  if (isPrivateHostLiteral(url.hostname)) {
    throw new QwenImageError(what + ' points at a local or private host (' + url.hostname + '), which is refused', 'QWEN_AUDIO_BAD_URL')
  }
  return url
}

/**
 * Download one audio result into bounded memory plus its media type. Redirects
 * are followed manually so every hop is re-validated, the body is read through
 * `readBodyLimited` (Content-Length pre-check + early stream cancel), and an
 * HTML/JSON error page served with 200 is refused instead of saved as audio.
 */
export async function downloadAudio(url, options) {
  const {
    signal,
    maxBytes,
    format,
    fetchImpl,
    what = 'the generated audio',
    codePrefix = 'QWEN_AUDIO',
  } = options
  const doFetch = fetchOf(fetchImpl)
  let current = normalizeResultUrl(url)
  let response
  for (let hops = 0; ; hops += 1) {
    try {
      response = await doFetch(current.href, { signal, redirect: 'manual' })
    } catch (error) {
      if (isAbortError(error)) throw error
      throw new QwenImageError('downloading ' + what + ' failed before a response: ' + (error?.message ?? String(error)), codePrefix + '_NETWORK')
    }
    const status = response.status
    const location = response.headers.get('location')
    if (status >= 300 && status < 400 && location) {
      try {
        await response.body?.cancel?.()
      } catch {
        // Best effort: the redirect body is throwaway.
      }
      if (hops >= MAX_DOWNLOAD_REDIRECTS) {
        throw new QwenImageError('downloading ' + what + ' redirected more than ' + MAX_DOWNLOAD_REDIRECTS + ' times', codePrefix + '_DOWNLOAD_FAILED')
      }
      current = normalizeResultUrl(new URL(location, current).href)
      continue
    }
    break
  }
  if (!response.ok) {
    throw new QwenImageError('downloading ' + what + ' failed with HTTP ' + response.status, codePrefix + '_DOWNLOAD_FAILED', response.status)
  }
  const header = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase()
  if (header !== '' && ERROR_CONTENT_TYPE.test(header)) {
    try {
      await response.body?.cancel?.()
    } catch {
      // Best effort.
    }
    throw new QwenImageError('downloading ' + what + ' failed: the response is ' + header + ', not audio', codePrefix + '_DOWNLOAD_FAILED')
  }
  const data = await readBodyLimited(response, maxBytes, what, 'maxAudioBytes', codePrefix + '_DOWNLOAD_TOO_LARGE')
  if (data.byteLength === 0) {
    throw new QwenImageError('the downloaded audio was empty', codePrefix + '_DOWNLOAD_FAILED')
  }
  if (looksLikeErrorPage(data)) {
    throw new QwenImageError('downloading ' + what + ' failed: the body looks like an error page, not audio', codePrefix + '_DOWNLOAD_FAILED')
  }
  const sniffed = sniffAudioType(data)
  const headerAudio = AUDIO_CONTENT_TYPE.test(header) ? header : undefined
  // PCM is headerless by definition; every other format must carry either an
  // audio Content-Type or a recognized container signature.
  if (format !== 'pcm' && sniffed === undefined && headerAudio === undefined) {
    throw new QwenImageError('the downloaded file is not a recognized audio file (expected ' + format + ')', codePrefix + '_DOWNLOAD_FAILED')
  }
  return { data, mediaType: sniffed ?? headerAudio ?? audioMimeOfFormat(format) }
}

/** Parse one audio response body or fail with the family's stable code. */
function parseAudioJson(text, code, what) {
  try {
    return JSON.parse(text)
  } catch {
    throw new QwenImageError(what + ' response was not JSON: ' + String(text ?? '').trim().slice(0, 200), code)
  }
}

/**
 * POST one TTS synthesis and return the parsed body. The request is never
 * retried: a timeout or 5xx may already have been billed, so it is reported and
 * the caller decides whether to spend again.
 */
export async function requestTts(options) {
  const { baseUrl, apiKey, model, text, voice, format, sampleRate, signal, fetchImpl } = options
  const input = { text, format, sample_rate: sampleRate }
  // Voice is omitted when the caller did not choose one, letting the service use
  // its own default (the documented voices differ by model version).
  if (isNonBlankString(voice)) input.voice = voice
  const doFetch = fetchOf(fetchImpl)
  let response
  try {
    response = await doFetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
      },
      body: JSON.stringify({ model, input }),
      signal,
    })
  } catch (error) {
    if (isAbortError(error)) throw error
    throw new QwenImageError('the speech request failed before a response: ' + (error?.message ?? String(error)), 'QWEN_TTS_NETWORK')
  }
  const textBody = await response.text()
  if (!response.ok) {
    const detail = providerMessage(textBody, response.status)
    if (response.status === 401 || response.status === 403) {
      throw new QwenImageError(
        'the speech request was refused: ' + detail
          + ' — the API key is missing or expired, or this account is not entitled to ' + model + '; '
          + 'TTS works with one of: ' + KNOWN_TTS_MODELS.join(', '),
        'QWEN_TTS_FORBIDDEN',
        response.status,
      )
    }
    if (response.status === 429) {
      throw new QwenImageError('the speech request was refused: ' + detail + ' — the plan rate limit or character quota was reached; retry later', 'QWEN_TTS_REQUEST_FAILED', 429)
    }
    throw new QwenImageError('the speech request was refused: ' + detail + ' — the model, voice, format, sample_rate or text was rejected', 'QWEN_TTS_REQUEST_FAILED', response.status)
  }
  return parseAudioJson(textBody, 'QWEN_TTS_BAD_RESPONSE', 'the speech')
}

/**
 * POST one ASR transcription and return the parsed body. `data` is either an
 * https URL or a `data:audio/<format>;base64,...` payload built from a workspace
 * file. Like TTS, this paid call is never retried automatically.
 */
export async function requestAsr(options) {
  const { baseUrl, apiKey, model, data, format, sampleRate, languageHints, signal, fetchImpl } = options
  const parameters = { format }
  if (sampleRate !== undefined) parameters.sample_rate = sampleRate
  if (languageHints !== undefined) parameters.language_hints = languageHints
  const body = JSON.stringify({
    model,
    input: { messages: [{ role: 'user', content: [{ input_audio: { data } }] }] },
    parameters,
  })
  const doFetch = fetchOf(fetchImpl)
  let response
  try {
    response = await doFetch(baseUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': 'Bearer ' + apiKey,
      },
      body,
      signal,
    })
  } catch (error) {
    if (isAbortError(error)) throw error
    throw new QwenImageError('the transcription request failed before a response: ' + (error?.message ?? String(error)), 'QWEN_ASR_NETWORK')
  }
  const textBody = await response.text()
  if (!response.ok) {
    const detail = providerMessage(textBody, response.status)
    if (response.status === 401 || response.status === 403) {
      throw new QwenImageError(
        'the transcription request was refused: ' + detail
          + ' — the API key is missing or expired, or this account is not entitled to ' + model + '; '
          + 'ASR works with one of: ' + KNOWN_ASR_MODELS.join(', '),
        'QWEN_ASR_FORBIDDEN',
        response.status,
      )
    }
    if (response.status === 429) {
      throw new QwenImageError('the transcription request was refused: ' + detail + ' — the plan rate limit or duration quota was reached; retry later', 'QWEN_ASR_REQUEST_FAILED', 429)
    }
    if (response.status === 400 && /duration|too\s+long|exceed|(?:5|five)\s*min|max(?:imum)?\s*(?:length|seconds|minutes)|超过|时长|过长/iu.test(detail)) {
      throw new QwenImageError(
        'the transcription request was refused: ' + detail
          + ' — non-realtime ASR accepts at most 5 minutes per request; split the audio into shorter clips (each within 5 minutes) and retry',
        'QWEN_ASR_AUDIO_TOO_LONG',
        400,
      )
    }
    throw new QwenImageError('the transcription request was refused: ' + detail + ' — the model, audio format, sample_rate, language_hints or audio itself was rejected', 'QWEN_ASR_REQUEST_FAILED', response.status)
  }
  return parseAudioJson(textBody, 'QWEN_ASR_BAD_RESPONSE', 'the transcription')
}

/** Extract the audio URL and expiry from a TTS response body. */
export function ttsAudioOf(body) {
  const output = body?.output ?? {}
  const audio = output.audio
  let url
  if (typeof audio === 'string') url = audio.trim()
  else if (isNonBlankString(audio?.url)) url = audio.url.trim()
  else if (isNonBlankString(output.audio_url)) url = output.audio_url.trim()
  const expiresAt = isNonBlankString(audio?.expires_at) ? audio.expires_at.trim() : undefined
  return { url: isNonBlankString(url) ? url : undefined, expiresAt }
}

/** Extract text, sentence-level detail, usage and request id from an ASR body. */
export function asrResultOf(body) {
  const output = body?.output ?? {}
  const sentence = output.sentence !== undefined ? output.sentence : output.sentences
  let text
  if (typeof output.text === 'string') text = output.text.trim()
  else if (typeof output.transcription === 'string') text = output.transcription.trim()
  else if (Array.isArray(sentence)) {
    const joined = sentence.map((entry) => (typeof entry?.text === 'string' ? entry.text : '')).join('').trim()
    if (joined !== '') text = joined
  } else if (sentence !== null && typeof sentence === 'object' && typeof sentence.text === 'string') {
    text = sentence.text.trim()
  }
  if (text === undefined) {
    throw new QwenImageError('the transcription response carried no text', 'QWEN_ASR_BAD_RESPONSE')
  }
  const usage = body?.usage !== null && typeof body?.usage === 'object' && !Array.isArray(body.usage) ? body.usage : {}
  const rawRequestId = body?.request_id ?? body?.requestId
  return {
    text,
    ...(sentence !== undefined ? { sentence } : {}),
    usage,
    ...(isNonBlankString(rawRequestId) ? { requestId: String(rawRequestId).trim() } : {}),
  }
}
