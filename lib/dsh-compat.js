/**
 * Zero-dependency DSH 0.4 compatibility layer.
 *
 * Installed profile plugins resolve `@deepseek-ai/*` only when those packages are
 * bundled or declared; this package stays import-free at runtime and implements
 * the small contract surface DSH 0.4.0-rc.1 consumes from an LLM adapter:
 * LlmAdapter shape, LlmError with own `failure`/`code` data properties (the
 * runtime's normalizeLlmFailure trusts those), attribution headers, retry policy
 * resolution, ToolCallId passthrough and the credential/error helpers.
 */

/** Stable attribution header format DSH requires on provider requests. */
export function attributionHeaders() {
  const version = process.env.DSH_VERSION || '0.4.0-rc.1'
  return { 'user-agent': `deepseek-harness/${version} (+https://github.com/deepseek-ai/deepseek-harness) [qwen-token-plan-allin]` }
}

export const INVALID_CREDENTIAL_CODE = 'INVALID_CREDENTIAL'
export const IMAGE_OFFLOAD_REQUIRED_CODE = 'IMAGE_OFFLOAD_REQUIRED'

/** Error carrying a serializable DSH failure beside the original Error. */
export class LlmError extends Error {
  constructor(message, code = 'UNKNOWN', options = {}) {
    const cause = options && typeof options === 'object' ? options.cause : undefined
    super(String(message ?? 'LLM request failed'), cause === undefined ? undefined : { cause })
    this.name = 'LlmError'
    const failure = {
      message: this.message,
      code: String(code || 'UNKNOWN'),
      ...(Number.isInteger(options?.status) ? { status: options.status } : {}),
      ...(Number.isFinite(options?.providerRetryAfterMs) && options.providerRetryAfterMs > 0 ? { providerRetryAfterMs: options.providerRetryAfterMs } : {}),
      ...(typeof options?.requestId === 'string' && options.requestId ? { requestId: options.requestId } : {}),
      ...(Number.isSafeInteger(options?.offloadImages) && options.offloadImages > 0 ? { offloadImages: options.offloadImages } : {}),
    }
    this.failure = Object.freeze(failure)
    this.code = failure.code
  }
}

/** Base adapter contract; duck-typed by the runtime, kept for parity with old plugins. */
export class LlmAdapter {
  providerInfo(provider) { return { id: provider, name: provider } }
  providerRetryPolicy() { return undefined }
  async listModels() { return [] }
  async resolveModel(provider, model) { return { provider, id: model, name: model } }
  async prepareCall(provider, model) { return { model: await this.resolveModel(provider, model), stream: (o) => this.stream(o) } }
  async *stream() { yield { type: 'finish', reason: { kind: 'error', failure: { message: 'adapter not implemented', code: 'UNKNOWN' } } } }
}

/** Brand helper: return the string unchanged. */
export function ToolCallId(value) { return value }
export function credentialRef(name) { return name }
export function isCredentialRefName(ref) { return typeof ref === 'string' && /^[A-Za-z_][A-Za-z0-9_]*$/.test(ref) }
export function normalizeApiKey(raw) {
  const value = typeof raw === 'string' ? raw.trim() : ''
  if (value.length === 0) return { ok: false, reason: 'empty' }
  if (!/^[\x21-\x7E]+$/.test(value)) return { ok: false, reason: 'illegalCharacters' }
  return { ok: true, value }
}

