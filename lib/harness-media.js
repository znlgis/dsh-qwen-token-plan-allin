/**
 * Harness 权益 MCP 媒体适配器（2026-12-29）。
 *
 * 统一媒体工具（qwen_image_generate / qwen_tts_synthesize / qwen_asr_transcribe）
 * 通过 src/channel.js 的 `harnessAvailable(key, args)` + `callHarness(key, args, exec)`
 * 与宿主解耦。本模块把这两个回调落到 lib/mcp-equity.js 的权益 MCP 通道：
 *  - 当 Token Plan 权益还有余额（MCP 服务已挂载且连通、budget.gate 按本次单位数放行、
 *    扣除在途预留仍够）时，`channel=auto` 优先经 MCP 调用对应权益服务，扣 Harness 权益、
 *    不花 Credits；
 *  - 权益耗尽 / 未挂载 / 未连通 / 请求参数 MCP 无法承载时，报告不可用，由工具层
 *    `channel=auto` 回落 Credits（显式 `channel=credits` 不受影响）；
 *  - 已进入 Harness 通道的调用失败时只上抛错误、不自动重试 Credits（避免同一张图双扣费；
 *    需要强制 Credits 时由调用方显式传 channel="credits"）。
 *
 * 视频生成没有独立权益实例（按 Credits 计），因此不在 MCP 映射内，`auto` 仍走 Credits。
 *
 * @module dsh-qwen-token-plan-allin/harness-media
 */

import { mkdir } from "node:fs/promises"
import {
  AUDIO_LEAF,
  DOWNLOAD_CEILING_MS,
  DOWNLOAD_FLOOR_MS,
  DOWNLOAD_RESERVE_MS,
  TTS_DOWNLOAD_BUDGET_MS,
} from "../src/config.js"
import { QwenImageError, abortError } from "../src/errors.js"
import { parseArgs as parseImageArgs } from "../src/image-args.js"
import { parseAsrArgs, parseTtsArgs } from "../src/audio-args.js"
import { downloadImage } from "../src/http.js"
import { downloadAudio, normalizeResultUrl } from "../src/audio.js"
import { extensionOf, imageDimensionsOf } from "../src/media.js"
import { IMAGE_RETRY, withRetry } from "../src/retry.js"
import { asrSecondsFromResult } from "./mcp-equity.js"
import {
  baseNameOf, combineSignals, isAbortError, isNonBlankString, shortSource, stamp,
} from "../src/util.js"
import {
  appendManifest, outputDirectory, routeAcceptsImages, writeUniqueFile,
} from "../src/workspace.js"

/** Harness 能力键 → Token Plan 权益键（视频无权益实例，故不列入）。 */
const EQUITY_KEY_OF_HARNESS = Object.freeze({
  image: "image_generation",
  tts: "tts",
  asr: "asr",
})

/** TextGenerateSpeech MCP（bailian_tts）音色枚举：与真实 schema 描述中的可选值一致。 */
export const MCP_TTS_VOICES = Object.freeze([
  "电商直播男", "电商直播女", "温柔女声", "沉稳男声", "英文男声", "英文女生",
  "老年女声", "老年男声", "童声男", "童声女",
])

// ---------------------------------------------------------------------------
// MCP 工具选择与入参构造（按真实工具名/字段名，不猜固定 schema）
// ---------------------------------------------------------------------------

function schemaKeys(schema) {
  const props = schema?.properties
  return props && typeof props === "object" ? Object.keys(props) : []
}

function pickKey(keys, candidates) {
  const lower = new Map(keys.map((key) => [key.toLowerCase(), key]))
  for (const candidate of candidates) {
    const hit = lower.get(candidate.toLowerCase())
    if (hit) return hit
  }
  return undefined
}

