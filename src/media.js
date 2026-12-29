/**
 * Container sniffing, pixel dimensions and file-name formatting for the images
 * and videos the service returns.
 *
 * @module dsh-qwen-token-plan-allin/media-media
 */

import { SIZE_PRESETS } from './config.js'

/** Identify a supported image container from its signature bytes. */
export function sniffMediaType(data) {
  const at = (offset, bytes) => bytes.every((byte, index) => data[offset + index] === byte)
  if (at(0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'image/png'
  if (at(0, [0xff, 0xd8, 0xff])) return 'image/jpeg'
  if (at(0, [0x47, 0x49, 0x46, 0x38])) return 'image/gif'
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) return 'image/webp'
  return undefined
}

/** Identify a supported video container from its signature bytes. */
export function sniffVideoType(data) {
  const at = (offset, bytes) => bytes.every((byte, index) => data[offset + index] === byte)
  if (data.byteLength >= 12 && at(4, [0x66, 0x74, 0x79, 0x70])) return 'video/mp4'
  if (at(0, [0x1a, 0x45, 0xdf, 0xa3])) return 'video/webm'
  return undefined
}

/**
 * Pixel dimensions of a PNG, JPEG, WebP or GIF buffer, read from the container
 * header. Used only to derive a same-shape output size, so an unparsable header
 * is reported as "unknown" rather than failing the call.
 */
export function imageDimensionsOf(data) {
  const view = new DataView(data.buffer, data.byteOffset, data.byteLength)
  const at = (offset, bytes) => bytes.every((value, index) => data[offset + index] === value)
  // A container header can be truncated, and every read below is bounded by the
  // bytes the caller handed in; an unreadable header means "unknown size".
  try {
    // PNG: IHDR is the first chunk, width then height as big-endian u32.
    if (at(0, [0x89, 0x50, 0x4e, 0x47])) {
      return { width: view.getUint32(16), height: view.getUint32(20) }
    }
    // GIF: logical screen descriptor, little-endian u16 pair.
    if (at(0, [0x47, 0x49, 0x46, 0x38])) {
      return { width: view.getUint16(6, true), height: view.getUint16(8, true) }
    }
    // WebP: VP8X carries canvas size minus one in 24-bit fields.
    if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x45, 0x42, 0x50])) {
      if (at(12, [0x56, 0x50, 0x38, 0x58])) {
        const width = 1 + (data[24] | (data[25] << 8) | (data[26] << 16))
        const height = 1 + (data[27] | (data[28] << 8) | (data[29] << 16))
        return { width, height }
      }
      if (at(12, [0x56, 0x50, 0x38, 0x20])) {
        const width = view.getUint16(26, true) & 0x3fff
        const height = view.getUint16(28, true) & 0x3fff
        return { width, height }
      }
      if (at(12, [0x56, 0x50, 0x38, 0x4c])) {
        const width = 1 + (data[21] | ((data[22] & 0x3f) << 8))
        const height = 1 + ((data[22] >> 6) | (data[23] << 2) | ((data[24] & 0x0f) << 10))
        return { width, height }
      }
      return undefined
    }
    // JPEG: walk the marker segments to the first SOFn frame header.
    if (at(0, [0xff, 0xd8, 0xff])) {
      let offset = 2
      while (offset + 9 < data.byteLength) {
        if (data[offset] !== 0xff) {
          offset += 1
          continue
        }
        const marker = data[offset + 1]
        if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
          offset += 2
          continue
        }
        const length = view.getUint16(offset + 2)
        const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc
        if (isFrame) {
          return { width: view.getUint16(offset + 7), height: view.getUint16(offset + 5) }
        }
        offset += 2 + length
      }
    }
  } catch {
    return undefined
  }
  return undefined
}

/**
 * Dimensions of an inline data URL, read from a bounded prefix of its decoded
 * payload. Only the header matters, so a long base64 body is never fully decoded.
 * An unsupported or truncated payload reads as `undefined` and skips the check
 * instead of rejecting a request the service might accept.
 */
