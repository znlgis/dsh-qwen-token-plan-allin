/** Resolved configuration and defaults for the all-in TokPlan plugin (DSH 0.4+). */
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

export const PLUGIN_NAME = '@dsh-gis/dsh-qwen-token-plan-allin'
export const PLUGIN_VERSION = '0.3.3'
export const PROVIDER_ID = 'qwen-token-plan-allin'
export const ROUTE_PREFIX = '/qwen-token-plan-allin'
export const OFFICIAL_ORIGIN = 'https://token-plan.maas.qianwenaiapi.com'
export const OFFICIAL_BASE = `${OFFICIAL_ORIGIN}/compatible-mode/v1`
export const OFFICIAL_RESPONSES = `${OFFICIAL_BASE}/responses`
export const OFFICIAL_CHAT = `${OFFICIAL_BASE}/chat/completions`
export const OFFICIAL_MODELS = `${OFFICIAL_BASE}/models`
export const OFFICIAL_DECISION = `${OFFICIAL_BASE}/systemone`
export const OFFICIAL_IMAGE = `${OFFICIAL_ORIGIN}/api/v1/services/aigc/multimodal-generation/generation`
export const OFFICIAL_VIDEO = `${OFFICIAL_ORIGIN}/api/v1/services/aigc/video-generation/video-synthesis`
export const OFFICIAL_TTS = `${OFFICIAL_ORIGIN}/api/v1/services/audio/tts/SpeechSynthesizer`
export const OFFICIAL_REALTIME_WSS = 'wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime'
export const OFFICIAL_MCP_HOSTS = Object.freeze({
  cnh: 'https://cn-beijing.maas.qianwenaiapi.com',
  onekey: 'https://maas.qianwenaiapi.com',
  dashscope: 'https://dashscope.aliyuncs.com',
})

export const DEFAULT_IMAGE_MODELS = Object.freeze(['qwen-image-3.5', 'qwen-image-3.0-pro', 'wan2.7-image', 'wan2.7-image-pro', 'qwen-image-2.0-pro', 'qwen-image-2.0'])
export const DEFAULT_VIDEO_MODELS = Object.freeze(['wan3.0-video', 'happyhorse-1.1-t2v', 'happyhorse-1.1-i2v', 'happyhorse-1.1-r2v', 'happywan'])
export const DEFAULT_TTS_MODELS = Object.freeze(['qwen-audio-3.0-tts-plus'])
export const DEFAULT_ASR_MODELS = Object.freeze(['qwen-audio-3.0-asr-flash'])
export const DEFAULT_DECISION_MODEL = 'decision-model'

export const HARVEST_POLICY = Object.freeze({ FREE_ONLY: 'free-only', ALLOW_OVERAGE: 'allow-overage' })

export const DEFAULT_ENTITLEMENT_BUDGETS = Object.freeze({
  search_pro: 100, vertical_search: 100, webfetch: 1000, code_interpreter: 100, tts: 10000, asr: 18000, image_generation: 20,
})

/**
 * 各权益月度预算的默认值 = 所选套餐的官方免费额度（Standard/Pro 有权益；其余档位沿用 Standard 数值仅作展示）。
 * 默认值本身不作为额外限制：免费额度耗尽同样会拦截（free-only）；用户把某项调低/调高后，预算即成为独立上限
 * （allow-overage 下免费额度不拦，但仍受此预算约束——要让超额生效需把对应预算调到当前用量之上）。
 */
export const PRO_ENTITLEMENT_BUDGETS = Object.freeze({
  search_pro: 500, vertical_search: 500, webfetch: 5000, code_interpreter: 500, tts: 10000, asr: 18000, image_generation: 50,
})

export function defaultEntitlementBudgets(plan) {
  return { ...(planSpecCode(plan) === 'pro' ? PRO_ENTITLEMENT_BUDGETS : DEFAULT_ENTITLEMENT_BUDGETS) }
}

export const PLANS = Object.freeze([
  'auto', 'personal-lite', 'personal-essential', 'personal-standard', 'personal-pro',
  'team-standard', 'team-advanced', 'team-premium',
])

/** Map our plan selector to the legacy budget spec codes (lite/essential/standard/pro). */
export function planSpecCode(plan) {
  const p = String(plan ?? 'auto').trim().toLowerCase()
  if (p === 'personal-lite') return 'lite'
  if (p === 'personal-essential') return 'essential'
  if (p === 'personal-standard') return 'standard'
  if (p === 'personal-pro') return 'pro'
  if (p.startsWith('team-')) return 'team'
  return ''
}

export function isTeamPlan(plan) {
  return String(plan ?? '').trim().toLowerCase().startsWith('team-')
}

