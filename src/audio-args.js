/**
 * Argument validation for `qwen_tts_synthesize` and `qwen_asr_transcribe`,
 * plus the local-file reader that turns a workspace audio path into the base64
 * data URL the ASR endpoint accepts.
 *
 * @module dsh-qwen-token-plan-allin/audio-args
 */

import { readFile } from 'node:fs/promises'
import { isAbsolute, resolve as resolvePath } from 'node:path'
import {
  AUDIO_FORMATS,
  DEFAULT_TTS_FORMAT,
  DEFAULT_TTS_SAMPLE_RATE,
  MAX_ASR_LANGUAGE_HINTS,
  MAX_SAMPLE_RATE,
  MIN_SAMPLE_RATE,
  TTS_FORMATS,
} from './config.js'
import { ImageArgsError, QwenImageError } from './errors.js'
import { audioDataUrlOf, normalizeResultUrl } from './audio.js'
import { parseChannel } from './channel.js'
import { audioFormatFromName, sanitizeFileStem, sniffAudioType } from './media.js'
import { isNonBlankString } from './util.js'
import { resolvesInside } from './workspace.js'

/** Whether a value is a plain options object. */
function isOptionsObject(args) {
  return args !== null && typeof args === 'object' && !Array.isArray(args)
}

/** Validate and normalize one `qwen_tts_synthesize` call. */
export function parseTtsArgs(args, config) {
  if (!isOptionsObject(args)) throw new ImageArgsError('arguments must be an object')
  const channel = parseChannel(args.channel)
  const text = typeof args.text === 'string' ? args.text : ''
  if (text.trim() === '') throw new ImageArgsError('text must be a non-empty string to synthesize')
  if (args.voice !== undefined && !isNonBlankString(args.voice)) {
    throw new ImageArgsError('voice must be a non-empty string when given; omit it to use the configured default voice')
  }
  const voice = isNonBlankString(args.voice) ? args.voice.trim() : (isNonBlankString(config.defaultTtsVoice) ? config.defaultTtsVoice : undefined)
  if (args.format !== undefined && typeof args.format !== 'string') {
    throw new ImageArgsError('format must be one of ' + TTS_FORMATS.join(', '))
  }
  const format = args.format === undefined ? DEFAULT_TTS_FORMAT : args.format.trim().toLowerCase()
  if (!TTS_FORMATS.includes(format)) throw new ImageArgsError('format "' + format + '" must be one of ' + TTS_FORMATS.join(', '))
  const sampleRate = args.sample_rate === undefined ? DEFAULT_TTS_SAMPLE_RATE : args.sample_rate
  if (!Number.isInteger(sampleRate) || sampleRate < MIN_SAMPLE_RATE || sampleRate > MAX_SAMPLE_RATE) {
    throw new ImageArgsError('sample_rate must be an integer from ' + MIN_SAMPLE_RATE + ' to ' + MAX_SAMPLE_RATE)
  }
  if (args.model !== undefined && !isNonBlankString(args.model)) {
    throw new ImageArgsError('model must be a non-empty string when given; use one of ' + config.ttsModels.join(', '))
  }
  const model = isNonBlankString(args.model) ? args.model.trim() : config.defaultTtsModel
  if (!config.ttsModels.includes(model)) {
    throw new ImageArgsError('model "' + model + '" is not a configured Token Plan TTS model; use one of ' + config.ttsModels.join(', '))
  }
  if (args.output_dir !== undefined && typeof args.output_dir !== 'string') throw new ImageArgsError('output_dir must be a string')
  let namePrefix
  if (args.name_prefix !== undefined) {
    if (!isNonBlankString(args.name_prefix)) throw new ImageArgsError('name_prefix must be a non-empty string')
    namePrefix = sanitizeFileStem(args.name_prefix.trim(), config.asciiStems)
    if (namePrefix === undefined) throw new ImageArgsError('name_prefix "' + args.name_prefix + '" has no usable file-name characters')
  }
  return { channel, text, voice, format, sampleRate, model, namePrefix }
}