export function dataUrlDimensions(url) {
  const comma = url.indexOf(',')
  if (comma === -1) return undefined
  const header = url.slice(5, comma).toLowerCase()
  if (!header.includes('base64')) return undefined
  const payload = url.slice(comma + 1)
  // A base64 prefix must end on a quantum boundary to decode without a tail error.
  const length = Math.min(payload.length, 400_000) - (Math.min(payload.length, 400_000) % 4)
  return imageDimensionsOf(new Uint8Array(Buffer.from(payload.slice(0, length), 'base64')))
}
/** One `data:` URL for a reference image buffer, or a locally actionable error. */
export function dataUrlOf(buffer, mediaType) {
  return 'data:' + mediaType + ';base64,' + Buffer.from(buffer).toString('base64')
}

/** Extension per accepted media type; anything else falls back to its family's default. */
const EXTENSION_BY_TYPE = { 'image/jpeg': '.jpg', 'image/webp': '.webp', 'image/gif': '.gif', 'video/webm': '.webm' }

/** File extension for one accepted media type. */
export function extensionOf(mediaType) {
  return EXTENSION_BY_TYPE[mediaType] ?? (mediaType.startsWith('video/') ? '.mp4' : '.png')
}

/** The `width*height` preset sharing the reference image's shape most closely. */
export function sizeForShape(width, height) {
  if (!Number.isInteger(width) || !Number.isInteger(height) || width <= 0 || height <= 0) return undefined
  const ratio = width / height
  let best
  let bestDistance = Infinity
  for (const preset of SIZE_PRESETS) {
    const [presetWidth, presetHeight] = preset.split('*').map(Number)
    const distance = Math.abs(Math.log((presetWidth / presetHeight) / ratio))
    if (distance < bestDistance) {
      bestDistance = distance
      best = preset
    }
  }
  // Beyond roughly 4% shape error the "same shape" claim would be a lie; let the
  // caller keep the configured default instead of silently cropping its input.
  return bestDistance <= Math.log(1.04) ? best : undefined
}

/** One file-stem component: no separators, no reserved names, bounded length. */
export function sanitizeFileStem(value, asciiOnly = false) {
  const illegal = new Set(['/', ':', '*', '?', '"', '<', '>', '|', String.fromCharCode(92)])
  let cleaned = ''
  for (const character of value.normalize('NFC')) {
    const code = character.codePointAt(0)
    // A non-ASCII stem is legal on disk but some downstream tools (OpenCV's
    // Windows build, for one) cannot open it, so `asciiStems` trades the name
    // for portability instead of failing later in the caller's pipeline.
    if (asciiOnly && code > 0x7e) {
      cleaned += '_'
      continue
    }
    if (code < 32 || illegal.has(character) || character.trim() === '') cleaned += '_'
    else cleaned += character
  }
  cleaned = cleaned.replace(/^[._]+/u, '').replace(/[._]+$/u, '').slice(0, 60)
  if (cleaned === '' || cleaned === '.' || cleaned === '..') return undefined
  // Windows device names can never be a file stem; reject them here instead of
  // letting the create fail later with a platform-specific error.
  if (/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])$/iu.test(cleaned)) return undefined
  return cleaned
}

/** Mime type per audio format value used by the TTS/ASR endpoints. */
const AUDIO_MIME_BY_FORMAT = {
  mp3: 'audio/mpeg',
  wav: 'audio/wav',
  pcm: 'audio/L16',
  opus: 'audio/opus',
  ogg: 'audio/ogg',
  m4a: 'audio/mp4',
  aac: 'audio/aac',
  flac: 'audio/flac',
  amr: 'audio/amr',
  wma: 'audio/x-ms-wma',
  webm: 'audio/webm',
}

/** File extension per audio format value. */
const AUDIO_EXTENSION_BY_FORMAT = {
  mp3: '.mp3',
  wav: '.wav',
  pcm: '.pcm',
  opus: '.opus',
  ogg: '.ogg',
  m4a: '.m4a',
  aac: '.aac',
  flac: '.flac',
  amr: '.amr',
  wma: '.wma',
  webm: '.webm',
}

/** Extension per audio filename/URL suffix, so `parameters.format` can be derived. */
const AUDIO_FORMAT_BY_EXTENSION = {
  '.mp3': 'mp3', '.mpga': 'mp3', '.mpeg': 'mp3',
  '.wav': 'wav', '.wave': 'wav',
  '.opus': 'opus',
  '.ogg': 'ogg', '.oga': 'ogg',
  '.m4a': 'm4a', '.mp4': 'm4a',
  '.aac': 'aac',
  '.flac': 'flac',
  '.pcm': 'pcm', '.raw': 'pcm', '.l16': 'pcm',
  '.amr': 'amr',
  '.wma': 'wma',
  '.webm': 'webm',
}