export function pluginRoot() {
  // lib/config.js → package root (one level up)
  return path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
}

export function dataDir() {
  const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
  return path.join(home, 'qwen-token-plan-allin')
}

export function defaultCatalogCachePath() {
  return path.join(dataDir(), 'catalog-cache.json')
}

function text(value, fallback) {
  return typeof value === 'string' && value.trim() !== '' ? value.trim() : fallback
}
function positive(value, fallback) {
  return Number.isFinite(value) && value > 0 ? Math.floor(value) : fallback
}
function bool(value, fallback) {
  return typeof value === 'boolean' ? value : fallback
}
function list(value, fallback) {
  return Array.isArray(value) ? value.map(String).map((s) => s.trim()).filter(Boolean) : [...fallback]
}
function oneOf(value, allowed, fallback) {
  const v = String(value ?? '').trim()
  return allowed.includes(v) ? v : fallback
}

/**
 * 套餐 Credits 与 Harness 权益额度共用的控制台自动刷新周期（分钟，最小 1，默认 10）。
 * 两项数据同源同鉴权、在面板并排展示，共用单一周期避免刷新时刻错位。
 * 兼容旧配置键 tierRefreshHours（小时）：未显式配置 quotaRefreshMinutes 时按小时换算成分钟。
 */
function resolveQuotaRefreshMinutes(c) {
  const numeric = (value) => (typeof value === 'number' || (typeof value === 'string' && value.trim() !== '')) && Number.isFinite(Number(value)) ? Number(value) : NaN
  const minutes = numeric(c.quotaRefreshMinutes)
  if (Number.isFinite(minutes) && minutes > 0) return Math.max(1, Math.round(minutes))
  const legacyHours = numeric(c.tierRefreshHours)
  if (Number.isFinite(legacyHours) && legacyHours > 0) return Math.max(1, Math.round(legacyHours * 60))
  return 10
}