/** Validate and normalize one `qwen_asr_transcribe` call. */
export function parseAsrArgs(args, config) {
  if (!isOptionsObject(args)) throw new ImageArgsError('arguments must be an object')
  const channel = parseChannel(args.channel)
  let audioPath
  if (args.audio_path !== undefined) {
    if (!isNonBlankString(args.audio_path)) throw new ImageArgsError('audio_path must be a non-empty path inside the session workspace')
    audioPath = args.audio_path.trim()
  }
  let audioUrl
  if (args.audio_url !== undefined) {
    if (!isNonBlankString(args.audio_url)) throw new ImageArgsError('audio_url must be a non-empty https URL')
    audioUrl = args.audio_url.trim()
  }
  if (audioPath !== undefined && audioUrl !== undefined) throw new ImageArgsError('pass either audio_path or audio_url, not both')
  if (audioPath === undefined && audioUrl === undefined) {
    throw new ImageArgsError('pass audio_path (a local file inside the session workspace) or audio_url (a public https URL)')
  }
  if (args.format !== undefined && typeof args.format !== 'string') {
    throw new ImageArgsError('format must be one of ' + AUDIO_FORMATS.join(', '))
  }
  let format = args.format === undefined ? undefined : args.format.trim().toLowerCase()
  if (format !== undefined && !AUDIO_FORMATS.includes(format)) {
    throw new ImageArgsError('format "' + format + '" must be one of ' + AUDIO_FORMATS.join(', '))
  }
  // `parameters.format` is mandatory upstream, so it is derived from the file
  // name/URL path suffix when the caller did not state one.
  if (format === undefined) format = audioFormatFromName(audioPath ?? audioUrl)
  if (format === undefined) {
    throw new ImageArgsError('format is required for ' + (audioPath !== undefined ? 'this audio_path' : 'this audio_url')
      + ': pass format (' + AUDIO_FORMATS.join(', ') + ') or use a file/URL with a known audio extension')
  }
  if (args.model !== undefined && !isNonBlankString(args.model)) {
    throw new ImageArgsError('model must be a non-empty string when given; use one of ' + config.asrModels.join(', '))
  }
  const model = isNonBlankString(args.model) ? args.model.trim() : config.defaultAsrModel
  if (!config.asrModels.includes(model)) {
    throw new ImageArgsError('model "' + model + '" is not a configured Token Plan ASR model; use one of ' + config.asrModels.join(', '))
  }
  let sampleRate
  if (args.sample_rate !== undefined) {
    if (!Number.isInteger(args.sample_rate) || args.sample_rate < MIN_SAMPLE_RATE || args.sample_rate > MAX_SAMPLE_RATE) {
      throw new ImageArgsError('sample_rate must be an integer from ' + MIN_SAMPLE_RATE + ' to ' + MAX_SAMPLE_RATE)
    }
    sampleRate = args.sample_rate
  }
  let languageHints
  if (args.language_hints !== undefined) {
    if (!Array.isArray(args.language_hints) || args.language_hints.length === 0 || args.language_hints.length > MAX_ASR_LANGUAGE_HINTS
      || args.language_hints.some((entry) => !isNonBlankString(entry))) {
      throw new ImageArgsError('language_hints must be an array of 1 to ' + MAX_ASR_LANGUAGE_HINTS + ' non-empty strings')
    }
    languageHints = args.language_hints.map((entry) => entry.trim())
  }
  if (audioUrl !== undefined) {
    // Refuse a non-https, credential-carrying or local/private URL before any
    // billed request; the same check runs again inside the download path for
    // result URLs.
    try {
      normalizeResultUrl(audioUrl, 'audio_url')
    } catch (error) {
      throw new ImageArgsError(error?.message ?? String(error))
    }
  }
  return { channel, audioPath, audioUrl, format, model, sampleRate, languageHints }
}

/**
 * Resolve the ASR input: an https URL is passed through unchanged, while a
 * workspace path is contained (lexically and through symlinks), read, bounded
 * by `maxAudioInputBytes`, and encoded as `data:audio/<format>;base64,...`.
 */
export async function resolveAsrInput(options, session, config) {
  if (options.audioUrl !== undefined) {
    const normalized = normalizeResultUrl(options.audioUrl, 'audio_url')
    return { source: 'url', data: normalized.href, format: options.format }
  }
  const entry = options.audioPath
  const target = isAbsolute(entry) ? entry : resolvePath(session, entry)
  if (!await resolvesInside(session, target)) {
    throw new ImageArgsError('audio_path must stay inside the session workspace (' + session + '); got "' + entry + '"')
  }
  let buffer
  try {
    buffer = await readFile(target)
  } catch (error) {
    if (error?.code === 'ENOENT') throw new ImageArgsError('audio_path entry not found: "' + entry + '"')
    throw new ImageArgsError('audio_path entry could not be read: "' + entry + '": ' + (error?.message ?? String(error)))
  }
  if (buffer.byteLength === 0) throw new ImageArgsError('audio_path entry is empty: "' + entry + '"')
  if (buffer.byteLength > config.maxAudioInputBytes) {
    throw new QwenImageError(
      'audio file "' + entry + '" is ' + buffer.byteLength + ' bytes, over the ' + config.maxAudioInputBytes
        + '-byte cap; split or shrink it before passing audio_path, or raise maxAudioInputBytes',
      'QWEN_ASR_INPUT_TOO_LARGE',
    )
  }
  // A non-PCM clip must actually look like an audio container: a text file
  // renamed to .mp3 would otherwise be base64-encoded and sent to the service.
  const sniffed = sniffAudioType(new Uint8Array(buffer))
  if (sniffed === undefined && options.format !== 'pcm') {
    throw new ImageArgsError('audio_path entry is not a recognized audio file (expected ' + options.format + '): "' + entry + '"')
  }
  return {
    source: 'path',
    data: audioDataUrlOf(buffer, options.format),
    format: options.format,
    bytes: buffer.byteLength,
    mediaType: sniffed,
  }
}