/** Mime type for one audio format value, with a safe binary fallback. */
export function audioMimeOfFormat(format) {
  return AUDIO_MIME_BY_FORMAT[format] ?? 'application/octet-stream'
}

/** File extension for one audio format value. */
export function audioExtensionOfFormat(format) {
  return AUDIO_EXTENSION_BY_FORMAT[format] ?? '.audio'
}

/** Audio format implied by a filename or URL path suffix, or undefined. */
export function audioFormatFromName(value) {
  let name = String(value ?? '')
  if (/^https?:\/\//iu.test(name)) {
    try {
      name = new URL(name).pathname
    } catch {
      // Fall through to the raw string.
    }
  }
  const dot = name.lastIndexOf('.')
  if (dot === -1) return undefined
  return AUDIO_FORMAT_BY_EXTENSION[name.slice(dot).toLowerCase()]
}

/**
 * Identify a supported audio container from its signature bytes. PCM has no
 * header and is never sniffed; the caller passes its format explicitly.
 */
export function sniffAudioType(data) {
  if (data === undefined || data === null || data.byteLength === 0) return undefined
  const at = (offset, bytes) => data.byteLength >= offset + bytes.length && bytes.every((byte, index) => data[offset + index] === byte)
  const ascii = (offset, length) => {
    if (data.byteLength < offset + length) return ''
    return Buffer.from(data.buffer, data.byteOffset + offset, length).toString('latin1')
  }
  // RIFF/WAVE container.
  if (at(0, [0x52, 0x49, 0x46, 0x46]) && at(8, [0x57, 0x41, 0x56, 0x45])) return 'audio/wav'
  if (at(0, [0x66, 0x4c, 0x61, 0x43])) return 'audio/flac'
  if (at(0, [0x4f, 0x67, 0x67, 0x53])) {
    // Ogg carrying Opus is reported as audio/opus; any other Ogg codec stays generic.
    const prefix = ascii(0, Math.min(64, data.byteLength))
    return prefix.includes('OpusHead') ? 'audio/opus' : 'audio/ogg'
  }
  // MP3: ID3 tag or an MPEG audio frame sync (layer bits set so ADTS AAC is excluded).
  if (ascii(0, 3) === 'ID3') return 'audio/mpeg'
  if (data.byteLength >= 2 && data[0] === 0xff && (data[1] & 0xe0) === 0xe0 && (data[1] & 0x06) !== 0x00) return 'audio/mpeg'
  // ADTS AAC frame sync (0xFFF1 / 0xFFF9) or ADIF header.
  if (data.byteLength >= 2 && data[0] === 0xff && (data[1] & 0xf6) === 0xf0) return 'audio/aac'
  if (ascii(0, 4) === 'ADIF') return 'audio/aac'
  // ISO base media (M4A/MP4 audio).
  if (data.byteLength >= 12 && at(4, [0x66, 0x74, 0x79, 0x70])) return 'audio/mp4'
  if (at(0, [0x1a, 0x45, 0xdf, 0xa3])) return 'audio/webm'
  if (ascii(0, 5) === '#!AMR') return 'audio/amr'
  if (at(0, [0x30, 0x26, 0xb2, 0x75, 0x8e, 0x66, 0xcf, 0x11])) return 'audio/x-ms-wma'
  return undefined
}

/**
 * Whether a downloaded body starts like an HTML/XML/JSON error page rather than
 * media, so a 200 error page from a CDN is refused instead of being saved as audio.
 */
export function looksLikeErrorPage(data) {
  if (data === undefined || data === null || data.byteLength === 0) return false
  let offset = 0
  if (data.byteLength >= 3 && data[0] === 0xef && data[1] === 0xbb && data[2] === 0xbf) offset = 3
  const text = Buffer.from(data.buffer, data.byteOffset, data.byteLength).subarray(offset, offset + 512).toString('utf8').trimStart()
  if (text === '') return false
  const lower = text.toLowerCase()
  if (lower.startsWith('<!doctype html') || lower.startsWith('<html') || lower.startsWith('<?xml') || lower.startsWith('<error')) return true
  if (text.startsWith('{') && /^\{\s*"[^"]+"\s*:/u.test(text)) return true
  return false
}