/** 选 TextGenerateImage 里的文生图工具；排除 edit/fusion 等编辑类。 */
export function pickImageMcpTool(candidates) {
  let best
  let bestScore = 0
  for (const candidate of candidates ?? []) {
    const name = String(candidate?.name ?? "").toLowerCase()
    let score = 0
    if (name === "bailian_image_gen") score += 20
    if (/text[_-]?to[_-]?image|text2image|txt2img/.test(name)) score += 10
    if (/(?:^|[_-])image[_-]?gen(?:eration)?$/.test(name) || /(?:^|[_-])gen(?:$|[_-])/.test(name)) score += 6
    if (/generate|synthesis|create|draw|paint/.test(name)) score += 3
    if (/image/.test(name)) score += 1
    if (/edit|fusion|fuse|inpaint|outpaint|upscale|variation|repaint|image[_-]?to[_-]?image|img2img/.test(name)) score -= 20
    if (score > bestScore) { bestScore = score; best = candidate }
  }
  return bestScore > 0 ? best : undefined
}

/** 选 TextGenerateSpeech 里的 TTS 工具；排除识别类。 */
export function pickTtsMcpTool(candidates) {
  let best
  let bestScore = 0
  for (const candidate of candidates ?? []) {
    const name = String(candidate?.name ?? "").toLowerCase()
    let score = 0
    if (name === "bailian_tts") score += 20
    if (/tts|text[_-]?to[_-]?speech|speech[_-]?synthesis|synthesi[sz]e/.test(name)) score += 10
    if (/speech|voice|audio|sound/.test(name)) score += 2
    if (/asr|transcri|recogni|speech[_-]?to[_-]?text|stt/.test(name)) score -= 20
    if (score > bestScore) { bestScore = score; best = candidate }
  }
  return bestScore > 0 ? best : undefined
}

/** 选 SpeechGenerateText 里的转写工具（单文件/多声道都适用；优先单文件）。 */
export function pickAsrMcpTool(candidates) {
  let best
  let bestScore = 0
  for (const candidate of candidates ?? []) {
    const name = String(candidate?.name ?? "").toLowerCase()
    let score = 0
    if (name === "bailian_speech_to_text") score += 20
    if (/speech[_-]?to[_-]?text|transcri|(?:^|[_-])asr(?:$|[_-])|recogni/.test(name)) score += 10
    if (/speech|voice|audio/.test(name)) score += 2
    if (/multi[_-]?channel/.test(name)) score -= 2
    if (/tts|synthesi[sz]e|text[_-]?to[_-]?speech/.test(name)) score -= 20
    if (score > bestScore) { bestScore = score; best = candidate }
  }
  return bestScore > 0 ? best : undefined
}

/** 把 pick 结果包成 mcp.callTool 期望的 { rawName, definition }。 */
function pickerFor(pick) {
  return (candidates, defs) => {
    const chosen = pick(candidates)
    if (!chosen) return undefined
    const index = candidates.indexOf(chosen)
    return { rawName: chosen.name, definition: defs[index] }
  }
}

function buildImageMcpArgs(schema, spec) {
  const keys = schemaKeys(schema)
  const hasSchema = keys.length > 0
  const args = {}
  const promptKey = pickKey(keys, ["prompt", "text", "input", "description", "content"]) ?? "prompt"
  args[promptKey] = spec.prompt
  if (spec.size !== undefined) {
    const key = pickKey(keys, ["size", "resolution", "image_size"]) ?? (hasSchema ? undefined : "size")
    if (key) args[key] = spec.size
  }
  if (spec.negativePrompt !== undefined) {
    const key = pickKey(keys, ["negative_prompt", "negativePrompt"]) ?? (hasSchema ? undefined : "negative_prompt")
    if (key) args[key] = spec.negativePrompt
  }
  if (spec.promptExtend !== undefined) {
    const key = pickKey(keys, ["prompt_extend", "promptExtend"]) ?? (hasSchema ? undefined : "prompt_extend")
    if (key) args[key] = spec.promptExtend
  }
  if (spec.n > 1) {
    const key = pickKey(keys, ["n", "count", "num_images", "image_count", "batch_size"]) ?? (hasSchema ? undefined : "n")
    if (key) args[key] = spec.n
  }
  return args
}

function buildTtsMcpArgs(schema, spec) {
  const keys = schemaKeys(schema)
  const hasSchema = keys.length > 0
  const args = {}
  const textKey = pickKey(keys, ["text", "input", "content", "prompt", "sentence"]) ?? "text"
  args[textKey] = spec.text
  if (spec.voice !== undefined) {
    const voiceKey = pickKey(keys, ["voice", "voice_name", "speaker", "timbre"]) ?? (hasSchema ? undefined : "voice")
    if (voiceKey) args[voiceKey] = spec.voice
  }
  return args
}