/** Validate and normalize the row config; never contains secret values. */
export function resolveConfig(raw) {
  const c = raw && typeof raw === 'object' ? raw : {}
  const apiKeyEnv = text(c.apiKeyEnv, 'QWEN_TOKEN_PLAN_CN_API_KEY')
  const bailianApiKeyEnv = text(c.bailianApiKeyEnv, 'BAILIAN_PAYG_API_KEY')
  const imageModels = list(c.imageModels, DEFAULT_IMAGE_MODELS)
  const videoModels = list(c.videoModels, DEFAULT_VIDEO_MODELS)
  const ttsModels = list(c.ttsModels, DEFAULT_TTS_MODELS)
  const asrModels = list(c.asrModels, DEFAULT_ASR_MODELS)
  const plan = oneOf(c.plan, PLANS, 'auto')
  // 默认预算随所选套餐取官方免费额度（Pro 为 500 次搜索 / 50 张图…），避免把 Standard 的默认值
  // 错当成 Pro 的上限；显式配置的项（面板保存/配置文件）优先并覆盖默认值。
  const budgets = defaultEntitlementBudgets(plan)
  if (c.budgets && typeof c.budgets === 'object') {
    for (const [k, v] of Object.entries(c.budgets)) {
      // Own keys only (never prototype names such as "constructor"), and only real
      // numeric input: Number(null|""|false) is 0 and would silently zero a budget
      // and block that channel. Numeric strings stay accepted for old config files.
      if (!Object.hasOwn(budgets, k) || v === null || v === '' || typeof v === 'boolean') continue
      const n = Number(v)
      if (Number.isFinite(n) && n >= 0) budgets[k] = Math.floor(n)
    }
  }
  return {
    providerId: text(c.providerId, PROVIDER_ID),
    displayName: text(c.displayName, '千问 Token Plan 全能版'),
    apiKeyEnv,
    bailianApiKeyEnv,
    endpoint: text(c.endpoint, OFFICIAL_RESPONSES),
    chatEndpoint: text(c.chatEndpoint, ''),
    plan,
    harness: c.harness === false ? 'none' : (c.harness == null || c.harness === '' ? 'auto' : c.harness),
    harnessPolicy: oneOf(c.harnessPolicy, [HARVEST_POLICY.FREE_ONLY, HARVEST_POLICY.ALLOW_OVERAGE], HARVEST_POLICY.FREE_ONLY),
    allowOverage: c.allowOverage === true,
    mcpEquity: c.mcpEquity == null || c.mcpEquity === '' ? 'auto' : c.mcpEquity,
    mcpToolLoading: oneOf(c.mcpToolLoading, ['on-demand', 'eager'], 'on-demand'),
    mcpHost: text(c.mcpHost, OFFICIAL_MCP_HOSTS.cnh),
    extraMcpServers: Array.isArray(c.extraMcpServers) ? c.extraMcpServers.filter((s) => s && typeof s === 'object' && typeof s.url === 'string') : [],
    registerProvider: bool(c.registerProvider, true),
    mediaTools: bool(c.mediaTools, true),
    decisionTool: bool(c.decisionTool, true),
    catalogRefreshMinutes: Math.max(1, positive(c.catalogRefreshMinutes, 30)),
    quotaRefreshMinutes: resolveQuotaRefreshMinutes(c),
    consoleAuth: bool(c.consoleAuth, false),
    accessKeyIdEnv: text(c.accessKeyIdEnv, 'ALIBABA_CLOUD_ACCESS_KEY_ID'),
    accessKeySecretEnv: text(c.accessKeySecretEnv, 'ALIBABA_CLOUD_ACCESS_KEY_SECRET'),
    billingDay: Number.isInteger(Number(c.billingDay)) && Number(c.billingDay) >= 1 && Number(c.billingDay) <= 31 ? Number(c.billingDay) : 0,
    pauseCredits: c.pauseCredits === true,
    pauseHarness: c.pauseHarness === true,
    recordPrompts: bool(c.recordPrompts, true),
    legacyAliases: bool(c.legacyAliases, true),
    maxVideoConfirm: bool(c.maxVideoConfirm, true),
    imageModels,
    videoModels,
    ttsModels,
    asrModels,
    defaultImageModel: text(c.defaultImageModel, 'qwen-image-3.5'),
    defaultVideoModel: text(c.defaultVideoModel, videoModels[0] || DEFAULT_VIDEO_MODELS[0]),
    defaultTtsModel: text(c.defaultTtsModel, ttsModels[0] || DEFAULT_TTS_MODELS[0]),
    defaultTtsVoice: text(c.defaultTtsVoice, 'longanlingxin'),
    defaultAsrModel: text(c.defaultAsrModel, asrModels[0] || DEFAULT_ASR_MODELS[0]),
    requestTimeoutMs: Math.max(1000, positive(c.requestTimeoutMs, 120_000)),
    retryPolicy: c.retryPolicy && typeof c.retryPolicy === 'object' ? c.retryPolicy : {
      mode: 'normal', maxRetries: 2,
      retryableCodes: ['EMPTY_RESPONSE', 'RATE_LIMIT', 'SERVER', 'TIMEOUT', 'TRANSPORT', 'STREAM_CLOSED'],
      backoff: { initialDelayMs: 1000, maxDelayMs: 10000, jitterRatio: 0.1 },
    },
    promptCacheKey: bool(c.promptCacheKey, true),
    proxy: text(c.proxy, ''),
    budgets,
    harnessBudget: c.harnessBudget === false ? false : { ...(c.harnessBudget && typeof c.harnessBudget === 'object' ? c.harnessBudget : {}) },
    outputDir: text(c.outputDir, ''),
    timeoutMs: positive(c.timeoutMs, 110_000),
    videoTimeoutMs: positive(c.videoTimeoutMs, 180_000),
    videoPollIntervalMs: positive(c.videoPollIntervalMs, 5000),
    videoWaitMs: positive(c.videoWaitMs, 90_000),
    maxImageBytes: positive(c.maxImageBytes, 64 * 1024 * 1024),
    maxVideoBytes: positive(c.maxVideoBytes, 512 * 1024 * 1024),
    maxInputBytes: positive(c.maxInputBytes, 8 * 1024 * 1024),
    maxInputDataUrlChars: positive(c.maxInputDataUrlChars, 100_000),
    asciiStems: c.asciiStems === true,
    allowedSizes: list(c.allowedSizes, []),
    defaultSize: text(c.defaultSize, '1024*1024'),
    maxAudioBytes: positive(c.maxAudioBytes, 32 * 1024 * 1024),
  }
}

/** Keys editable from the panel (saved through configEditor; ordinary fields reload the row). */
export const EDITABLE_CONFIG_KEYS = Object.freeze([
  'plan', 'harness', 'harnessPolicy', 'allowOverage', 'mcpEquity', 'mcpToolLoading', 'mediaTools', 'decisionTool',
  'registerProvider', 'catalogRefreshMinutes', 'quotaRefreshMinutes', 'billingDay', 'budgets', 'pauseCredits', 'pauseHarness',
  'recordPrompts', 'legacyAliases', 'proxy', 'defaultImageModel', 'defaultVideoModel', 'defaultTtsModel',
  'defaultAsrModel', 'consoleAuth', 'mcpHost', 'endpoint', 'requestTimeoutMs',
])
