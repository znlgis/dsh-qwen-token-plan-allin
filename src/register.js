/**
 * Barrel for the media tool layer of @dsh-gis/dsh-qwen-token-plan-allin.
 *
 * The Host composition root (root index.js) calls
 *
 *   const dispose = registerMediaToolset(ctx, rawConfig, deps)
 *   ctx.effect(() => dispose)
 *
 * and gets six tools: qwen_image_generate, qwen_video_generate,
 * qwen_tts_synthesize, qwen_asr_transcribe, qwen_media_list and the deprecated
 * alias qwen_image_list.
 *
 * `deps` is optional and deliberately narrow so the Host can proxy credentials
 * and transport without this layer importing any DSH-client package:
 *
 *   - fetch?: (url, init) => Promise<Response>
 *       Transport used for every request; defaults to the global fetch resolved at
 *       call time (so tests and stubs that swap globalThis.fetch keep working).
 *   - resolveKey?: (apiKeyEnv, ctx) => Promise<string> | string
 *       Resolve the Token Plan key; the default reads ctx.get('credentials') then
 *       process.env[apiKeyEnv]. The result is still checked for the sk-sp- prefix.
 *   - harnessAvailable?: (key: 'image'|'video'|'tts'|'asr', args?) => boolean | Promise<boolean>
 *       'canHarness' is accepted as an alias. Only `true` (or `{ available: true }`)
 *       enables Harness; any other answer, a missing probe, a missing callHarness or
 *       a thrown probe makes `channel: auto` fall back to Credits. A probe may
 *       inspect the call's arguments to decide whether this specific request can
 *       be served by Harness (for example, an unsupported parameter stays on
 *       Credits); `{ available: false, reason }` explains the fallback.
 *   - callHarness?: (key, args, exec?) => Promise<object>
 *       Execute one media call through the Host's Harness adapter. Its result
 *       should match the tool's output shape; the tool stamps `channel: 'harness'`
 *       and `billing`. A thrown error is surfaced and never re-billed on Credits.
 *
 * `rawConfig` may be either the raw plugin config or the Host's resolved config;
 * `resolveConfig` here accepts both spellings and the lib/config.js keys
 * (imageModels/videoModels/ttsModels/asrModels, defaultImageModel/defaultVideoModel,
 * defaultTtsModel/defaultAsrModel, outputDir, recordPrompts, maxAudioBytes, ...).
 *
 * @module dsh-qwen-token-plan-allin/register
 */

import { resolveConfig } from './config.js'
import { registerAsrTool } from './tools/asr.js'
import { registerImageTool } from './tools/image.js'
import { registerListTool } from './tools/list.js'
import { registerTtsTool } from './tools/tts.js'
import { registerVideoTool } from './tools/video.js'

/** Names registered by {@link registerMediaToolset}, in registration order. */
export const MEDIA_TOOL_NAMES = Object.freeze([
  'qwen_image_generate',
  'qwen_video_generate',
  'qwen_tts_synthesize',
  'qwen_asr_transcribe',
  'qwen_media_list',
  'qwen_image_list',
])

/** Collect any disposer shape a host registry may hand back. */
function collectDisposer(list, value) {
  if (typeof value === 'function') {
    list.push(value)
  } else if (Array.isArray(value)) {
    for (const entry of value) collectDisposer(list, entry)
  } else if (value !== null && typeof value === 'object' && typeof value.dispose === 'function') {
    list.push(() => value.dispose())
  }
}

/** Run every collected disposer once, newest first; one failure must not leak the rest. */
function runDisposers(disposers) {
  for (const dispose of disposers.splice(0).reverse()) {
    try {
      dispose()
    } catch {
      // Teardown is best effort: the caller is already disposing the plugin.
    }
  }
}

/**
 * Register all media tools against `ctx` and return one disposer that removes
 * them (pass it to `ctx.effect` or call it on unload). Registration is
 * all-or-nothing: if the registry throws midway, tools already registered are
 * disposed before the error propagates.
 *
 * @param ctx - Host context with `tools.register` and `get(name)`.
 * @param rawConfig - raw or resolved plugin configuration.
 * @param deps - optional Host adapters ({ fetch, resolveKey, harnessAvailable, callHarness }).
 * @returns {() => void} disposer for every registration made here.
 */
export function registerMediaToolset(ctx, rawConfig, deps = {}) {
  if (ctx === null || typeof ctx !== 'object' || ctx.tools === null || typeof ctx.tools !== 'object' || typeof ctx.tools.register !== 'function') {
    throw new TypeError('registerMediaToolset needs a Host context with ctx.tools.register(definition)')
  }
  const config = resolveConfig(rawConfig)
  const disposers = []
  try {
    collectDisposer(disposers, registerImageTool(ctx, config, deps))
    collectDisposer(disposers, registerVideoTool(ctx, config, deps))
    collectDisposer(disposers, registerTtsTool(ctx, config, deps))
    collectDisposer(disposers, registerAsrTool(ctx, config, deps))
    collectDisposer(disposers, registerListTool(ctx, config, deps))
  } catch (error) {
    runDisposers(disposers)
    throw error
  }
  return () => runDisposers(disposers)
}

export { resolveConfig }
export { registerAsrTool, registerImageTool, registerListTool, registerTtsTool, registerVideoTool }