function buildAsrMcpArgs(schema, spec) {
  const keys = schemaKeys(schema)
  const hasSchema = keys.length > 0
  const key = pickKey(keys, ["file_urls", "fileUrls", "audio_urls", "urls", "audio_url"]) ?? (hasSchema ? undefined : "file_urls")
  if (!key) throw new QwenImageError("SpeechGenerateText MCP 工具没有可识别的音频 URL 字段", "QWEN_HARNESS_FAILED")
  return { [key]: [spec.url] }
}

// ---------------------------------------------------------------------------
// MCP 结果解析（宿主适配器可能把 JSON 放在 content[].text 或 structuredContent）
// ---------------------------------------------------------------------------

function mcpObjects(value) {
  const out = []
  if (value?.structuredContent && typeof value.structuredContent === "object" && !Array.isArray(value.structuredContent)) {
    out.push(value.structuredContent)
  }
  if (Array.isArray(value?.content)) {
    for (const block of value.content) {
      if (block && block.type === "text" && typeof block.text === "string") {
        const trimmed = block.text.trim()
        if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
          try {
            const parsed = JSON.parse(trimmed)
            if (parsed && typeof parsed === "object") out.push(parsed)
          } catch { /* 非 JSON 文本块，忽略 */ }
        }
      }
    }
  }
  return out
}

function findRequestId(objects) {
  for (const obj of objects ?? []) {
    for (const candidate of [obj?.request_id, obj?.requestId, obj?.output?.request_id, obj?.result?.request_id]) {
      if (typeof candidate === "string" && candidate.trim() !== "") return candidate.trim()
    }
  }
  return undefined
}

