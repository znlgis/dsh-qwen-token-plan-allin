/**
 * Registers `qwen_asr_transcribe`: transcribe a workspace audio file (sent as a
 * base64 data URL) or a public https audio URL on the Token Plan non-realtime
 * ASR endpoint, returning text, sentence detail and usage. `channel: auto` uses
 * Harness only for public URLs when the Host enables it; a local file stays on
 * Credits because the Harness ASR benefit only accepts public URLs.
 *
 * @module dsh-qwen-token-plan-allin/tools/asr
 */

import {
  AUDIO_FORMATS,
  HARNESS_KEYS,
  MAX_ASR_LANGUAGE_HINTS,
  asrToolTimeoutMs,
} from '../config.js'
import { QwenImageError } from '../errors.js'
import { asrResultOf, requestAsr } from '../audio.js'
import { parseAsrArgs, resolveAsrInput } from '../audio-args.js'
import { billingOf, delegateHarness, parseChannel, resolveChannel } from '../channel.js'
import { resolveCreditsKey } from '../keys.js'
import { combineSignals, isAbortError, isNonBlankString } from '../util.js'
import { sessionDirectory } from '../workspace.js'

/** Register this tool against the host registry; returns the registration disposer. */
export function registerAsrTool(ctx, config, deps = {}) {
  return ctx.tools.register({
    name: 'qwen_asr_transcribe',
    description: 'Transcribe audio with the Qwen Token Plan non-realtime ASR model (qwen-audio-3.0-asr-flash by default). '
      + 'Pass audio_path for a local file inside the session workspace (MP3/WAV/Opus/etc., read as a base64 data URL; '
      + 'at most 20 MiB) or audio_url for a public https URL. parameters.format is required by the service and is derived from '
      + 'the file/URL extension unless format is given. Single requests are limited to 5 minutes of audio; clips cannot be '
      + 'measured locally, so an over-long clip is rejected by the service and reported as QWEN_ASR_AUDIO_TOO_LONG (split it). '
      + 'Returns text, sentence-level detail and usage (duration). The optional channel argument is auto (default), credits or '
      + 'harness; auto prefers the Harness entitlement MCP (SpeechGenerateText, public URLs only) when its equity balance is available, and falls back to Credits otherwise. '
      + 'A paid transcription request is never retried automatically.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        audio_path: {
          type: 'string',
          description: 'Local audio file inside the session workspace (relative to the session directory, or an absolute path inside it). Read and encoded as a data URL; at most 20 MiB. Cannot be combined with audio_url.',
        },
        audio_url: {
          type: 'string',
          description: 'Public https URL of the audio to transcribe (the service fetches it). Must be https, without embedded credentials or local/private hosts. Cannot be combined with audio_path. Under channel=auto, URLs prefer the Harness entitlement MCP when its equity balance is available.',
        },
        format: {
          type: 'string',
          enum: AUDIO_FORMATS,
          description: 'Audio format sent as parameters.format (required upstream). Defaults to the audio_path/audio_url extension; pass it explicitly when the name has no known audio suffix.',
        },
        sample_rate: {
          type: 'integer',
          description: 'Optional audio sample rate in Hz (8000 through 96000), passed through as parameters.sample_rate.',
        },
        language_hints: {
          type: 'array',
          items: { type: 'string' },
          description: 'Up to ' + MAX_ASR_LANGUAGE_HINTS + ' language hints (for example ["zh", "en"]), passed through as parameters.language_hints.',
        },
        model: {
          type: 'string',
          enum: config.asrModels,
          description: 'ASR model id. Defaults to "' + config.defaultAsrModel + '".',
        },
        channel: {
          type: 'string',
          enum: ['auto', 'credits', 'harness'],
          description: 'Billing channel: auto (default; Harness equity MCP first for public URLs when connected and equity remains, otherwise Credits), credits (force Token Plan Credits), or harness (force Harness; errors if unavailable; never silently falls back).',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['model', 'channel', 'text', 'usage'],
        properties: {
          model: { type: 'string', description: 'ASR model that produced the transcription.' },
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
          text: { type: 'string', description: 'Transcribed text.' },
          sentence: {
            oneOf: [
              { type: 'array', items: { type: 'object' } },
              { type: 'object' },
            ],
            description: 'Sentence-level detail reported by the service (output.sentence / output.sentences), when present.',
          },
          format: { type: 'string', description: 'Audio format sent as parameters.format.' },
          source: { type: 'string', enum: ['path', 'url'], description: 'Whether the audio came from a local workspace path or a public URL.' },
          inputBytes: { type: 'integer', description: 'Raw byte size of a local audio file, when audio_path was used.' },
          usage: { type: 'object', description: 'Usage object reported by the service, such as duration in seconds.' },
          requestId: { type: 'string', description: 'Provider request id, when reported.' },
          warnings: { type: 'array', items: { type: 'string' }, description: 'Non-fatal notes.' },
        },
      },
      render: (_args, value) => {
        const blocks = [{
          type: 'text',
          text: '<transcription model="' + value.model + '" format="' + value.format + '" source="' + value.source + '">' + String.fromCharCode(10)
            + value.text + String.fromCharCode(10)
            + '</transcription>',
        }]
        if (Array.isArray(value.warnings) && value.warnings.length > 0) {
          blocks.push({
            type: 'text',
            text: '<warnings>' + String.fromCharCode(10) + value.warnings.map((warning) => '- ' + warning).join(String.fromCharCode(10)) + String.fromCharCode(10) + '</warnings>',
          })
        }
        return blocks
      },
      presentationMeta: (_args, value) => ({ text: value.text }),
    },
    isConcurrencySafe: () => true,
    // The declared deadline covers the transcription budget plus process and
    // filesystem slack; reading a local clip into a data URL happens inside it.
    timeoutMs: asrToolTimeoutMs(config),
    async execute(args, exec) {
      const requested = parseChannel(args?.channel)
      // Local files cannot use the Harness ASR benefit (it accepts public URLs
      // only), so auto stays on Credits for them; an explicit harness choice is
      // still handed to the Host to accept or reject.
      const usesLocalPath = args?.audio_path !== undefined
      const selection = await resolveChannel({ requested, deps, key: HARNESS_KEYS.asr, args, allowHarness: !usesLocalPath })
      if (selection.channel === 'harness') return delegateHarness(deps, HARNESS_KEYS.asr, args, exec, selection)

      const options = parseAsrArgs(args, config)
      const apiKey = await resolveCreditsKey(ctx, config, deps)
      const session = await sessionDirectory(ctx, exec)
      const input = await resolveAsrInput(options, session, config)
      const externalSignal = exec?.signal
      const budget = config.asrTimeoutMs
      const requestSignal = combineSignals(externalSignal, AbortSignal.timeout(budget))
      let body
      try {
        body = await requestAsr({
          baseUrl: config.asrBaseUrl,
          apiKey,
          model: options.model,
          data: input.data,
          format: input.format,
          sampleRate: options.sampleRate,
          languageHints: options.languageHints,
          signal: requestSignal,
          fetchImpl: deps?.fetch,
        })
      } catch (error) {
        if (isAbortError(error)) {
          if (externalSignal?.aborted) throw error
          if (requestSignal.aborted) {
            throw new QwenImageError(
              'the ' + Math.round(budget / 1000) + 's transcription budget ran out before the service answered; '
                + 'the request may already have been billed, so check the Token Plan console before retrying, or raise asrTimeoutMs',
              'QWEN_ASR_TIMEOUT',
            )
          }
        }
        throw error
      }
      const parsed = asrResultOf(body)
      return {
        model: options.model,
        channel: 'credits',
        billing: billingOf(selection),
        text: parsed.text,
        ...(parsed.sentence === undefined ? {} : { sentence: parsed.sentence }),
        format: input.format,
        source: input.source,
        ...(input.bytes === undefined ? {} : { inputBytes: input.bytes }),
        usage: parsed.usage,
        ...(parsed.requestId === undefined ? {} : { requestId: parsed.requestId }),
      }
    },
    presentCall(args) {
      const input = args !== null && typeof args === 'object' ? args : {}
      return {
        card: 'generic',
        title: 'Transcribe audio (' + (typeof input.model === 'string' ? input.model : config.defaultAsrModel) + ')',
        kind: 'other',
        rawInput: {
          audio_path: typeof input.audio_path === 'string' ? input.audio_path : undefined,
          audio_url: typeof input.audio_url === 'string' ? input.audio_url : undefined,
          format: typeof input.format === 'string' ? input.format : undefined,
        },
      }
    },
  })
}
