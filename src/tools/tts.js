/**
 * Registers `qwen_tts_synthesize`: synthesize speech on the Token Plan TTS
 * endpoint, stream the returned audio to a bounded file under the session
 * workspace, append a unified manifest record and return the path, bytes,
 * format and usage. Channel `auto` uses Harness only when the Host adapter says
 * it is available, otherwise it falls back to Credits and says so.
 *
 * @module dsh-qwen-token-plan-allin/tools/tts
 */

import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import {
  AUDIO_LEAF,
  HARNESS_KEYS,
  MANIFEST_FILE,
  TTS_DOWNLOAD_BUDGET_MS,
  TTS_FORMATS,
  ttsToolTimeoutMs,
} from '../config.js'
import { QwenImageError, abortError } from '../errors.js'
import { downloadAudio, requestTts, ttsAudioOf } from '../audio.js'
import { parseTtsArgs } from '../audio-args.js'
import { billingOf, delegateHarness, parseChannel, resolveChannel } from '../channel.js'
import { resolveCreditsKey } from '../keys.js'
import { audioExtensionOfFormat } from '../media.js'
import { combineSignals, isAbortError, isNonBlankString, stamp } from '../util.js'
import { appendManifest, outputDirectory, writeUniqueFile } from '../workspace.js'

/** Register this tool against the host registry; returns the registration disposer. */
export function registerTtsTool(ctx, config, deps = {}) {
  return ctx.tools.register({
    name: 'qwen_tts_synthesize',
    description: 'Synthesize speech from text with the Qwen Token Plan TTS model (qwen-audio-3.0-tts-plus by default) '
      + 'and save the audio into the session workspace under qwen-audio/ (mp3 by default, or wav/pcm/opus; 22050 Hz by default). '
      + 'Returns the saved path, bytes, format and the service usage. Text is billed by characters. '
      + 'The optional channel argument is auto (default), credits or harness; auto prefers the Harness entitlement MCP (TextGenerateSpeech, WAV output) when its equity balance is available and falls back to Credits otherwise (with billing.reason explaining why). '
      + 'A paid synthesis request is never retried automatically.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        text: {
          type: 'string',
          description: 'The text to speak. Required; billed by characters (usage.characters in the result).',
        },
        voice: {
          type: 'string',
          description: 'Voice id for the selected model. Omit it to use the configured default voice (longanlingxin, verified available); when given it is passed through unchanged. Voices must match the model version (see the official Qwen-Audio-TTS voice list).',
        },
        format: {
          type: 'string',
          enum: TTS_FORMATS,
          description: 'Audio container to request: mp3 (default), pcm, wav or opus.',
        },
        sample_rate: {
          type: 'integer',
          description: 'Output sample rate in Hz, 8000 through 96000. Defaults to 22050.',
        },
        model: {
          type: 'string',
          enum: config.ttsModels,
          description: 'TTS model id. Defaults to "' + config.defaultTtsModel + '".',
        },
        output_dir: {
          type: 'string',
          description: 'Directory for the saved audio; relative paths resolve against the session directory and must stay inside the workspace. Defaults to qwen-audio under it.',
        },
        name_prefix: {
          type: 'string',
          description: 'Base file name for the saved audio (without extension). Defaults to tts_<timestamp>.',
        },
        channel: {
          type: 'string',
          enum: ['auto', 'credits', 'harness'],
          description: 'Billing channel: auto (default; Harness equity MCP first when connected and equity remains, otherwise Credits), credits (force Token Plan Credits), or harness (force Harness; errors if unavailable; never silently falls back).',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['model', 'channel', 'path', 'bytes', 'format', 'usage'],
        properties: {
          model: { type: 'string', description: 'TTS model that produced the audio.' },
          channel: { type: 'string', enum: ['credits', 'harness'], description: 'Billing channel that served this call.' },
          billing: {
            type: 'object',
            additionalProperties: false,
            required: ['channel', 'requested', 'harnessAvailable', 'fallback'],
            properties: {
              channel: { type: 'string', enum: ['credits', 'harness'] },
              requested: { type: 'string', enum: ['auto', 'credits', 'harness'] },
              harnessAvailable: { type: 'boolean' },
              fallback: { type: 'boolean' },
              reason: { type: 'string' },
            },
          },
          path: { type: 'string', description: 'Saved audio path inside the session workspace.' },
          bytes: { type: 'integer', description: 'Saved audio byte size.' },
          format: { type: 'string', description: 'Audio format requested and recorded: mp3, pcm, wav or opus.' },
          mediaType: { type: 'string', description: 'Media type detected from the response or its signature.' },
          sampleRate: { type: 'integer', description: 'Output sample rate in Hz that was requested.' },
          voice: { type: 'string', description: 'Voice id that was sent, when one was chosen.' },
          expiresAt: { type: 'string', description: 'Expiry of the upstream result URL, when reported.' },
          usage: { type: 'object', description: 'Usage object reported by the service, such as characters billed.' },
          manifestPath: { type: 'string', description: 'Path of the unified .manifest.jsonl ledger the record was appended to.' },
          requestId: { type: 'string', description: 'Provider request id, when reported.' },
          warnings: { type: 'array', items: { type: 'string' }, description: 'Non-fatal notes, such as a manifest that could not be written.' },
        },
      },
      render: (_args, value) => {
        const blocks = [{
          type: 'text',
          text: '<generatedAudio model="' + value.model + '" format="' + value.format + '" bytes="' + value.bytes + '">' + String.fromCharCode(10)
            + '1. ' + value.path + (value.voice === undefined ? '' : ' (voice ' + value.voice + ')') + String.fromCharCode(10)
            + '</generatedAudio>',
        }]
        if (Array.isArray(value.warnings) && value.warnings.length > 0) {
          blocks.push({
            type: 'text',
            text: '<warnings>' + String.fromCharCode(10) + value.warnings.map((warning) => '- ' + warning).join(String.fromCharCode(10)) + String.fromCharCode(10) + '</warnings>',
          })
        }
        return blocks
      },
      presentationMeta: (_args, value) => ({ paths: [value.path] }),
    },
    isConcurrencySafe: () => true,
    // The declared deadline covers the speech request budget, the separate audio
    // download window and process slack, so a slow synthesis is reported by the
    // plugin before the host would cut the call short.
    timeoutMs: ttsToolTimeoutMs(config),
    async execute(args, exec) {
      const requested = parseChannel(args?.channel)
      const selection = await resolveChannel({ requested, deps, key: HARNESS_KEYS.tts, args })
      if (selection.channel === 'harness') return delegateHarness(deps, HARNESS_KEYS.tts, args, exec, selection)

      const options = parseTtsArgs(args, config)
      const apiKey = await resolveCreditsKey(ctx, config, deps)
      const directory = await outputDirectory(ctx, config.outputDir, args.output_dir, exec, AUDIO_LEAF)
      const warningList = []
      const externalSignal = exec?.signal
      const budget = config.ttsTimeoutMs
      const requestSignal = combineSignals(externalSignal, AbortSignal.timeout(budget))
      let body
      try {
        body = await requestTts({
          baseUrl: config.ttsBaseUrl,
          apiKey,
          model: options.model,
          text: options.text,
          voice: options.voice,
          format: options.format,
          sampleRate: options.sampleRate,
          signal: requestSignal,
          fetchImpl: deps?.fetch,
        })
      } catch (error) {
        if (isAbortError(error)) {
          if (externalSignal?.aborted) throw error
          if (requestSignal.aborted) {
            throw new QwenImageError(
              'the ' + Math.round(budget / 1000) + 's speech budget ran out before the service answered; '
                + 'the request may already have been billed, so check the Token Plan console before retrying, or raise ttsTimeoutMs',
              'QWEN_TTS_TIMEOUT',
            )
          }
        }
        throw error
      }
      const audioInfo = ttsAudioOf(body)
      if (audioInfo.url === undefined) {
        throw new QwenImageError('the service returned no audio URL; retry with a different model or voice', 'QWEN_TTS_NO_AUDIO')
      }
      // The audio URL expires and the synthesis is already billed, so the
      // download gets its own window independent of the request budget.
      const downloadSignal = combineSignals(externalSignal, AbortSignal.timeout(TTS_DOWNLOAD_BUDGET_MS))
      let downloaded
      try {
        downloaded = await downloadAudio(audioInfo.url, {
          signal: downloadSignal,
          maxBytes: config.maxAudioBytes,
          format: options.format,
          fetchImpl: deps?.fetch,
          what: 'the generated audio',
          codePrefix: 'QWEN_TTS',
        })
      } catch (error) {
        if (isAbortError(error)) {
          if (externalSignal?.aborted) throw abortError()
          if (downloadSignal.aborted) {
            throw new QwenImageError(
              'the generated audio could not be downloaded within ' + Math.round(TTS_DOWNLOAD_BUDGET_MS / 1000) + 's; '
                + 'the synthesis was already billed, so check the Token Plan console before retrying',
              'QWEN_TTS_DOWNLOAD_FAILED',
            )
          }
        }
        throw error
      }
      await mkdir(directory, { recursive: true })
      const stem = options.namePrefix === undefined ? 'tts_' + stamp() : options.namePrefix
      const file = await writeUniqueFile(directory, stem, audioExtensionOfFormat(options.format), downloaded.data)
      const usage = body?.usage !== null && typeof body?.usage === 'object' && !Array.isArray(body.usage) ? body.usage : {}
      const requestId = body?.request_id ?? body?.requestId
      const record = {
        createdAt: new Date().toISOString(),
        kind: 'audio',
        file,
        model: options.model,
        format: options.format,
        sampleRate: options.sampleRate,
        voice: options.voice,
        bytes: downloaded.data.byteLength,
        mediaType: downloaded.mediaType,
        characters: Number.isInteger(usage.characters) ? usage.characters : undefined,
        durationSeconds: Number.isInteger(usage.duration) ? usage.duration : undefined,
        requestId: isNonBlankString(requestId) ? String(requestId).trim() : undefined,
        channel: 'credits',
      }
      if (config.recordPrompts) record.text = options.text
      let manifestPath = join(directory, MANIFEST_FILE)
      try {
        manifestPath = await appendManifest(directory, [record])
      } catch (error) {
        warningList.push('the generation manifest could not be written: ' + (error?.message ?? String(error)))
      }
      return {
        model: options.model,
        channel: 'credits',
        billing: billingOf(selection),
        path: file,
        bytes: downloaded.data.byteLength,
        format: options.format,
        mediaType: downloaded.mediaType,
        sampleRate: options.sampleRate,
        ...(options.voice === undefined ? {} : { voice: options.voice }),
        ...(audioInfo.expiresAt === undefined ? {} : { expiresAt: audioInfo.expiresAt }),
        usage,
        manifestPath,
        ...(isNonBlankString(requestId) ? { requestId: String(requestId).trim() } : {}),
        ...(warningList.length === 0 ? {} : { warnings: warningList }),
      }
    },
    presentCall(args) {
      const input = args !== null && typeof args === 'object' ? args : {}
      return {
        card: 'generic',
        title: 'Synthesize speech (' + (typeof input.model === 'string' ? input.model : config.defaultTtsModel) + ')',
        kind: 'other',
        rawInput: {
          text: typeof input.text === 'string' ? input.text : undefined,
          voice: typeof input.voice === 'string' ? input.voice : undefined,
          format: typeof input.format === 'string' ? input.format : 'mp3',
        },
      }
    },
  })
}