/** 从 MCP 结果里收集 http(s) URL（解 JSON 字符串、扫 structuredContent 与 content）。 */
function collectMcpUrls(value) {
  const urls = []
  const seen = new Set()
  const push = (raw) => {
    const text = String(raw ?? "").trim()
    if (!/^https?:\/\//i.test(text) || seen.has(text)) return
    seen.add(text)
    urls.push(text)
  }
  const walk = (node, depth = 0) => {
    if (depth > 8 || node == null) return
    if (typeof node === "string") {
      const trimmed = node.trim()
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try { walk(JSON.parse(trimmed), depth + 1); return } catch { /* 落到正则 */ }
      }
      for (const hit of node.match(/https?:\/\/[^\s"'<>)\\]+/gi) ?? []) push(hit)
      return
    }
    if (Array.isArray(node)) { for (const item of node) walk(item, depth + 1); return }
    if (typeof node !== "object") return
    for (const item of Object.values(node)) walk(item, depth + 1)
  }
  walk(value?.structuredContent)
  walk(value?.content)
  return urls
}

/** 取图像 URL：优先 extractMcpImages 同口径的 URL，其次内联 base64 转 data URL。 */
function imageSourcesOf(value) {
  const urls = []
  const inline = []
  const seen = new Set()
  const pushUrl = (raw) => {
    const text = String(raw ?? "").trim()
    if (!/^https?:\/\//i.test(text) || seen.has(text)) return
    seen.add(text)
    urls.push(text)
  }
  const pushInline = (data, mime) => {
    const raw = String(data ?? "").replace(/\s+/g, "")
    if (!raw) return
    const key = `${mime}:${raw}`
    if (seen.has(key)) return
    seen.add(key)
    inline.push(`data:${mime || "image/png"};base64,${raw}`)
  }
  const walk = (node, depth = 0, allowBare = false) => {
    if (depth > 8 || node == null) return
    if (typeof node === "string") {
      const trimmed = node.trim()
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try { walk(JSON.parse(trimmed), depth + 1, false); return } catch { /* 落到正则 */ }
      }
      for (const hit of node.match(/https?:\/\/[^\s"'<>)\\]+/gi) ?? []) {
        if (allowBare || /\.(?:png|jpe?g|webp|gif|bmp|avif)(?:\?|$)/i.test(hit)) pushUrl(hit)
      }
      return
    }
    if (Array.isArray(node)) { for (const item of node) walk(item, depth + 1, allowBare); return }
    if (typeof node !== "object") return
    if (node.type === "image" && typeof node.data === "string") pushInline(node.data, String(node.mimeType ?? "image/png"))
    if (node.type === "text" && typeof node.text === "string") {
      const trimmed = node.text.trim()
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try { walk(JSON.parse(trimmed), depth + 1, false); return } catch { /* 落到正则 */ }
      }
      for (const hit of node.text.match(/https?:\/\/[^\s"'<>)\\]+/gi) ?? []) pushUrl(hit)
      return
    }
    for (const [key, item] of Object.entries(node)) {
      if (node.type === "image" && key === "data") continue
      const isImageKey = /^(?:image_?urls?|urls?|images?|output_?images?|result|results|output|items|files?)$/i.test(key)
      walk(item, depth + 1, isImageKey)
    }
  }
  walk(value?.structuredContent)
  walk(value?.content)
  return [...urls, ...inline]
}

/** 取 TTS 音频 URL：带音频扩展名的优先，其次第一个 http(s) URL。 */
function audioUrlOf(value) {
  const urls = collectMcpUrls(value)
  const audioExt = /\.(?:wav|mp3|ogg|aac|flac|m4a|opus)(?:\?|$)/i
  return urls.find((url) => audioExt.test(url)) ?? urls[0]
}

/** 解析 SpeechGenerateText 的文本结果（实测 results: ["你好。"]）。 */
function transcriptionOf(value) {
  const objects = mcpObjects(value)
  const requestId = findRequestId(objects)
  const textFromResults = (results) => {
    if (!Array.isArray(results)) return undefined
    const parts = results.map((item) => {
      if (typeof item === "string") return item.trim()
      if (item && typeof item === "object" && typeof item.text === "string") return item.text.trim()
      return ""
    }).filter(Boolean)
    return parts.length > 0 ? parts.join("\n") : undefined
  }
  for (const obj of objects) {
    for (const candidate of [obj.results, obj.output?.results]) {
      const text = textFromResults(candidate)
      if (text !== undefined) return { text, ...(requestId ? { requestId } : {}) }
    }
    for (const field of [obj.text, obj.transcription, obj.transcript, obj.output?.text]) {
      if (typeof field === "string" && field.trim() !== "") return { text: field.trim(), ...(requestId ? { requestId } : {}) }
    }
  }
  const plain = Array.isArray(value?.content)
    ? value.content
      .filter((block) => block && block.type === "text" && typeof block.text === "string")
      .map((block) => block.text.trim())
      .filter((text) => text !== "" && !text.startsWith("{") && !text.startsWith("["))
    : []
  if (plain.length > 0) return { text: plain.join("\n"), ...(requestId ? { requestId } : {}) }
  throw new QwenImageError("SpeechGenerateText MCP 没有返回转写文本", "QWEN_ASR_BAD_RESPONSE")
}

function audioFormatOfMediaType(mediaType, fallback = "wav") {
  const type = String(mediaType ?? "").toLowerCase()
  if (type.includes("mpeg") || type.includes("mp3")) return "mp3"
  if (type.includes("wav")) return "wav"
  if (type.includes("opus")) return "opus"
  if (type.includes("ogg")) return "ogg"
  if (type.includes("aac")) return "aac"
  if (type.includes("flac")) return "flac"
  return fallback
}

// ---------------------------------------------------------------------------
// 适配器工厂
// ---------------------------------------------------------------------------

/**
 * 构造媒体工具的 Harness 适配器。
 *
 * @param ctx - Host 上下文（读取 attachments/workingDirectory/llm）
 * @param options.config - resolveConfig() 结果
 * @param options.mcp - lib/mcp-equity.js 返回的句柄（或 app.js 的代理）
 * @param options.budget - HarnessBudget
 * @param options.logger - 日志（可选）
 * @param options.fetchImpl - 可选代理传输；不传则调用时取 globalThis.fetch
 */
export function createHarnessMedia(options = {}) {
  const { ctx, config, mcp, budget, logger } = options
  const fetchImpl = options.fetchImpl

  const usesEquity = (equityKey, units) => {
    try {
      return typeof mcp?.usesEquity === "function" && mcp.usesEquity(equityKey, units) === true
    } catch {
      return false
    }
  }
  const reserve = (key, units) => { try { mcp?.reserve?.(key, units) } catch { /* 预留失败不阻断，callTool 仍有兜底预算闸 */ } }
  const release = (key, units) => { try { mcp?.release?.(key, units) } catch { /* best effort */ } }
  const refreshAfterRecord = () => { try { mcp?.refresh?.() } catch { /* 刷新失败不影响已生成结果 */ } }

  /**
   * 该能力此刻是否真的走权益 MCP：
   *  - 服务已挂载且 connected、按量 Key 就位（mcp.usesEquity 内判定）；
   *  - 本次请求的权益单位数（图像按张、TTS 按字符、ASR 按 1 秒占位）经 budget.gate
   *    且扣除在途预留下的剩余仍足够；
   *  - 请求参数 MCP 能原样承载（否则回落 Credits，避免静默丢参数）。
   */
  const harnessAvailable = (key, args) => {
    const equityKey = EQUITY_KEY_OF_HARNESS[key]
    if (!equityKey) return false
    const input = args && typeof args === "object" ? args : {}
    const unsupported = { available: false, reason: "harness-unsupported" }
    if (key === "image") {
      // 参考图/编辑（bailian_image_edit/fusion 仅收公网 URL）、seed/watermark/显式模型
      // 这些参数 gen 工具不支持；带它们的请求走 Credits，避免静默忽略。
      const hasReference = (Array.isArray(input.image_urls) && input.image_urls.length > 0)
        || (Array.isArray(input.image_paths) && input.image_paths.length > 0)
        || input.edit_region !== undefined
      if (hasReference || input.seed !== undefined || input.watermark !== undefined) return unsupported
      // 显式指定了非默认模型时才留在 Credits；省略或等于默认模型都按 MCP 优先。
      if (input.model !== undefined && String(input.model).trim() !== String(config?.defaultModel ?? "")) return unsupported
      const promptCount = Array.isArray(input.prompts) && input.prompts.length > 0 ? input.prompts.length : 1
      const count = Number.isInteger(input.count) && input.count >= 1 && input.count <= 6 ? input.count : 1
      return usesEquity(equityKey, Math.max(1, promptCount * count))
    }
    if (key === "tts") {
      // MCP TTS 只收 text/voice 且固定输出 WAV；显式要求其它格式/模型/采样率时走 Credits。
      if (input.format !== undefined && String(input.format).trim().toLowerCase() !== "wav") return unsupported
      if (input.model !== undefined || input.sample_rate !== undefined) return unsupported
      if (typeof input.text !== "string" || input.text.trim() === "") return false
      if (input.voice !== undefined) {
        if (typeof input.voice !== "string") return unsupported
        const voice = input.voice.trim()
        if (voice !== "" && !MCP_TTS_VOICES.includes(voice)) return unsupported
      }
      return usesEquity(equityKey, input.text.length)
    }
    if (key === "asr") {
      // MCP 转写只收公网音频 URL；本地文件、私有/非 https 地址与显式采样率/语言提示/模型走 Credits。
      if (input.audio_path !== undefined) return unsupported
      if (typeof input.audio_url !== "string" || input.audio_url.trim() === "") return false
      if (input.sample_rate !== undefined || input.language_hints !== undefined || input.model !== undefined) return unsupported
      return usesEquity(equityKey, 1)
    }
    return false
  }

  // ---- 图像 ---------------------------------------------------------------

  async function generateImages(args, exec) {
    const options = parseImageArgs(args, config)
    if ((options.images?.length ?? 0) > 0 || (options.imagePaths?.length ?? 0) > 0 || options.editRegion !== undefined) {
      throw new QwenImageError("Harness 权益 MCP 的图像生成工具只支持纯文本生图，参考图/编辑请使用 channel=\"credits\"", "QWEN_HARNESS_UNSUPPORTED")
    }
    const prompts = options.prompts ?? [options.prompt]
    const totalUnits = Math.max(1, prompts.length * options.count)
    const callExec = exec && typeof exec === "object" ? exec : {}
    const budgetMs = options.timeoutMs ?? config.timeoutMs
    const callDeadline = Date.now() + budgetMs
    const reserveMs = Math.min(DOWNLOAD_RESERVE_MS, Math.floor(budgetMs / 4))
    const generationSignal = combineSignals(callExec.signal, AbortSignal.timeout(Math.max(1_000, budgetMs - reserveMs)))
    const directory = await outputDirectory(ctx, config.outputDir, args?.output_dir, callExec, "qwen-images")
    const warnings = []
    const produced = []
    let firstError
    let pickedTool = "TextGenerateImage"
    reserve("image_generation", totalUnits)
    try {
      for (let promptIndex = 0; promptIndex < prompts.length; promptIndex += 1) {
        if (callExec.signal?.aborted) throw abortError()
        const prompt = prompts[promptIndex]
        try {
          const { tool, value } = await mcp.callTool(
            "TextGenerateImage",
            { ...callExec, signal: generationSignal },
            pickerFor(pickImageMcpTool),
            (schema) => buildImageMcpArgs(schema, {
              prompt,
              size: options.size,
              negativePrompt: options.negativePrompt,
              promptExtend: options.promptExtend,
              n: options.count,
            }),
          )
          pickedTool = tool || pickedTool
          const sources = imageSourcesOf(value)
          if (sources.length === 0) {
            throw new QwenImageError("MCP 图像生成没有返回图片（响应：" + JSON.stringify(value).slice(0, 200) + "）", "QWEN_IMAGE_NO_IMAGE")
          }
          const requestId = findRequestId(mcpObjects(value))
          budget?.record?.("image_generation", Math.max(1, sources.length))
          refreshAfterRecord()
          for (let imageIndex = 0; imageIndex < sources.length; imageIndex += 1) {
            produced.push({
              source: sources[imageIndex],
              tool,
              prompt,
              promptIndex,
              slot: promptIndex * options.count + imageIndex,
              requestId,
            })
          }
        } catch (error) {
          if (callExec.signal?.aborted) throw isAbortError(error) ? error : abortError()
          if (generationSignal.aborted) {
            if (produced.length === 0) {
              throw new QwenImageError(
                "the " + Math.round(budgetMs / 1000) + "s image budget ran out before any image arrived; "
                  + "split the call (fewer prompts per call), retry later, or pass a larger timeout_ms",
                "QWEN_IMAGE_TIMEOUT",
              )
            }
            warnings.push("the " + Math.round(budgetMs / 1000) + "s image budget ran out after " + produced.length + " image(s); later prompts were skipped")
            break
          }
          if (prompts.length === 1) throw error
          firstError = firstError ?? error
          warnings.push("prompt " + (promptIndex + 1) + " of " + prompts.length + " failed: " + (error?.message ?? String(error)))
        }
      }
      if (produced.length === 0) {
        throw firstError ?? new QwenImageError("MCP 图像生成没有返回图片", "QWEN_IMAGE_NO_IMAGE")
      }

      await mkdir(directory, { recursive: true })
      const batch = stamp()
      const downloadBudget = Math.min(DOWNLOAD_CEILING_MS, Math.max(DOWNLOAD_FLOOR_MS, callDeadline - Date.now()))
      const downloadSignal = combineSignals(callExec.signal, AbortSignal.timeout(downloadBudget))
      const downloads = await Promise.all(produced.map(async (item) => {
        try {
          const downloaded = await withRetry(
            () => downloadImage(item.source, downloadSignal, config.maxImageBytes, fetchImpl),
            downloadSignal,
            IMAGE_RETRY,
          )
          return { ...item, ...downloaded }
        } catch (error) {
          return { ...item, error }
        }
      }))
      if (callExec.signal?.aborted) throw abortError()

      const attachments = typeof ctx?.get === "function" ? ctx.get("attachments") : undefined
      const acceptsImages = attachments !== undefined && await routeAcceptsImages(ctx, callExec)
      const saved = []
      const manifest = []
      for (const item of downloads) {
        if (item.error !== undefined) {
          warnings.push("image from " + shortSource(item.source) + " could not be downloaded: " + (isAbortError(item.error)
            ? "the download window closed before the file arrived; the service URL may already have expired"
            : (item.error?.message ?? String(item.error))))
          continue
        }
        const fallbackStem = "qwen_" + batch + "_" + (item.slot + 1)
        const stem = options.namePrefixes === undefined
          ? fallbackStem
          : options.namePrefixIsList
            ? (options.namePrefixes[item.slot] ?? fallbackStem)
            : options.namePrefixes[0] + "_" + String(item.slot + 1).padStart(2, "0")
        const file = await writeUniqueFile(directory, stem, extensionOf(item.mediaType), item.data)
        const entry = { path: file, bytes: item.data.byteLength, mediaType: item.mediaType, promptIndex: item.promptIndex }
        if (acceptsImages && attachments !== undefined) {
          try {
            const ref = await attachments.saveImage({ data: item.data, mediaType: item.mediaType, name: baseNameOf(file) })
            entry.attachmentId = ref.attachmentId
            entry.attachmentBytes = ref.bytes
            entry.width = ref.width
            entry.height = ref.height
            if (isNonBlankString(ref.mediaType)) entry.mediaType = ref.mediaType
          } catch (error) {
            warnings.push("image saved to disk but could not be attached for display: " + (error?.message ?? String(error)))
          }
        }
        if (entry.width === undefined) {
          const dimensions = imageDimensionsOf(item.data)
          if (dimensions !== undefined) { entry.width = dimensions.width; entry.height = dimensions.height }
        }
        saved.push(entry)
        const record = {
          createdAt: new Date().toISOString(),
          kind: "image",
          file,
          promptIndex: item.promptIndex,
          model: "mcp:" + pickedTool,
          size: options.size,
          seed: options.seed,
          promptExtend: options.promptExtend,
          watermark: options.watermark,
          requestId: item.requestId,
          width: entry.width,
          height: entry.height,
          bytes: entry.bytes,
          mediaType: entry.mediaType,
          channel: "harness",
        }
        if (config.recordPrompts) {
          record.prompt = item.prompt
          record.negativePrompt = options.negativePrompt
        }
        manifest.push(record)
      }
      if (saved.length === 0) {
        const failed = downloads.find((item) => item.error !== undefined)
        throw new QwenImageError(
          "no image could be saved: " + (failed?.error?.message ?? "every download failed")
            + (failed?.source === undefined ? "" : " (source: " + shortSource(failed.source) + ")"),
          "QWEN_IMAGE_DOWNLOAD_FAILED",
        )
      }
      let manifestPath = directory
      try {
        manifestPath = await appendManifest(directory, manifest)
      } catch (error) {
        warnings.push("the generation manifest could not be written: " + (error?.message ?? String(error)))
      }
      logger?.info?.(`qwen_image_generate[MCP权益]: ${pickedTool} ×${saved.length} → ${directory}`)
      return {
        model: "mcp:" + pickedTool,
        images: saved,
        manifestPath,
        ...(warnings.length === 0 ? {} : { warnings }),
      }
    } finally {
      release("image_generation", totalUnits)
    }
  }

  // ---- TTS ----------------------------------------------------------------

  async function synthesizeSpeech(args, exec) {
    const options = parseTtsArgs(args, config)
    const rawVoice = isNonBlankString(args?.voice) ? args.voice.trim() : undefined
    const mcpVoice = rawVoice !== undefined && MCP_TTS_VOICES.includes(rawVoice) ? rawVoice : undefined
    if (rawVoice !== undefined && mcpVoice === undefined) {
      throw new QwenImageError("Harness 权益 MCP 的语音合成不支持音色 \"" + rawVoice + "\"；请改用 MCP 音色列表或 channel=\"credits\"", "QWEN_HARNESS_UNSUPPORTED")
    }
    const units = options.text.length
    const callExec = exec && typeof exec === "object" ? exec : {}
    const directory = await outputDirectory(ctx, config.outputDir, args?.output_dir, callExec, AUDIO_LEAF)
    const warnings = []
    reserve("tts", units)
    try {
      const signal = combineSignals(callExec.signal, AbortSignal.timeout(config.ttsTimeoutMs))
      const { tool, value } = await mcp.callTool(
        "TextGenerateSpeech",
        { ...callExec, signal },
        pickerFor(pickTtsMcpTool),
        (schema) => buildTtsMcpArgs(schema, { text: options.text, voice: mcpVoice }),
      )
      const audioUrl = audioUrlOf(value)
      if (audioUrl === undefined) {
        throw new QwenImageError("MCP 语音合成没有返回音频 URL（响应：" + JSON.stringify(value).slice(0, 200) + "）", "QWEN_TTS_NO_AUDIO")
      }
      const requestId = findRequestId(mcpObjects(value))
      budget?.record?.("tts", units)
      refreshAfterRecord()
      const downloadSignal = combineSignals(callExec.signal, AbortSignal.timeout(TTS_DOWNLOAD_BUDGET_MS))
      const downloaded = await downloadAudio(audioUrl, {
        signal: downloadSignal,
        maxBytes: config.maxAudioBytes,
        format: "wav",
        fetchImpl,
        what: "the generated audio",
        codePrefix: "QWEN_TTS",
      })
      const format = audioFormatOfMediaType(downloaded.mediaType, "wav")
      await mkdir(directory, { recursive: true })
      const stem = options.namePrefix === undefined ? "tts_" + stamp() : options.namePrefix
      const file = await writeUniqueFile(directory, stem, format === "mp3" ? ".mp3" : (format === "wav" ? ".wav" : "." + format), downloaded.data)
      const usage = { characters: units }
      const record = {
        createdAt: new Date().toISOString(),
        kind: "audio",
        file,
        model: "mcp:" + tool,
        format,
        ...(mcpVoice === undefined ? {} : { voice: mcpVoice }),
        bytes: downloaded.data.byteLength,
        mediaType: downloaded.mediaType,
        characters: units,
        ...(requestId === undefined ? {} : { requestId }),
        channel: "harness",
      }
      if (config.recordPrompts) record.text = options.text
      let manifestPath = directory
      try {
        manifestPath = await appendManifest(directory, [record])
      } catch (error) {
        warnings.push("the generation manifest could not be written: " + (error?.message ?? String(error)))
      }
      logger?.info?.(`qwen_tts_synthesize[MCP权益]: ${tool} ${units}字符 → ${file}`)
      return {
        model: "mcp:" + tool,
        path: file,
        bytes: downloaded.data.byteLength,
        format,
        mediaType: downloaded.mediaType,
        ...(mcpVoice === undefined ? {} : { voice: mcpVoice }),
        usage,
        manifestPath,
        ...(requestId === undefined ? {} : { requestId }),
        ...(warnings.length === 0 ? {} : { warnings }),
      }
    } finally {
      release("tts", units)
    }
  }

  // ---- ASR ----------------------------------------------------------------

  async function transcribe(args, exec) {
    const options = parseAsrArgs(args, config)
    if (options.audioPath !== undefined || options.audioUrl === undefined) {
      throw new QwenImageError("Harness 权益 MCP 的语音识别只支持公网音频 URL；本地文件请使用 channel=\"credits\"", "QWEN_HARNESS_UNSUPPORTED")
    }
    const url = normalizeResultUrl(options.audioUrl, "audio_url").href
    const callExec = exec && typeof exec === "object" ? exec : {}
    reserve("asr", 1)
    try {
      const signal = combineSignals(callExec.signal, AbortSignal.timeout(config.asrTimeoutMs))
      const { tool, value } = await mcp.callTool(
        "SpeechGenerateText",
        { ...callExec, signal },
        pickerFor(pickAsrMcpTool),
        (schema) => buildAsrMcpArgs(schema, { url }),
      )
      const parsed = transcriptionOf(value)
      const seconds = asrSecondsFromResult(value) ?? Math.max(1, Math.ceil(parsed.text.length / 4))
      budget?.record?.("asr", Math.max(1, seconds))
      refreshAfterRecord()
      logger?.info?.(`qwen_asr_transcribe[MCP权益]: ${tool} ${parsed.text.length}字`)
      return {
        model: "mcp:" + tool,
        text: parsed.text,
        format: options.format,
        source: "url",
        usage: {},
        ...(parsed.requestId === undefined ? {} : { requestId: parsed.requestId }),
      }
    } finally {
      release("asr", 1)
    }
  }

  const callHarness = async (key, args, exec) => {
    if (key === "image") return generateImages(args, exec)
    if (key === "tts") return synthesizeSpeech(args, exec)
    if (key === "asr") return transcribe(args, exec)
    throw new QwenImageError("Harness 权益通道不支持能力 \"" + String(key) + "\"（视频生成没有独立权益实例，请使用 Credits）", "QWEN_HARNESS_UNSUPPORTED")
  }

  return { harnessAvailable, callHarness }
}