/** Resolved retry policy matching @deepseek-ai/dsh-llm's ResolvedRetryPolicy shape. */
export function resolveRetryPolicy(config, path = 'retryPolicy') {
  const defaults = { initialDelayMs: 500, maxDelayMs: 10000, jitterRatio: 0.1 }
  const resolveBackoff = (b) => {
    const initialDelayMs = b?.initialDelayMs ?? defaults.initialDelayMs
    const maxDelayMs = b?.maxDelayMs ?? defaults.maxDelayMs
    const jitterRatio = b?.jitterRatio ?? defaults.jitterRatio
    if (!Number.isFinite(initialDelayMs) || initialDelayMs <= 0 || !Number.isFinite(maxDelayMs) || maxDelayMs <= 0 || initialDelayMs > maxDelayMs || !Number.isFinite(jitterRatio) || jitterRatio < 0 || jitterRatio > 1) {
      throw new Error(`${path}: invalid backoff configuration`)
    }
    return Object.freeze({ initialDelayMs, maxDelayMs, jitterRatio })
  }
  if (config === undefined || config === null) {
    return Object.freeze({
      mode: 'normal', maxRetries: 5,
      retryableCodes: Object.freeze(['EMPTY_RESPONSE', 'INVALID_TOOL_ARGUMENTS', 'RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT']),
      ...resolveBackoff(undefined),
    })
  }
  const mode = config.mode ?? 'normal'
  if (mode === 'always') return Object.freeze({ mode: 'always', ...resolveBackoff(config.backoff) })
  if (mode !== 'normal') throw new Error(`${path}.mode must be "normal" or "always"`)
  const maxRetries = config.maxRetries ?? 5
  const retryableCodes = config.retryableCodes ?? ['EMPTY_RESPONSE', 'INVALID_TOOL_ARGUMENTS', 'RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT']
  if (!Number.isSafeInteger(maxRetries) || maxRetries < 0) throw new Error(`${path}.maxRetries must be a non-negative safe integer`)
  if (!Array.isArray(retryableCodes) || retryableCodes.length === 0 || retryableCodes.some((c) => typeof c !== 'string' || !c)) {
    throw new Error(`${path}.retryableCodes must be a non-empty array of non-empty strings`)
  }
  if (new Set(retryableCodes).size !== retryableCodes.length) throw new Error(`${path}.retryableCodes must not contain duplicates`)
  return Object.freeze({ mode: 'normal', maxRetries, retryableCodes: Object.freeze([...retryableCodes]), ...resolveBackoff(config.backoff) })
}

// Error classification helpers copied from DSH 0.4 dsh-llm/src/error.ts semantics.
export function isContextWindowExceededError(detail) {
  const s = String(detail ?? '')
  return /(?:^|[^a-z0-9])context[\s_-](?:length|window)[\s_-](?:exceed(?:ed|s)?|overflow(?:ed)?|limit[\s_-]exceeded)(?:$|[^a-z0-9])/i.test(s)
    || /\b(?:maximum|max)(?:\s+(?:allowed|supported))?\s+context\s+(?:length|window)\b/i.test(s)
    || /\b(?:request|prompt|input|messages?)\s+(?:is\s+|are\s+)?too\s+(?:large|long)\s+for\s+(?:(?:this|the)\s+)?(?:model(?:'s)?\s+)?context(?:\s+window)?\b/i.test(s)
    || /\b(?:input|prompt|request|messages?)\b.{0,40}\b(?:exceed(?:s|ed)?|overflows?|is\s+larger\s+than)\b.{0,40}\b(?:the\s+)?(?:model(?:'s)?\s+)?context(?:\s+(?:length|window))?\b/i.test(s)
}

export function isQuotaExceededError(detail) {
  const s = String(detail ?? '')
  return /\binsufficient[\s_-]+(?:quota|balance|credits?)\b/i.test(s)
    || /\b(?:quota|usage[\s_-]+limit)[\s_-]+(?:exceeded|exhausted|reached)\b/i.test(s)
    || /\bexceed(?:ed|s)?[\s_-]+(?:(?:your|the)[\s_-]+)?(?:current[\s_-]+)?quota\b/i.test(s)
    || /\b(?:balance|credits?)[\s_-]+(?:exhausted|depleted)\b/i.test(s)
    || /\bout[\s_-]+of[\s_-]+(?:credits?|budget)\b/i.test(s)
}

export default { LlmAdapter, LlmError, attributionHeaders, resolveRetryPolicy, ToolCallId, credentialRef, isCredentialRefName, normalizeApiKey, isContextWindowExceededError, isQuotaExceededError, INVALID_CREDENTIAL_CODE, IMAGE_OFFLOAD_REQUIRED_CODE }
