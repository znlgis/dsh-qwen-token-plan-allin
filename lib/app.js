/**
 * @dsh-gis/dsh-qwen-token-plan-allin — Host composition root for DSH >=0.4.0-rc.1 <0.5.0-0.
 *
 * One bundle: LLM provider (Responses + Chat), official model catalog refresh,
 * media tools (image/video/TTS/ASR + manifest), decision-model tool, Harness
 * entitlement MCP (opt-in), usage/budget centre and the panel HTTP API.
 * Zero runtime imports from @deepseek-ai/*; services other than `llm` are optional.
 */
import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { DynamicCatalog } from './catalog.js'
import { QwenTokenPlanAdapter } from './adapter.js'
import { normalizeHarnessMode } from './harness.js'
import { HarnessBudget } from './budget.js'
import { fetchTierInfo, fetchQuotaConfig, fetchEquityInfo, isAuthExpiredError } from './gateway.js'
import { QwenConsoleAuth } from './console-auth.js'
import { ModelVisibilityStore } from './model-visibility.js'
import { createProxyFetch, redactProxyUrl } from './proxy.js'
import { deriveRoute } from './site.js'
import { registerEquityMcp, equityChannel, EQUITY_MCP_SERVICES } from './mcp-equity.js'
import { createHarnessMedia } from './harness-media.js'
import { registerMediaToolset } from '../src/register.js'
import { resolveConfig as resolveMediaConfig } from '../src/config.js'
import { resolveApiKey, resolveCredentialValue } from './apikey.js'
import { combineAbortSignals } from './timeout.js'
import {
  resolveConfig, pluginRoot, dataDir, defaultCatalogCachePath, planSpecCode, isTeamPlan,
  PROVIDER_ID, PLUGIN_NAME, PLUGIN_VERSION, ROUTE_PREFIX, OFFICIAL_DECISION,
  DEFAULT_DECISION_MODEL, EDITABLE_CONFIG_KEYS, HARVEST_POLICY,
} from './config.js'

export const name = 'qwen-token-plan-allin'
export const inject = ['llm']

const MODEL_LABELS = Object.freeze({
  search_pro: '联网搜索增强', vertical_search: '垂类搜索', webfetch: '网页解析', code_interpreter: '代码解释器',
  tts: '语音合成', asr: '语音识别', image_generation: '图像生成', video_generation: '视频生成',
})

function json(res, status, payload) {
  const body = JSON.stringify(payload)
  res.writeHead(status, {
    'content-type': 'application/json; charset=utf-8',
    'cache-control': 'no-store',
    'content-length': Buffer.byteLength(body),
  })
  res.end(body)
}

async function readJsonBody(req, limit = 256 * 1024) {
  const chunks = []
  let total = 0
  for await (const chunk of req) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)
    total += buf.length
    if (total > limit) throw Object.assign(new Error('request body too large'), { code: 'BODY_TOO_LARGE', status: 413 })
    chunks.push(buf)
  }
  if (total === 0) return {}
  try { return JSON.parse(Buffer.concat(chunks).toString('utf8')) } catch { throw Object.assign(new Error('invalid JSON body'), { code: 'BAD_JSON', status: 400 }) }
}

function maskKey(value) {
  if (typeof value !== 'string' || value.length === 0) return null
  if (value.length <= 10) return `${value.slice(0, 2)}…${value.slice(-2)}`
  return `${value.slice(0, 6)}…${value.slice(-4)}`
}

function keyKind(value) {
  if (typeof value !== 'string' || !value) return 'missing'
  if (value.startsWith('sk-sp-')) return 'token-plan'
  if (value.startsWith('sk-ws-')) return 'payg'
  if (value.startsWith('sk-')) return 'payg-legacy'
  return 'other'
}

function iso(ms) { return Number.isFinite(Number(ms)) && Number(ms) > 0 ? new Date(Number(ms)).toISOString() : null }

export function apply(ctx, rawConfig = {}) {
  const config = resolveConfig(rawConfig)
  const providerId = PROVIDER_ID
  const displayName = config.displayName
  const apiKeyEnv = config.apiKeyEnv
  const bailianApiKeyEnv = config.bailianApiKeyEnv
  const harnessMode = normalizeHarnessMode(config.harness)
  const route = deriveRoute(config.endpoint)
  if (config.chatEndpoint) route.chatEndpoint = config.chatEndpoint
  const stopped = { value: false }
  const lifetime = new AbortController()
  const logger = ctx.logger ?? console
  const proxyFetch = createProxyFetch({ proxy: config.proxy, logger })
  const planSpec = planSpecCode(config.plan)
  const team = isTeamPlan(config.plan)
  const explicitStandardOrPro = planSpec === 'standard' || planSpec === 'pro'
  // Harness eligibility: explicit Standard/Pro or explicit overage opt-in. Unknown plan never auto-enrols.
  const allowOverage = config.harnessPolicy === HARVEST_POLICY.ALLOW_OVERAGE || config.allowOverage === true
  const harnessEligible = !team && (explicitStandardOrPro || allowOverage)
  const budgetFile = path.join(dataDir(), 'budget.json')
  // Per-model visibility for the DSH model picker (persisted beside budget.json so
  // toggling in the panel takes effect immediately, without reloading the plugin row).
  const modelVisibility = new ModelVisibilityStore({ filePath: path.join(dataDir(), 'models.json'), logger })
  const budget = new HarnessBudget({
    config: {
      // 预算机制（免费额度拦截 + 月度预算）始终按 harnessBudget 启用；
      // allow-overage 不再等于「关闭预算」：免费额度耗尽放行按量，但月度预算仍然生效。
      harnessBudget: config.harnessBudget,
      overage: allowOverage,
      budgets: config.budgets,
      tier: explicitStandardOrPro ? planSpec : (config.plan === 'auto' ? 'auto' : (planSpec || 'auto')),
      // 权益官方余额的新鲜度窗口 = 共享刷新周期的 1.5 倍（默认 10 分钟 → 15 分钟）：
      // 既是“过期后回退本地估算”的阈值，也为一次定时刷新留出容错余量。
      equityFreshMinutes: Math.max(15, Math.ceil(config.quotaRefreshMinutes * 1.5)),
    },
    logger,
    filePath: budgetFile,
  })
  // Prime fallback tier with the user's declared plan without hitting the network.
  if (explicitStandardOrPro) budget.setTierFallback('等待控制台额度查询；当前按所选套餐估算')
  else budget.setTierFallback(team ? '团队版不支持 Harness 权益；Credits 以控制台为准' : '未确认 Standard/Pro 套餐；Harness 权益默认停用')

  const catalog = new DynamicCatalog({
    ctx, modelsUrl: route.modelsUrl, apiKeyEnv, pluginName: name, overrides: [], excludes: [],
    logger, fetchImpl: proxyFetch, cacheFile: defaultCatalogCachePath(), docSources: [], allowProbe: false,
  })

  const consoleAuth = new QwenConsoleAuth({
    ctx, fetchImpl: proxyFetch, logger,
    accessKeyIdEnv: config.accessKeyIdEnv,
    accessKeySecretEnv: config.accessKeySecretEnv,
    getSite: () => 'domestic',
    // An authorized OAuth console session is preferred over static AK/SK when both exist;
    // AK/SK remains the fallback (headless setups often only have AK/SK).
    preferOAuth: config.consoleAuth !== false,
    onSuccess: () => { handleQuotaAuthChanged({ resetSnapshots: true }).catch(() => {}) },
  })

  // ---- Harness MCP eligibility & registration ----------------
  // `mcpManager` is NOT in this plugin's top-level inject list (headless profiles may
  // not provide it). Register inside ctx.inject(['mcpManager'], ...) so the service
  // reaches us once it is ready; until then a no-op proxy reports no-manager.
  const mcpMode = (!harnessEligible || config.pauseHarness || config.mcpEquity === 'off' || config.mcpEquity === false) ? 'off' : config.mcpEquity
  const mcpDisabledReason = config.pauseHarness ? 'paused' : (!harnessEligible ? (team ? 'team-unsupported' : 'plan-ineligible') : 'off')
  const makeMcpNoop = (reason) => ({
    // Eligible plans waiting for the optional mcpManager service still count as enabled (pending mount).
    enabled: reason === 'no-manager',
    refresh: () => {}, rearm: async () => {}, dispose: () => {},
    readyServices: () => [], usesEquity: () => false,
    callTool: async () => { throw new Error('Harness MCP 未启用') },
    status: () => ({ enabled: reason === 'no-manager', reason, keyPresent: false, toolLoading: config.mcpToolLoading, servers: [], host: config.mcpHost }),
  })
  const mcpState = { current: makeMcpNoop(mcpMode === 'off' ? mcpDisabledReason : 'no-manager') }
  const mcp = new Proxy({}, {
    get(_target, prop) {
      const current = mcpState.current
      const value = current?.[prop]
      return typeof value === 'function' ? value.bind(current) : value
    },
  })
  if (mcpMode !== 'off') {
    const registerOn = (innerCtx) => {
      innerCtx.effect(() => {
        let real = null
        try {
          real = registerEquityMcp(innerCtx, {
            apiKeyEnv: bailianApiKeyEnv, host: config.mcpHost, mode: mcpMode,
            budget, logger, pluginName: name, includeVideo: false, toolLoading: config.mcpToolLoading,
          })
          mcpState.current = real
        } catch (error) {
          logger?.warn?.(`${name}: Harness 权益 MCP 初始化失败：${error instanceof Error ? error.message : String(error)}`)
          mcpState.current = makeMcpNoop('init-failed')
        }
        return () => {
          try { real?.dispose?.() } catch { /* best effort */ }
          mcpState.current = makeMcpNoop('no-manager')
        }
      }, 'qwen-token-plan-allin: equity mcp')
    }
    if (typeof ctx.inject === 'function') {
      try { ctx.inject(['mcpManager'], (innerCtx) => registerOn(innerCtx)) }
      catch (error) { logger?.warn?.(`${name}: 无法订阅 mcpManager 服务：${error instanceof Error ? error.message : String(error)}`) }
    } else if (ctx.get?.('mcpManager')) {
      // Plain test stubs may provide the service directly without a Cordis inject helper.
      registerOn(ctx)
    }
  }

  // ---- LLM provider -------------------------------------------
  const adapter = new QwenTokenPlanAdapter({
    ctx, catalog, providerId, displayName, apiKeyEnv,
    endpoint: route.endpoint, chatEndpoint: route.chatEndpoint, harnessMode,
    pluginName: name, budget, mcp, fetchImpl: proxyFetch,
    promptCacheKey: config.promptCacheKey,
    requestTimeoutMs: config.requestTimeoutMs,
    retryPolicy: config.retryPolicy,
    plan: config.plan,
    pauseCredits: config.pauseCredits,
    pauseHarness: config.pauseHarness,
    modelVisibility,
  })
  if (config.registerProvider) {
    ctx.effect(() => {
      const handle = ctx.llm.registerAdapter([providerId], adapter)
      return () => { try { handle?.() } catch { /* best effort */ } }
    }, 'qwen-token-plan-allin: adapter')
  }

  // ---- Usage observation (session/event, read-only) ----------
  const watched = new Set([providerId, 'qwentokenplan'])
  ctx.effect(() => {
    const off = ctx.on?.('session/event', (session, event) => {
      try {
        if (event?.type !== 'assistant/message') return
        const fromSource = event?.data?.message?.source?.provider
        let provider = typeof fromSource === 'string' ? fromSource : undefined
        if (!provider && Array.isArray(event?.data?.stream)) {
          for (const entry of event.data.stream) {
            const chunk = entry?.chunk
            if (chunk?.type === 'finish') { const p = chunk.replayState?.response?.provider; if (typeof p === 'string' && p) provider = p }
          }
        }
        if (provider && watched.has(provider)) budget.recordRequest()
      } catch { /* observer never affects the session */ }
    })
    return () => { try { if (typeof off === 'function') off() } catch { /* best effort */ } }
  }, 'qwen-token-plan-allin: usage observer')

  // ---- Quota refresh ------------------------------------------
  let quotaGen = 0
  const refreshState = { tierError: null, equitiesError: null, lastRefreshAt: null }
  const errorText = (error) => {
    const raw = String(error?.message ?? error ?? '')
    // Console gateway: the AK/SK is valid (a CLI token was minted) but the account
    // lacks Model Studio workspace authorisation (typically a RAM sub-account).
    if (/NotAuthorised|NotAuthorized/i.test(raw)) {
      return '当前阿里云 AccessKey 未被百炼工作区授权（BailianGateway.Team.NotAuthorised）：请在百炼控制台把该 RAM 子账号加入工作区并授予「智能体-操作」/订阅查看权限，或改用主账号 AccessKey（OAuth 不需要）'
    }
    if (/NoPermission|Forbidden/i.test(raw)) return '当前阿里云 AccessKey 缺少读取 Token Plan 额度的权限（请补充只读 RAM 授权）'
    if (error?.apiCode === 'Bad Request') return '阿里云拒绝了查询请求，暂时无法获取数据'
    if (isAuthExpiredError(error)) return '授权已过期，请重新授权'
    if (error?.name === 'TimeoutError') return '查询超时'
    return '暂时无法获取数据'
  }
  const withCliSession = async (fn, signal) => {
    const session = await consoleAuth.resolveCliSession({ signal })
    if (!session) return { missing: true }
    try { return { missing: false, value: await fn(session) } }
    catch (error) {
      if (stopped.value || !isAuthExpiredError(error)) throw error
      const refreshed = await consoleAuth.resolveCliSession({ forceRefresh: true, signal })
      if (!refreshed) throw error
      return { missing: false, value: await fn(refreshed) }
    }
  }
  const refreshTier = async (forcedGen) => {
    if (stopped.value) return false
    // 显式传入代次时由调用方（授权切换）统一管理生命周期；否则每次刷新开启新一代。
    const gen = Number.isInteger(forcedGen) ? forcedGen : ++quotaGen
    const signal = combineAbortSignals([lifetime.signal, AbortSignal.timeout(20_000)])
    // 上一次成功的网关快照：partial 回退（如 usage 被 RAM 子账号拒绝、只拿到 quota-config）
    // 时用来保住已有的精确已用 Credits，避免把真实读数覆盖成“只有月额度”的估算值。
    const previousTier = budget.status().tier
    const previousExact = previousTier?.source === 'gateway' && Number.isFinite(previousTier.totalCredits) && Number.isFinite(previousTier.usedCredits)
      ? { totalCredits: previousTier.totalCredits, usedCredits: previousTier.usedCredits, promoUsedCredits: previousTier.promoUsedCredits, promoTotalCredits: previousTier.promoTotalCredits }
      : null
    try {
      // fetchTierInfo needs `usage` (which may be refused for RAM sub-accounts while
      // `quota-config` still works). Fall back to the public quota-config request so a
      // Pro/Standard tier and its official monthly Credits remain visible.
      let res;
      try {
        res = await withCliSession((session) => fetchTierInfo({
          token: session.token, site: session.site, region: session.region, gatewayOrigin: session.gatewayOrigin, fetchImpl: proxyFetch, signal,
        }), signal)
      } catch (tierError) {
        if (stopped.value || gen !== quotaGen) return false
        const partial = await withCliSession(async (session) => {
          const quota = await fetchQuotaConfig({ token: session.token, site: session.site, region: session.region, gatewayOrigin: session.gatewayOrigin, fetchImpl: proxyFetch, signal })
          // usage is unknown here: keep the percentage undefined so remaining/used are
          // shown as n/a instead of a misleading "200000 remaining / 0% used".
          return { specCode: '', quota, usage: { per1MonthPercentage: undefined, per1MonthResetTime: 0 }, subscription: {}, partial: true }
        }, signal).catch(() => ({ missing: true }))
        if (stopped.value || gen !== quotaGen) return false
        if (partial && partial.missing) { refreshState.tierError = errorText(tierError); return false }
        refreshState.tierError = errorText(tierError)
        // 保留上一次精确已用/剩余（只用于展示与状态；来源仍如实标为 gateway 的 partial 读数）。
        const merged = { ...partial.value, specCode: explicitStandardOrPro ? planSpec : 'auto' }
        if (previousExact) {
          if (previousExact.totalCredits !== undefined) merged.usage = { ...merged.usage, per1MonthTotalCredits: previousExact.totalCredits }
          if (previousExact.usedCredits !== undefined) merged.usage = { ...merged.usage, per1MonthUsedCredits: previousExact.usedCredits }
          if (previousExact.promoUsedCredits !== undefined) merged.usage = { ...merged.usage, promoUsedCredits: previousExact.promoUsedCredits }
          if (previousExact.promoTotalCredits !== undefined) merged.usage = { ...merged.usage, promoTotalCredits: previousExact.promoTotalCredits }
        }
        // quota-config 不含用量周期信息：重置时间、剩余天数与采集时刻沿用上次网关快照，
        // 避免 partial 刷新把面板上的「周期重置 / 采集时间」清空或改成不可信的新时刻。
        if (previousTier && previousTier.source === 'gateway') {
          if (!(Number(merged.usage?.per1MonthResetTime) > 0) && Number(previousTier.resetTime) > 0) {
            merged.usage = { ...merged.usage, per1MonthResetTime: previousTier.resetTime }
          }
          if (merged.subscription?.remainingDays === undefined && previousTier.remainingDays !== undefined) {
            merged.subscription = { ...(merged.subscription ?? {}), remainingDays: previousTier.remainingDays }
          }
          if (merged.fetchedAt === undefined && Number.isFinite(previousTier.officialFetchedAt ?? previousTier.fetchedAt)) {
            merged.fetchedAt = Number(previousTier.officialFetchedAt ?? previousTier.fetchedAt)
          }
        }
        budget.setTier(merged)
        return false
      }
      if (stopped.value || gen !== quotaGen) return false
      if (res.missing) { refreshState.tierError = '尚未授权控制台额度查询'; return false }
      const fallbackSpec = explicitStandardOrPro ? planSpec : 'standard'
      budget.setTier({ ...res.value, specCode: res.value.specCode || fallbackSpec })
      refreshState.tierError = null
      return !res.value.partial
    } catch (error) {
      if (stopped.value || gen !== quotaGen) return false
      refreshState.tierError = errorText(error)
      return false
    }
  }
  const refreshEquities = async (forcedGen) => {
    if (stopped.value) return
    // 默认跟随当前代次（由 refreshTier 或外层递增）；授权切换传入同一代次。
    const gen = Number.isInteger(forcedGen) ? forcedGen : quotaGen
    const signal = combineAbortSignals([lifetime.signal, AbortSignal.timeout(20_000)])
    try {
      const session = await consoleAuth.resolveCliSession({ signal })
      if (stopped.value || gen !== quotaGen) return
      if (!session) { refreshState.equitiesError = '尚未授权控制台额度查询'; return }
      // 本插件不查询/不管服务自带免费额度（第一层），只同步 Token Plan 权益额度（equities）。
      try {
        const equities = await fetchEquityInfo({ token: session.token, site: session.site, region: session.region, gatewayOrigin: session.gatewayOrigin, fetchImpl: proxyFetch, signal })
        if (stopped.value || gen !== quotaGen) return
        budget.setEquities(equities)
        refreshState.equitiesError = null
      } catch (error) {
        if (stopped.value || gen !== quotaGen) return
        if (!isAuthExpiredError(error)) throw error
        const refreshed = await consoleAuth.resolveCliSession({ forceRefresh: true, signal })
        if (!refreshed) throw error
        const equities = await fetchEquityInfo({ token: refreshed.token, site: refreshed.site, region: refreshed.region, gatewayOrigin: refreshed.gatewayOrigin, fetchImpl: proxyFetch, signal })
        if (stopped.value || gen !== quotaGen) return
        budget.setEquities(equities)
        refreshState.equitiesError = null
      }
      mcp.refresh?.()
    } catch (error) {
      if (stopped.value || gen !== quotaGen) return
      // 每次失败都更新为当前原因；只有成功后（上一分支）才清空。
      refreshState.equitiesError = errorText(error)
      // 额度拉取失败也可能意味着权益已耗尽/授权失效：仍按现有快照重算挂载状态。
      try { mcp.refresh?.() } catch { /* best effort */ }
    }
  }
  const handleQuotaAuthChanged = async ({ resetSnapshots = false } = {}) => {
    if (stopped.value) return
    const gen = ++quotaGen
    consoleAuth.invalidateTokenCache()
    if (resetSnapshots) await budget.clearRemoteSnapshots()
    if (!config.consoleAuth) return
    // 授权成功后的 tier/equities 刷新共用同一个代次；期间若被新刷新抢占，则这次不结算。
    await Promise.allSettled([refreshTier(gen), refreshEquities(gen)])
    if (gen === quotaGen) refreshState.lastRefreshAt = new Date().toISOString()
  }

  let refreshCatalog = async (options = {}) => {
    const task = catalog.refresh(() => combineAbortSignals([lifetime.signal, AbortSignal.timeout(20_000)]), options).then((updated) => {
      if (updated && !stopped.value && config.registerProvider) { try { ctx.emit?.('llm/models-updated', providerId) } catch { /* best effort */ } }
      return updated
    })
    return task
  }
  refreshCatalog = refreshCatalog.bind(null)
  const modelsChanged = () => {
    if (stopped.value || !config.registerProvider) return
    try { ctx.emit?.('llm/models-updated', providerId) } catch { /* best effort */ }
  }

  // ---- Tools --------------------------------------------------
  const toolDisposers = []
  // Tools must be registered through the service handed to the `tools` injection scope.
  // Accessing `ctx.tools` from the plugin root context can throw "cannot get property"
  // in a real Cordis runtime (which silently lost qwen_decide/qwen_plan_status before).
  let toolsService = null
  const pushTool = (tool) => {
    try {
      const target = toolsService ?? ctx.get?.('tools') ?? null
      if (!target || typeof target.register !== 'function') throw new Error('tools 服务未就绪')
      const off = target.register(tool)
      if (typeof off === 'function') toolDisposers.push(off)
      return true
    } catch (error) { logger?.warn?.(`${name}: 工具 ${tool?.name} 注册失败：${error instanceof Error ? error.message : String(error)}`); return false }
  }
  const registerTools = (toolsCtx) => {
    toolsService = toolsCtx?.tools ?? ((typeof toolsCtx?.get === 'function' ? toolsCtx.get('tools') : undefined) ?? null)
    const run = () => {
      // Media toolset (image/video/TTS/ASR + unified list). Static import: synchronous registration.
      // Harness 权益 MCP 媒体路由：图像/TTS/ASR 在权益还有余额时（MCP 已连通、预算/配额
      // 按本次单位数放行）走 MCP 扣权益、不花 Credits；耗尽/未挂载/参数不支持则 auto 回落
      // Credits。视频无独立权益实例，保持 Credits。代理对象 mcp 每次读取最新挂载状态。
      const harnessMedia = createHarnessMedia({
        ctx: toolsCtx,
        config: resolveMediaConfig({ ...rawConfig, ...config }),
        mcp,
        budget,
        logger,
        fetchImpl: proxyFetch && typeof proxyFetch.proxyUrl === 'string' && proxyFetch.proxyUrl ? proxyFetch : undefined,
      })
      if (config.mediaTools) {
        try {
          const mediaDeps = {
            resolveKey: (ref) => resolveCredentialValue(toolsCtx, ref || apiKeyEnv, name),
            harnessAvailable: harnessMedia.harnessAvailable,
            callHarness: harnessMedia.callHarness,
            pauseCredits: config.pauseCredits === true,
          }
          // Pass the proxy transport only when a proxy is actually active; otherwise let
          // the media layer resolve globalThis.fetch at call time (keeps test stubs working).
          if (proxyFetch && typeof proxyFetch.proxyUrl === 'string' && proxyFetch.proxyUrl) mediaDeps.fetch = proxyFetch
          const dispose = registerMediaToolset(toolsCtx, { ...rawConfig, ...config }, mediaDeps)
          if (typeof dispose === 'function') toolDisposers.push(dispose)
        } catch (error) { logger?.warn?.(`${name}: 媒体工具注册失败：${error instanceof Error ? error.message : String(error)}`) }
      }
      // Decision model tool (Token Plan Credits).
      if (config.decisionTool) {
        pushTool({
          name: 'qwen_decide',
          description: 'Ask the Qwen Token Plan decision model for structured judgments. Send a state (text/object/array) and typed questions keyed by id; each answer carries choice/score/noul, probabilities and confidence with no generated prose. Use for classification, moderation, routing and threshold checks. Billing: Token Plan Credits (sk-sp- key).',
          parameters: {
            type: 'object', additionalProperties: false, required: ['state', 'questions'],
            properties: {
              state: { description: 'The content to judge (string, object or array). Put each item under an id so questions can reference it, e.g. {"comments":[{"id":1,"text":"..."}]}.' },
              questions: { type: 'object', description: 'Questions keyed by custom id. Each: {type:"choice", instructions, criteria:{option: description}} | {type:"score", instructions, criteria/scale} | {type:"noul", instructions}.' },
              image: { type: 'object', description: 'Optional single image input {url: "https://..." | "data:image/png;base64,..."}.' },
              images: { type: 'array', items: { type: 'object' }, description: 'Optional multiple image inputs (max 16 per request, 4 per question).' },
              timeout_ms: { type: 'integer', description: 'Optional call budget in ms (5000-120000), default 30000.' },
            },
          },
          output: { schema: { type: 'object' }, render: (_args, value) => [{ type: 'text', text: JSON.stringify(value, null, 2) }] },
          timeoutMs: 150_000,
          isConcurrencySafe: () => true,
          async execute(args, exec) {
            if (config.pauseCredits) throw new Error('Token Plan Credits 调用已被暂停（设置中的 pauseCredits）；请先在面板恢复。')
            const key = await resolveApiKey(toolsCtx, apiKeyEnv, name)
            const timeout = Math.max(5000, Math.min(120_000, Number(args?.timeout_ms) || 30_000))
            const signal = exec?.signal ? combineAbortSignals([exec.signal, AbortSignal.timeout(timeout)]) : AbortSignal.timeout(timeout)
            const body = { model: DEFAULT_DECISION_MODEL, state: args?.state, questions: args?.questions }
            if (args?.image !== undefined) body.image = args.image
            if (Array.isArray(args?.images)) body.images = args.images
            let response
            try {
              response = await proxyFetch(OFFICIAL_DECISION, { method: 'POST', headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal })
            } catch (error) { throw new Error(`decision model request failed: ${error instanceof Error ? error.message : String(error)}`) }
            let text = ''
            try { text = await response.text() } catch { /* ignore */ }
            if (!response.ok) {
              let detail = ''
              try { const j = JSON.parse(text); detail = j?.error?.message || j?.message || '' } catch { detail = text.slice(0, 200) }
              throw new Error(`decision model HTTP ${response.status}${detail ? `: ${detail}` : ''}`)
            }
            let parsed
            try { parsed = JSON.parse(text) } catch { throw new Error('decision model returned non-JSON body') }
            if (!parsed || typeof parsed !== 'object' || parsed.answers === undefined) throw new Error('decision model response has no answers field')
            budget.recordRequest(1)
            return parsed
          },
        })
      }
      // Plan status tool (read-only, never spends Credits).
      pushTool({
        name: 'qwen_plan_status',
        description: 'Read-only snapshot of the Qwen Token Plan configuration, credentials availability (no secrets), model catalog summary, budget and Harness MCP status. Use before expensive image/video/TTS calls to check policy and remaining Token Plan benefit quota.',
        parameters: { type: 'object', additionalProperties: false, properties: {} },
        output: { schema: { type: 'object' }, render: (_a, v) => [{ type: 'text', text: JSON.stringify(v, null, 2) }] },
        timeoutMs: 15_000,
        isConcurrencySafe: () => true,
        async execute() { return toLosslessJson(await buildStatus({ light: true })) },
      })
    }
    const cleanup = () => { for (const off of toolDisposers.splice(0)) { try { off() } catch { /* best effort */ } } }
    if (typeof toolsCtx.effect === 'function') {
      toolsCtx.effect(() => { run(); return cleanup }, 'qwen-token-plan-allin: tools')
    } else {
      run()
    }
  }
  if (typeof ctx.inject === 'function') {
    try { ctx.inject(['tools'], (toolsCtx) => registerTools(toolsCtx)) } catch { /* no tools service */ }
  } else if (ctx.tools && typeof ctx.tools.register === 'function') {
    // Plain test stubs / contexts without a Cordis inject helper still get the tools.
    registerTools(ctx)
  }

  // ---- Realtime voice (local companion) -----------------------
  const realtime = { child: null, startedAt: null, lastError: null, output: [] }
  const voiceScript = path.join(pluginRoot(), 'realtime', 'qwen_realtime_voice.py')
  const detectPython = async () => {
    for (const candidate of [process.env.QWEN_TOKEN_PLAN_PYTHON, 'python', 'python3', 'py']) {
      if (!candidate) continue
      try {
        const r = await runProbe(candidate, ['--version'])
        if (r.code === 0) return { bin: candidate, version: `${r.stdout || r.stderr}`.trim() }
      } catch { /* try next */ }
    }
    return null
  }
  const runProbe = (bin, args, timeoutMs = 5000) => new Promise((resolve) => {
    let out = '', err = ''
    let child
    try { child = spawn(bin, args, { windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] }) } catch (e) { resolve({ code: -1, stdout: '', stderr: String(e) }); return }
    const t = setTimeout(() => { try { child.kill() } catch { /* ignore */ } }, timeoutMs)
    child.stdout?.on('data', (d) => { out += String(d) })
    child.stderr?.on('data', (d) => { err += String(d) })
    child.on('error', (e) => { clearTimeout(t); resolve({ code: -1, stdout: out, stderr: String(e) }) })
    child.on('close', (code) => { clearTimeout(t); resolve({ code: code ?? -1, stdout: out, stderr: err }) })
  })
  const voiceDeps = async (bin) => {
    const deps = { websockets: false, sounddevice: false, certifi: false }
    try {
      const r = await runProbe(bin, ['-c', 'import importlib.util as u; print("|".join("1" if u.find_spec(m) else "0" for m in ("websockets","sounddevice","certifi")))'])
      const parts = String(r.stdout || '').trim().split('|')
      deps.websockets = parts[0] === '1'; deps.sounddevice = parts[1] === '1'; deps.certifi = parts[2] === '1'
    } catch { /* leave false */ }
    return deps
  }
  const realtimeStatus = async () => {
    const py = await detectPython()
    const deps = py ? await voiceDeps(py.bin) : { websockets: false, sounddevice: false, certifi: false }
    const running = Boolean(realtime.child && realtime.child.exitCode === null && !realtime.child.killed)
    return {
      supported: Boolean(py && existsSync(voiceScript)), running, python: py?.version ?? null,
      deps, pid: running ? realtime.child.pid : null,
      startedAt: running ? realtime.startedAt : null,
      lastError: realtime.lastError,
      output: realtime.output.slice(-20).join('').replace(/sk-[A-Za-z0-9_-]{8,}/g, 'sk-***').slice(-4000),
      hint: !py ? '未找到 Python 3.9+；实时语音需要本机 Python、麦克风与扬声器' : (Object.values(deps).some((v) => !v) ? '缺少 Python 依赖（不会自动安装）：pip install "websockets>=15" sounddevice certifi' : undefined),
    }
  }
  const stopVoice = () => {
    if (realtime.child && realtime.child.exitCode === null) { try { realtime.child.kill() } catch { /* ignore */ } }
    realtime.child = null; realtime.startedAt = null
  }
  ctx.effect(() => () => stopVoice(), 'qwen-token-plan-allin: realtime voice cleanup')
  const startVoice = async (options = {}) => {
    const st = await realtimeStatus()
    if (st.running) return { ok: true, realtime: st }
    if (config.pauseCredits) {
      realtime.lastError = '千问 Token Plan 的 Credits 通道已暂停（设置中的 pauseCredits）；请在面板「预算与策略」里关闭「暂停 Credits 通道」后再启动实时语音。'
      return { ok: false, realtime: { ...st, lastError: realtime.lastError } }
    }
    if (!st.supported) { realtime.lastError = st.hint || '实时语音不可用'; return { ok: false, realtime: st } }
    if (Object.values(st.deps).some((v) => !v)) { realtime.lastError = st.hint || '缺少 Python 依赖'; return { ok: false, realtime: { ...st, lastError: realtime.lastError } } }
    let key
    try { key = await resolveApiKey(ctx, apiKeyEnv, name) } catch (error) { realtime.lastError = `缺少 Token Plan Key（${apiKeyEnv}）`; return { ok: false, realtime: { ...st, lastError: realtime.lastError } } }
    const py = await detectPython()
    const args = [voiceScript]
    if (typeof options.voice === 'string' && options.voice.trim()) args.push('--voice', options.voice.trim())
    if (typeof options.instructions === 'string' && options.instructions.trim()) args.push('--instructions', options.instructions.trim())
    const env = { ...process.env, QWEN_TOKEN_PLAN_CN_API_KEY: key, DSH_QWEN_PLAN_KEY: key }
    try {
      const child = spawn(py.bin, args, { cwd: dataDir(), env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] })
      realtime.child = child; realtime.startedAt = new Date().toISOString(); realtime.lastError = null; realtime.output = []
      const remember = (d) => { const s = String(d); realtime.output.push(s); if (realtime.output.length > 50) realtime.output.shift() }
      child.stdout?.on('data', remember); child.stderr?.on('data', remember)
      child.on('exit', (code) => { if (realtime.child === child) { realtime.child = null; if (code && code !== 0) realtime.lastError = `实时语音进程退出（code ${code}）` } })
      child.on('error', (e) => { realtime.lastError = String(e?.message ?? e) })
      return { ok: true, realtime: { ...st, running: true, pid: child.pid, startedAt: realtime.startedAt } }
    } catch (error) { realtime.lastError = String(error?.message ?? error); return { ok: false, realtime: { ...st, lastError: realtime.lastError } } }
  }

  // ---- Credential status & management --------------------------
  const credentialStatus = async (ref, kind) => {
    let raw, described, source = 'none'
    try {
      const svc = ctx.get?.('credentials')
      if (svc) {
        try { const d = await svc.describe?.(ref); if (d) { described = d; raw = (await svc.resolve?.(ref))?.value ?? raw; source = d.source ?? (d.configured ? 'credential' : 'none') } } catch { /* fall through */ }
        if (raw === undefined) { const hit = await svc.resolve?.(ref); raw = hit?.value; if (hit) source = hit.source ?? 'credential' }
      }
    } catch { /* fall through */ }
    let aliasUsed = null
    if ((raw === undefined || raw === '') && config.legacyAliases) {
      const aliases = kind === 'token' ? ['QWEN_TOKEN_PLAN_CN_API_KEY', 'QWEN_TOKEN_PLAN_API_KEY', 'DASHSCOPE_API_KEY', 'TOKEN_PLAN_API_KEY'] : ['BAILIAN_PAYG_API_KEY', 'QWEN_MCP_KEY']
      for (const alias of aliases) {
        if (alias === ref) continue
        const val = await resolveCredentialValue(ctx, alias, name, { silent: true }).catch(() => undefined)
        if (typeof val === 'string' && val.trim()) {
          if (kind === 'token' && !val.startsWith('sk-sp-')) continue
          raw = val; aliasUsed = alias; source = 'alias'; break
        }
      }
    }
    const profile = keyKind(raw)
    const validPrefix = kind === 'token' ? profile === 'token-plan' : (profile === 'payg' || profile === 'payg-legacy')
    return {
      ref, configured: Boolean(raw), masked: maskKey(raw), source, aliasUsed, validPrefix,
      writable: described?.writable !== false,
      ...(raw && !validPrefix ? { problem: kind === 'token' ? 'Token Plan 模型 Key 必须以 sk-sp- 开头；sk-ws-/sk- 用于 Harness 权益，不会用于 Credits 调用。' : 'Harness 权益需要按量付费 Key（sk-ws-，早期 sk-）；sk-sp- 不能用于 MCP。' } : {}),
    }
  }
  const setCredential = async (id, value) => {
    const map = { primary: apiKeyEnv, 'bailian-mcp': bailianApiKeyEnv, 'aliyun-ak': config.accessKeyIdEnv, 'aliyun-sk': config.accessKeySecretEnv }
    // Own-property lookup: an id such as `constructor` or `__proto__` must never hit
    // Object.prototype and leak a non-string ref into credentials.set().
    const ref = typeof id === 'string' && Object.hasOwn(map, id) ? map[id] : undefined
    if (typeof ref !== 'string' || !ref) throw Object.assign(new Error('unknown credential id'), { status: 400, code: 'BAD_CREDENTIAL_ID' })
    const svc = ctx.get?.('credentials')
    if (!svc || typeof svc.set !== 'function') throw Object.assign(new Error('当前 DSH profile 没有凭据服务；请到 DSH 设置中配置凭据'), { status: 400, code: 'NO_CREDENTIAL_SERVICE' })
    const v = typeof value === 'string' ? value.trim() : ''
    // Server-side mirror of the panel rules (client.js keyRuleError): never rely on
    // the browser to keep malformed keys out of the credential store. Stored keys go
    // into Authorization headers and credential files, so require visible ASCII only.
    if (id === 'primary' || id === 'bailian-mcp') {
      if (!v) throw Object.assign(new Error('请输入 API Key'), { status: 400, code: 'EMPTY_KEY' })
      if (v.length > 512 || !/^[\x21-\x7E]+$/.test(v)) throw Object.assign(new Error('API Key 仅允许可见 ASCII 字符，不能包含空格、换行或中文（且不超过 512 字符）'), { status: 400, code: 'INVALID_KEY_CHARS' })
    } else if (!v || /[\x00-\x1F\x7F]/.test(v)) {
      throw Object.assign(new Error('阿里云 AccessKey 不能为空，且不能包含换行或控制字符'), { status: 400, code: 'EMPTY_KEY' })
    }
    if (id === 'primary') {
      if (!v.startsWith('sk-sp-') || v.length <= 6) throw Object.assign(new Error('Token Plan 模型 Key 必须以 sk-sp- 开头；请勿在此填入按量付费 Key'), { status: 400, code: 'WRONG_KEY_TYPE' })
    } else if (id === 'bailian-mcp') {
      if (v.startsWith('sk-sp-') || !(v.startsWith('sk-ws-') || v.startsWith('sk-')) || v.length <= 3) throw Object.assign(new Error('Harness 权益需要按量付费 Key（sk-ws- 或早期 sk-）；sk-sp- 不能用于 MCP'), { status: 400, code: 'WRONG_KEY_TYPE' })
    }
    await svc.set(ref, v)
    return { ok: true, id, ref }
  }
  const unsetCredential = async (id) => {
    const map = { primary: apiKeyEnv, 'bailian-mcp': bailianApiKeyEnv, 'aliyun-ak': config.accessKeyIdEnv, 'aliyun-sk': config.accessKeySecretEnv }
    const ref = typeof id === 'string' && Object.hasOwn(map, id) ? map[id] : undefined
    if (typeof ref !== 'string' || !ref) throw Object.assign(new Error('unknown credential id'), { status: 400, code: 'BAD_CREDENTIAL_ID' })
    const svc = ctx.get?.('credentials')
    if (!svc || typeof svc.unset !== 'function') throw Object.assign(new Error('当前 DSH profile 没有凭据服务'), { status: 400, code: 'NO_CREDENTIAL_SERVICE' })
    await svc.unset(ref)
    return { ok: true, id, ref }
  }

  // ---- Diagnostics & status -----------------------------------
    const diagnostics = async () => {
    const checks = []
    let token, payg
    try { token = await credentialStatus(apiKeyEnv, 'token') } catch { token = { ref: apiKeyEnv, configured: false, source: 'none', validPrefix: false } }
    try { payg = await credentialStatus(bailianApiKeyEnv, 'payg') } catch { payg = { ref: bailianApiKeyEnv, configured: false, source: 'none', validPrefix: false } }
    checks.push({ id: 'provider', ok: Boolean(config.registerProvider), label: '模型 Provider', detail: config.registerProvider ? `已注册 ${displayName}（${providerId}）` : '观察模式：未注册 provider' })
    checks.push({ id: 'token-key', ok: token.configured && token.validPrefix, label: 'Token Plan 凭据', detail: token.configured ? (token.validPrefix ? `已配置（${token.ref}${token.aliasUsed ? ` / 别名 ${token.aliasUsed}` : ''}）` : token.problem || '前缀不匹配') : `未配置 ${apiKeyEnv}` })
    checks.push({ id: 'models', ok: catalog.snapshot().models.length > 0, label: '模型目录', detail: `${catalog.snapshot().models.length} 个对话模型；来源 ${catalog.source}${catalog.lastError ? `；${catalog.lastError}` : ''}` })
    checks.push({ id: 'payg-key', ok: payg.configured && payg.validPrefix, label: 'Harness 按量 Key', detail: payg.configured ? (payg.validPrefix ? `已配置（${payg.ref}）` : payg.problem || '前缀不匹配') : '未配置（Harness MCP 不会挂载）' })
    checks.push({ id: 'mcp', ok: Boolean(mcp.status().enabled), label: 'Harness 权益 MCP', detail: mcp.status().enabled ? `已启用（${mcp.status().servers.filter((s) => s.mounted).length} 个服务已挂载）` : `未启用（${mcp.status().reason}）` })
    checks.push({ id: 'pause', ok: !config.pauseCredits && !config.pauseHarness, label: '通道暂停开关', detail: config.pauseCredits || config.pauseHarness ? `pauseCredits=${config.pauseCredits ? '开' : '关'}；pauseHarness=${config.pauseHarness ? '开' : '关'}` : '均未暂停' })
    const warnings = []
    if (!token.configured) warnings.push('未检测到 sk-sp- Token Plan Key：模型与 Credits 工具暂不可用（仍可查看面板）。请到 DSH 凭据设置或本面板配置。')
    if (String(catalog.lastError || '').includes('missing-credential')) warnings.push('目录尚未联网刷新：缺少 Token Plan Key。')
    if (config.plan === 'auto') warnings.push('套餐档位为 auto：Harness 权益默认停用（避免未知套餐误用按量 88 折）；请在面板选择 personal-standard 或 personal-pro 后再启用。')
    if (team) warnings.push('团队版不支持 Harness 权益；模型与媒体仍通过 sk-sp- 计入团队席位 Credits。')
    if (allowOverage) warnings.push('已显式开启 88 折按量超额：Harness 免费额度用尽后可能产生按量账单，请自行设定预算。')
    if (config.pauseCredits) warnings.push('Credits 通道已暂停（pauseCredits）：模型请求、媒体工具、决策模型与实时语音都会被本地拦截，不发请求、不扣费。')
    if (config.pauseHarness) warnings.push('Harness 权益通道已暂停（pauseHarness）：不挂载任何权益 MCP，也不声明服务端内置工具。')
    const hiddenModels = modelVisibility.disabled
    if (hiddenModels.length) warnings.push(`已在「模型目录」中关闭 ${hiddenModels.length} 个模型（${hiddenModels.slice(0, 4).join('、')}${hiddenModels.length > 4 ? ' 等' : ''}）：它们不会出现在 DSH 模型选择列表中，可在面板重新启用。`)
    for (const row of budget.status().budgets ?? []) {
      if (row.exceeded && budget.enabled) warnings.push(`权益「${MODEL_LABELS[row.key] ?? row.key}」月度预算已用尽（${row.used}/${row.limit} ${row.unit}）：已停止对应通道，重置后自动恢复。`)
    }
    const conflicts = []
    try {
      const providers = ctx.llm?.listProviders?.() ?? []
      if (providers.some((p) => p.id === 'qwen-token-plan-full')) conflicts.push('检测到旧插件 provider qwen-token-plan-full 已注册；本插件使用 qwen-token-plan-allin，二者可并存但可能混淆模型选择，建议停用旧插件。')
      if (providers.some((p) => p.id === 'qwen')) conflicts.push('检测到 qwen.ai OAuth 订阅 provider（dsh-llm-qwen-subscription）；它属于独立订阅产品，额度不与 Token Plan 共享。')
    } catch { /* ignore */ }
    try {
      const names = [...(mcp.status().servers ?? []).filter((s) => !s.mounted).map((s) => s.service)]
      if (ctx.get?.('mcpManager')?.list) {
        const rows = ctx.get('mcpManager').list() ?? []
        const clash = rows.filter((r) => EQUITY_MCP_SERVICES.some((e) => e.service === r.name))
        if (clash.length && !mcp.status().enabled) conflicts.push('检测到已有同名 Harness MCP 服务（可能来自 dsh-qwen-mcp）；本插件未启用 MCP，不会额外挂载。')
      }
    } catch { /* ignore */ }
    return { checks, warnings, conflicts }
  }

  const buildStatus = async ({ light = false } = {}) => {
    const token = await credentialStatus(apiKeyEnv, 'token').catch(() => ({ ref: apiKeyEnv, configured: false, source: 'none', validPrefix: false }))
    const payg = await credentialStatus(bailianApiKeyEnv, 'payg').catch(() => ({ ref: bailianApiKeyEnv, configured: false, source: 'none', validPrefix: false }))
    const auth = await consoleAuth.authState().catch(() => ({ mode: 'none', login: {} }))
    const b = budget.status()
    const m = mcp.status()
    const snapshot = catalog.snapshot()
    // 模型启停：面板/选择列表共用同一份启停状态（models.json）。
    // provider.models 为当前选择列表可见数量；modelsAvailable 为目录中本套餐可选总数。
    let allModels = []
    try { allModels = await adapter.listAllModels() } catch { allModels = [] }
    const modelRows = allModels.map((item) => ({
      id: item.id, name: item.name, description: item.description,
      enabled: modelVisibility.isEnabled(item.id),
    }))
    const enabledModelCount = modelRows.filter((item) => item.enabled).length
    const tier = b.tier ?? null
    // Credits 以网关的精确字段（per1MonthUsedCredits / per1MonthTotalCredits）为准，
    // 不再把百分比舍入到 0.1% 再反推整数 Credits（旧算法在 20 万额度下每 2000 Credits 才变一格，
    // 刷新后小幅用量变化完全看不出来，也与后台的两位小数不一致）。
    // 旧账本没有精确字段时回退到 planUsagePercent 估算，等下一次刷新覆盖。
    const round2 = (n) => Math.round(n * 100) / 100
    const credits = (() => {
      if (!tier) return null
      const total = Number.isFinite(tier.totalCredits) && tier.totalCredits > 0
        ? tier.totalCredits
        : (Number.isFinite(tier.monthlyCredits) ? tier.monthlyCredits : 0)
      if (!(total > 0)) return null
      const usedRaw = Number.isFinite(tier.usedCredits)
        ? Math.max(0, tier.usedCredits)
        : (Number.isFinite(tier.planUsagePercent) ? Math.max(0, total * tier.planUsagePercent / 100) : null)
      // 展示口径与千问控制台一致：Credits 保留两位小数；remaining 由“两位小数的已用”相减得出，
      // 保证 已用 + 剩余 = 总额 在显示上严格成立。完整精度（6 位小数）仍保存在账本 tier.usedCredits 里。
      const used = usedRaw === null ? null : round2(usedRaw)
      const remaining = used === null ? null : Math.max(0, round2(total - used))
      const percentage = usedRaw !== null
        ? Math.round((usedRaw / total * 100) * 1e4) / 1e4
        : (Number.isFinite(tier.planUsagePercent) ? Math.round(tier.planUsagePercent * 1e4) / 1e4 : null)
      return {
        total: round2(total),
        used,
        remaining,
        unit: 'Credits', percentage,
        // 网关的 promoUsedCredits/promoTotalCredits 是加油包/赠送额度，与套餐月额度分列；
        // 账户有这项额度时原样带出（保留两位小数），不混入 total，避免重复计算。
        ...(Number.isFinite(tier.promoTotalCredits) && tier.promoTotalCredits > 0 ? { promoTotal: round2(tier.promoTotalCredits) } : {}),
        ...(Number.isFinite(tier.promoUsedCredits) && tier.promoUsedCredits > 0 ? { promoUsed: round2(tier.promoUsedCredits) } : {}),
      }
    })()
    const equities = (b.equityCounts ?? []).map((e) => ({
      key: e.key, label: MODEL_LABELS[e.key] ?? e.key, unit: e.unit, total: e.quota, remaining: e.remaining, used: e.used,
      source: e.source === 'official' ? 'gateway' : 'estimated', fetchedAt: iso(e.fetchedAt),
    }))
    const servers = (m.servers ?? []).map((s) => ({
      service: s.service, key: (s.equityKeys ?? [])[0] ?? null, mounted: Boolean(s.mounted), state: s.state ?? (s.mounted ? 'connecting' : 'disabled'),
      toolLoading: s.toolLoading ?? m.toolLoading, error: s.error ?? null,
    }))
    const realtimeSt = await realtimeStatus().catch(() => ({ supported: false, running: false, python: null, deps: { websockets: false, sounddevice: false, certifi: false }, hint: '检测失败' }))
    const diag = await diagnostics().catch(() => ({ checks: [], warnings: [], conflicts: [] }))
    return {
      ok: true,
      plugin: { name: PLUGIN_NAME, version: PLUGIN_VERSION },
      provider: {
        id: providerId, displayName, registered: Boolean(config.registerProvider),
        models: modelRows.length ? enabledModelCount : snapshot.models.length,
        modelsAvailable: modelRows.length ? modelRows.length : snapshot.models.length,
        modelsHidden: modelRows.length - enabledModelCount,
        catalogSource: snapshot.source, catalogSyncedAt: snapshot.syncedAt ?? null, catalogError: catalog.lastError ?? null,
        endpoint: config.endpoint, site: 'cn', siteReason: '官方 Token Plan 域名（北京）', requestTimeoutMs: config.requestTimeoutMs,
      },
      models: modelRows,
      credentials: {
        tokenPlan: token, payg,
        console: { mode: auth.mode ?? 'none', configured: Boolean(auth.mode && auth.mode !== 'none'), enabled: Boolean(config.consoleAuth), hasOAuth: auth.hasOAuth === true, hasAksk: auth.hasAksk === true },
      },
      auth: { mode: auth.mode ?? 'none', hasOAuth: auth.hasOAuth === true, hasAksk: auth.hasAksk === true, login: auth.login ?? { pending: false } },
      tier: {
        specCode: config.plan === 'auto' ? (tier?.source === 'gateway' ? (tier?.specCode ?? 'unknown') : 'unknown') : (planSpec || 'unknown'),
        label: planLabel(config.plan, tier?.source === 'gateway' ? tier?.specCode : undefined),
        source: tier?.source === 'gateway' ? 'gateway' : (tier?.source === 'config' ? 'estimated' : (tier?.source === 'builtin' ? 'fallback' : 'estimated')),
        credits, resetAt: iso(tier?.resetTime), fetchedAt: iso(tier?.fetchedAt), error: refreshState.tierError,
        fallbackReason: tier?.fallbackReason ?? null,
      },
      usage: {
        periodAnchor: iso(b.usage?.periodAnchor), periodAnchorSource: b.usage?.periodAnchorSource ?? 'unknown',
        totalCalls: b.usage?.totalCalls ?? 0,
        // Local per-benefit counters for this period (same source as the budget and gate).
        byEquity: { ...(b.usage?.byEquity ?? {}) },
        equities,
        // 权益官方余额的新鲜度窗口（分钟）与本次快照是否仍在窗口内：供面板/UI 标注数据时效。
        equitiesFresh: b.equitiesFresh === true,
        equityFreshMinutes: Number.isFinite(b.equitiesFreshMinutes) ? b.equitiesFreshMinutes : 15,
        chargeSources: Object.fromEntries(Object.entries(b.chargeLayers ?? {}).map(([k, layer]) => {
          const hasPlanInstance = equities.some((e) => e.key === k)
          const budgetRow = (b.budgets ?? []).find((row) => row.key === k)
          // 月度预算触顶：无论免费余额还有多少，调用都会被 gate 拦截，面板如实标为「预算已用尽」。
          if (b.enabled && budgetRow && budgetRow.exceeded) return [k, 'budget']
          if (config.pauseHarness && hasPlanInstance) return [k, 'paused']
          if (config.pauseCredits && !hasPlanInstance) return [k, 'paused']
          // Keys without a Harness equity instance (video_generation, or a plan without
          // benefit rows) still run on the model/Credits channel unless MCP reports them.
          return [k, equityChannel(k, m) === 'credits' ? 'credits' : layer]
        })),
        budgets: (b.budgets ?? []).map((row) => ({ ...row, label: MODEL_LABELS[row.key] ?? row.key, enforced: b.enabled })),
        paused: b.paused, enabled: b.enabled, fresh: { equities: b.equitiesFresh },
        errors: { equities: refreshState.equitiesError },
        lastRefreshAt: refreshState.lastRefreshAt,
      },
      mcp: { enabled: m.enabled, reason: m.reason, keyPresent: Boolean(m.keyPresent), toolLoading: m.toolLoading, servers, host: m.host ?? config.mcpHost },
      media: {
        enabled: config.mediaTools, defaultImageModel: config.defaultImageModel, defaultVideoModel: config.defaultVideoModel,
        imageModels: config.imageModels, videoModels: config.videoModels, ttsModels: config.ttsModels, asrModels: config.asrModels,
      },
      policy: { harnessPolicy: allowOverage ? 'allow-overage' : 'free-only', allowOverage, harnessEligible, budgets: config.budgets, pauseCredits: config.pauseCredits, pauseHarness: config.pauseHarness, plan: config.plan, consoleEnabled: Boolean(config.consoleAuth), recordPrompts: config.recordPrompts },
      realtime: realtimeSt,
      diagnostics: diag,
      config: light ? undefined : { editableKeys: [...EDITABLE_CONFIG_KEYS], plan: config.plan, harness: config.harness, harnessPolicy: config.harnessPolicy, allowOverage, mcpEquity: config.mcpEquity, mcpToolLoading: config.mcpToolLoading, catalogRefreshMinutes: config.catalogRefreshMinutes, quotaRefreshMinutes: config.quotaRefreshMinutes, billingDay: config.billingDay, budgets: config.budgets, pauseCredits: config.pauseCredits, pauseHarness: config.pauseHarness, recordPrompts: config.recordPrompts, legacyAliases: config.legacyAliases, proxy: redactProxyUrl(proxyFetch.proxyUrl) ?? '', consoleAuth: Boolean(config.consoleAuth), registerProvider: config.registerProvider, mediaTools: config.mediaTools, decisionTool: config.decisionTool, defaultImageModel: config.defaultImageModel, defaultVideoModel: config.defaultVideoModel, defaultTtsModel: config.defaultTtsModel, defaultAsrModel: config.defaultAsrModel },
      dev: { noKey: !token.configured },
    }
  }
  // DSH tool outputs must be lossless JSON: strip undefined values and functions.
  const toLosslessJson = (value) => JSON.parse(JSON.stringify(value ?? null));
  const planLabel = (plan, spec) => {
    const map = { 'personal-lite': '个人版 Lite', 'personal-essential': '个人版 Essential', 'personal-standard': '个人版 Standard', 'personal-pro': '个人版 Pro', 'team-standard': '团队版 标准席位', 'team-advanced': '团队版 高级席位', 'team-premium': '团队版 尊享席位', lite: '个人版 Lite', essential: '个人版 Essential', standard: '个人版 Standard', pro: '个人版 Pro' }
    // Own-property lookup: a gateway specCode named `constructor`/`toString` must not
    // return an inherited function as the label.
    if (typeof plan === 'string' && Object.hasOwn(map, plan)) return map[plan]
    if (typeof spec === 'string' && Object.hasOwn(map, spec)) return map[spec]
    return '未确认套餐'
  }

  // ---- Config updates -----------------------------------------
  const saveConfig = async (patch) => {
    const editor = ctx.get?.('configEditor')
    const entry = ctx.fiber?.entry
    if (!editor || typeof editor.edit !== 'function' || !entry) throw Object.assign(new Error('当前 DSH profile 不支持从面板保存配置（缺少 configEditor）'), { status: 400, code: 'CONFIG_UNAVAILABLE' })
    const clean = {}
    for (const [k, v] of Object.entries(patch && typeof patch === 'object' ? patch : {})) {
      if (!EDITABLE_CONFIG_KEYS.includes(k)) continue
      clean[k] = v
    }
    if (Object.keys(clean).length === 0) throw Object.assign(new Error('没有可保存的字段'), { status: 400, code: 'EMPTY_PATCH' })
    await editor.edit(entry, (current) => ({ ...(current && typeof current === 'object' ? current : {}), ...clean }))
    return { saved: true, reloading: true }
  }

  // ---- HTTP panel API -----------------------------------------
  const registerRoutes = (server) => {
    const handler = async (req, res) => {
      let sub = ''; let url = null
      try { url = new URL(req.url ?? '/', 'http://localhost'); sub = url.pathname.slice(ROUTE_PREFIX.length).replace(/^\/+/, '') } catch { /* keep empty */ }
      const respondError = (status, code, message) => json(res, status, { ok: false, error: { code, message } })
      try {
        if (req.method === 'GET' && (sub === '' || sub === 'status')) return json(res, 200, await buildStatus())
        if (req.method === 'POST' && sub === 'refresh') {
          const body = await readJsonBody(req)
          const scope = body?.scope ?? 'all'
          if (scope === 'all' || scope === 'models') await refreshCatalog({}).catch(() => {})
          if (config.consoleAuth && (scope === 'all' || scope === 'usage')) await Promise.allSettled([refreshTier(), refreshEquities()])
          if (scope === 'all' || scope === 'mcp') mcp.refresh?.()
          refreshState.lastRefreshAt = new Date().toISOString()
          const status = await buildStatus()
          const refreshFailed = []
          if (config.consoleAuth) { if (refreshState.tierError) refreshFailed.push('plan'); if (refreshState.equitiesError) refreshFailed.push('equities') }
          if (catalog.lastError) refreshFailed.push('models')
          return json(res, 200, { ...status, refreshFailed, refreshErrors: { plan: refreshState.tierError, equities: refreshState.equitiesError, models: catalog.lastError } })
        }
        if (req.method === 'POST' && sub === 'credentials') {
          const body = await readJsonBody(req)
          const id = String(body?.id ?? ''); const action = String(body?.action ?? 'set')
          let credentialResult
          if (action === 'remove') credentialResult = await unsetCredential(id)
          else credentialResult = await setCredential(id, body?.value)
          if (id === 'primary' || id === 'bailian-mcp') {
            if (id === 'bailian-mcp') mcp.rearm?.().catch(() => {})
            if (id === 'primary') refreshCatalog({}).catch(() => {})
          }
          return json(res, 200, { ...(await buildStatus()), credentialResult })
        }
        if (req.method === 'POST' && sub === 'config') {
          const body = await readJsonBody(req)
          const r = await saveConfig(body?.patch)
          return json(res, 200, { ok: true, ...r })
        }
        if (req.method === 'POST' && sub === 'models') {
          const body = await readJsonBody(req)
          let modelResult
          if (body?.action === 'reset') {
            modelResult = modelVisibility.reset()
          } else if (Array.isArray(body?.disabled)) {
            let known = []
            try { known = await adapter.listAllModels() } catch { known = [] }
            const knownIds = new Set(known.map((item) => item.id))
            const wanted = body.disabled.map((id) => String(id)).filter((id) => knownIds.has(id))
            modelResult = modelVisibility.setDisabled(wanted)
            if (!modelResult.ok) return respondError(500, 'MODEL_VISIBILITY_SAVE_FAILED', '模型启停状态保存失败')
          } else {
            const id = String(body?.id ?? '').trim()
            if (!id) return respondError(400, 'MODEL_ID_REQUIRED', '缺少模型 id')
            // 只允许操作当前目录/套餐里真实存在的模型，避免误写任意 id 到 models.json。
            let known = []
            try { known = await adapter.listAllModels() } catch { known = [] }
            if (!known.some((item) => item.id === id)) return respondError(404, 'MODEL_NOT_FOUND', `当前模型目录中没有模型 ${id}`)
            modelResult = modelVisibility.setEnabled(id, body?.enabled !== false)
            if (!modelResult.ok) return respondError(500, 'MODEL_VISIBILITY_SAVE_FAILED', '模型启停状态保存失败')
          }
          modelsChanged()
          return json(res, 200, { ...(await buildStatus()), modelResult })
        }
        if (req.method === 'POST' && sub === 'login') {
          // Console OAuth is an opt-in capability: consoleAuth defaults to false (it uses an undocumented CLI gateway).
          if (!config.consoleAuth) return json(res, 200, { ...(await buildStatus()), login: { ok: false, error: 'not-available', message: 'consoleAuth 默认关闭；请先在插件配置/面板策略中启用控制台额度查询' } })
          const r = await consoleAuth.start({ openBrowser: true })
          return json(res, r?.ok ? 200 : 502, { ...(await buildStatus()), login: r ?? { ok: false, error: 'unavailable' } })
        }
        if (req.method === 'POST' && sub === 'login/cancel') { consoleAuth.cancel?.('用户取消了授权'); return json(res, 200, await buildStatus()) }
        if (req.method === 'POST' && sub === 'logout') {
          const gen = ++quotaGen
          consoleAuth.logout?.()
          await budget.clearRemoteSnapshots()
          if (gen === quotaGen) refreshState.tierError = config.consoleAuth ? '已退出控制台授权' : '尚未启用控制台额度查询';
          mcp.refresh?.()
          return json(res, 200, await buildStatus())
        }
        if (req.method === 'POST' && sub === 'voice/start') {
          const body = await readJsonBody(req)
          const r = await startVoice(body)
          return json(res, 200, { ...(await buildStatus()), ...r, ok: r.ok })
        }
        if (req.method === 'POST' && sub === 'voice/stop') { stopVoice(); return json(res, 200, await buildStatus()) }
        if (req.method === 'POST' && sub === 'voice/status') { return json(res, 200, await realtimeStatus()) }
        return respondError(404, 'NOT_FOUND', 'not found')
      } catch (error) {
        const status = Number.isInteger(error?.status) ? error.status : 500
        return respondError(status, error?.code || 'INTERNAL_ERROR', error instanceof Error ? error.message : String(error))
      }
    }
    try {
      const off = server.register({ kind: 'prefix', path: ROUTE_PREFIX, auth: 'required', handler })
      return typeof off === 'function' ? off : () => { try { off?.dispose?.() } catch { /* ignore */ } }
    } catch (error) { logger?.warn?.(`${name}: 面板路由注册失败（${error instanceof Error ? error.message : String(error)}）`); return () => {} }
  }
  // ---- Skill provider & slash commands ------------------------
  if (typeof ctx.inject === 'function') {
    ctx.inject(['skills'], (skillsCtx) => {
      skillsCtx.effect(() => {
        const skills = skillsCtx.get?.('skills') ?? skillsCtx.skills
        if (!skills || typeof skills.registerProvider !== 'function') return () => {}
        const dir = path.join(pluginRoot(), 'skill')
        const readSkill = async (signal) => {
          const { readFile } = await import('node:fs/promises')
          const raw = await readFile(path.join(dir, 'SKILL.md'), { encoding: 'utf8', signal })
          const fm = /^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(raw)
          const front = fm ? fm[1] : ''
          const description = /^description:[ \t]*(.+)$/mu.exec(front)?.[1]?.trim() || '千问 Token Plan 媒体生成与选型知识'
          return { description, body: raw.slice(fm ? fm[0].length : 0).trim() }
        }
        const control = { invalidate() {} }
        const off = skills.registerProvider(() => ({
          name: 'qwen-token-plan-allin',
          async list(options) {
            let parsed
            try { parsed = await readSkill(options?.signal) } catch { control.invalidate?.(); return { candidates: [], complete: true } }
            return { candidates: [{ name: 'qwen-token-plan-media', description: parsed.description, invocation: { modelInvocable: true, userInvocable: true }, provider: 'qwen-token-plan-allin', source: 'bundled', rank: 600, resourceBase: { kind: 'directory', path: dir.split('\\').join('/') }, locator: path.join(dir, 'SKILL.md') }], complete: true }
          },
          async get(candidate, options) {
            const parsed = await readSkill(options?.signal)
            return { name: 'qwen-token-plan-media', description: parsed.description, invocation: { modelInvocable: true, userInvocable: true }, provider: 'qwen-token-plan-allin', source: 'bundled', resourceBase: { kind: 'directory', path: dir.split('\\').join('/') }, content: parsed.body }
          },
        }))
        return () => { try { if (typeof off === 'function') off(); else off?.dispose?.() } catch { /* best effort */ } }
      }, 'qwen-token-plan-allin: skill provider')
    })
    ctx.inject(['commands'], (cmdCtx) => {
      cmdCtx.effect(() => {
        const commands = cmdCtx.get?.('commands') ?? cmdCtx.commands
        if (!commands || typeof commands.register !== 'function') return () => {}
        const disposers = []
        const reg = (name, description, hint, handler) => {
          try {
            const off = commands.register({ name, description, ...(hint ? { input: { hint } } : {}), handler })
            if (typeof off === 'function') disposers.push(off)
          } catch (error) { logger?.warn?.(`${name}: 命令 /${name} 注册失败：${error instanceof Error ? error.message : String(error)}`) }
        }
        const text = (t) => ({ kind: 'success', text: t })
        const fmtCredits = (n) => Number.isFinite(Number(n))
          ? Number(n).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
          : '?'
        // 剩余百分比口径与官网「剩余量 (百分比)」一致：剩余 ÷ 总额，固定一位小数。
        const fmtRemainingPercent = (c) => {
          if (!c || !Number.isFinite(Number(c.total)) || Number(c.total) <= 0 || !Number.isFinite(Number(c.remaining))) return ''
          const pct = Math.max(0, Math.min(100, (Number(c.remaining) / Number(c.total)) * 100))
          return ` (${pct.toFixed(1)}%)`
        }
        reg('qwen-status', '查看千问 Token Plan 凭据、额度与当前策略（只读）', '', async () => {
          const s = await buildStatus({ light: true })
          const lines = [
            `千问 Token Plan 全能版 ${s.plugin.version}`,
            `- Provider: ${s.provider.id}（${s.provider.registered ? '已注册' : '观察模式'}，${s.provider.models} 个可见模型 / 共 ${s.provider.modelsAvailable ?? s.provider.models} 个，目录 ${s.provider.catalogSource}）`,
            `- Token Plan Key: ${s.credentials.tokenPlan.configured ? (s.credentials.tokenPlan.validPrefix ? '已配置' : '前缀不匹配') : '未配置'}（${s.credentials.tokenPlan.ref}）`,
            `- Harness 按量 Key: ${s.credentials.payg.configured ? '已配置' : '未配置'}（${s.credentials.payg.ref}）`,
            `- 套餐: ${s.tier.label}；Credits: ${s.tier.credits ? `剩余 ${fmtCredits(s.tier.credits.remaining)}${fmtRemainingPercent(s.tier.credits)} / ${fmtCredits(s.tier.credits.total)}（已用 ${fmtCredits(s.tier.credits.used)}）` : '无可信余额（以控制台为准）'}（来源 ${s.tier.source}）`,
            `- Harness 策略: ${s.policy.harnessPolicy}；MCP: ${s.mcp.enabled ? '已启用' : `未启用（${s.mcp.reason}）`}`,
            `- 额度来源: ${config.consoleAuth ? '控制台已授权' : '未启用控制台授权（本地估算/以控制台为准）'}`,
          ]
          return text(lines.join('\n'))
        })
        reg('qwen-doctor', '只读诊断千问 Token Plan 插件', '', async () => {
          const s = await buildStatus({ light: true })
          const lines = [...s.diagnostics.checks.map((c) => `${c.ok ? 'OK' : '!!'} ${c.label}: ${c.detail}`), ...s.diagnostics.warnings.map((w) => `警告: ${w}`), ...s.diagnostics.conflicts.map((c) => `冲突: ${c}`)]
          return text(lines.join('\n'))
        })
        reg('qwen-models', '列出当前套餐可见的千问 Token Plan 模型', '', async () => {
          const models = await adapter.listAllModels()
          const enabled = models.filter((m) => modelVisibility.isEnabled(m.id))
          const lines = models.map((m) => `- ${m.id}：${m.description || m.name}${modelVisibility.isEnabled(m.id) ? '' : '（已在插件面板关闭，不出现在选择列表）'}`)
          const header = `当前可见 ${enabled.length} / 共 ${models.length} 个模型（可在插件面板「模型目录」页开启/关闭）：`
          return text(models.length ? [header, ...lines].join('\n') : '没有可用模型（检查凭据与目录）')
        })
        reg('qwen-usage', '查看本周期用量/额度摘要（只读，不触发付费）', '', async () => {
          const s = await buildStatus({ light: true })
          const lines = [`周期起点: ${s.usage.periodAnchor ?? '未知'}（${s.usage.periodAnchorSource}）；本周期助手调用记录: ${s.usage.totalCalls}`, ...s.usage.equities.map((e) => `- ${e.label}: 剩余 ${e.remaining}/${e.total} ${e.unit || ''}（${e.source}）`)]
          return text(lines.join('\n'))
        })
        reg('qwen-voice', '启动/查看/停止千问实时语音（本机助手；start|stop|status）', '[start|stop|status]', async ({ rawInput }) => {
          const action = String(rawInput ?? '').trim().toLowerCase() || 'start'
          if (action === 'stop') { stopVoice(); return text('实时语音已停止。') }
          if (action === 'status') { const st = await realtimeStatus(); return text(`实时语音：${st.running ? '运行中' : '未运行'}；Python ${st.python ?? '未找到'}；依赖 ${Object.entries(st.deps).map(([k, v]) => `${k}=${v ? 'OK' : '缺'}`).join(', ')}${st.hint ? `；${st.hint}` : ''}`) }
          const r = await startVoice({})
          return r.ok ? text(`实时语音已启动（pid ${r.realtime.pid}）；请在终端/系统允许麦克风访问。`) : text(`无法启动实时语音：${r.realtime?.lastError || r.realtime?.hint || '请查看 /qwen-status'}`)
        })
        const guide = (tool, usage) => text(`请使用工具 ${tool}（由模型按工具调用发起）。${usage} 该命令本身不发起付费请求；Token Plan Credits 由 sk-sp- Key 扣除，Harness 权益由宿主路由。`)
        reg('qwen-image', '生图用法提示（不直接调用）', '', async () => guide('qwen_image_generate', '例如：生成一张 1024*1024 的图片；支持参考图、组图与清单 qwen_media_list。'))
        reg('qwen-video', '生视频用法提示（不直接调用）', '', async () => guide('qwen_video_generate', '例如：生成 5 秒 720P 视频；异步任务可用 task_id 续查，产物写入会话目录。'))
        reg('qwen-tts', '语音合成用法提示（不直接调用）', '', async () => guide('qwen_tts_synthesize', '将文本合成音频并保存到会话目录，需指定或使用默认音色。'))
        reg('qwen-asr', '语音识别用法提示（不直接调用）', '', async () => guide('qwen_asr_transcribe', '音频路径或 https URL，单次不超过 5 分钟。'))
        reg('qwen-media', '媒体选型与提示词知识（加载内置 skill 或给出提示）', '', async () => text('媒体生成请直接描述需求；内置 skill 名 qwen-token-plan-media 含模型选型、成本门槛与提示词公式。详细模型见 /qwen-models。'))
        return () => { for (const off of disposers.splice(0)) { try { if (typeof off === 'function') off(); else off?.dispose?.() } catch { /* best effort */ } } }
      }, 'qwen-token-plan-allin: commands')
    })
  }

  if (typeof ctx.inject === 'function') {
    ctx.inject(['webServer'], (webCtx) => {
      webCtx.effect(() => {
        const server = webCtx.get?.('webServer')
        if (!server || typeof server.register !== 'function') return () => {}
        return registerRoutes(server)
      }, 'qwen-token-plan-allin: routes')
    })
  } else if (ctx.get?.('webServer')) {
    ctx.effect(() => registerRoutes(ctx.get('webServer')), 'qwen-token-plan-allin: routes')
  }

  // ---- Initial refresh & timers -------------------------------
  const makeTimer = (fn, ms) => { const t = setInterval(fn, ms); t.unref?.(); return t }
  ctx.effect(() => {
    const catalogTimer = makeTimer(() => { if (!stopped.value) refreshCatalog({}).catch(() => {}) }, config.catalogRefreshMinutes * 60_000)
    // 套餐 Credits 与 Harness 权益额度共用同一个定时器/周期（默认 10 分钟）：
    // 两者同源同鉴权、在面板并排展示，同步回源才能保证刷新时刻与数据新鲜度一致。
    const quotaTimer = makeTimer(() => {
      if (stopped.value || !config.consoleAuth) return
      Promise.allSettled([refreshTier(), refreshEquities()]).catch(() => {})
    }, config.quotaRefreshMinutes * 60_000)
    const t = setTimeout(() => {
      if (stopped.value) return
      refreshCatalog({}).catch(() => {})
      if (config.consoleAuth) Promise.allSettled([refreshTier(), refreshEquities()]).catch(() => {})
    }, 2000); t.unref?.()
    return () => {
      stopped.value = true
      clearTimeout(t); clearInterval(catalogTimer); clearInterval(quotaTimer)
      lifetime.abort(); consoleAuth.dispose?.(); Promise.resolve(proxyFetch.close?.()).catch(() => {})
    }
  }, 'qwen-token-plan-allin: timers')

  logger?.info?.(`${name}: provider ${config.registerProvider ? providerId : '(observation only)'} → ${route.endpoint}；Harness MCP ${mcp.status().enabled ? 'enabled' : `disabled (${mcp.status().reason})`}；catalog probe auto-enabled=false`)
}

export default apply
