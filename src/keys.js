/**
 * Token Plan key resolution for the media tools: injectable Host resolver first,
 * then the DSH credential store, then the launch environment. The value never
 * appears in an error message, a manifest or a log line.
 *
 * @module dsh-qwen-token-plan-allin/media-keys
 */

import { TOKEN_PLAN_KEY_PREFIX } from './config.js'
import { QwenImageError } from './errors.js'
import { resolveApiKey } from './http.js'
import { isNonBlankString } from './util.js'

/** The missing-key error shared by all media tools. */
export function missingKeyError(apiKeyEnv) {
  return new QwenImageError(
    'no Qwen Token Plan API key: store it as the credential "' + apiKeyEnv + '" '
      + '(Settings > Models and credentials, or the credentials file) or export ' + apiKeyEnv + ' before launching DSH',
    'QWEN_IMAGE_NO_API_KEY',
  )
}

/**
 * Enforce the sk-sp- prefix. A sk-ws-/sk- key is a pay-as-you-go Harness key:
 * sending it to the Credits endpoints is a billing mistake, so it is refused here
 * with a message that says where it belongs and never echoes the value.
 */
export function assertTokenPlanKey(value, apiKeyEnv) {
  const key = typeof value === 'string' ? value.trim() : ''
  if (key === '') throw missingKeyError(apiKeyEnv)
  if (!key.startsWith(TOKEN_PLAN_KEY_PREFIX)) {
    const looksPayg = key.startsWith('sk-ws-') || key.startsWith('sk-')
    throw new QwenImageError(
      'the API key resolved for "' + apiKeyEnv + '" does not start with "' + TOKEN_PLAN_KEY_PREFIX + '": '
        + 'image, video, TTS and ASR tools only accept a Token Plan subscription key (sk-sp-).'
        + (looksPayg
          ? ' This looks like a pay-as-you-go / Harness key (sk-ws- or sk-): configure it as the Harness credential instead, not as the Token Plan key.'
          : '')
        + ' The key value was not printed or stored.',
      'QWEN_API_KEY_WRONG_TYPE',
    )
  }
  return key
}
 
 /** The error raised when the user switched the Credits channel off (pauseCredits) in the panel. */
 export function creditsPausedError() {
  return new QwenImageError(
    '千问 Token Plan 的 Credits 通道已暂停（设置中的 pauseCredits）。请在插件面板「预算与策略」里关闭「暂停 Credits 通道」后重试；本次未发出任何请求，也未产生费用。',
    'QWEN_CREDITS_PAUSED',
  )
 }

/**
 * Resolve the Credits key for one media call. A Host-injected `deps.resolveKey`
 * replaces the credential-store lookup (useful for proxied transports); its
 * result still goes through the same sk-sp- check so a wrong key type can never
 * reach a Credits endpoint.
 */
export async function resolveCreditsKey(ctx, config, deps) {
  // pauseCredits：Credits 通道已暂停时在解析 Key 之前就拒绝（不发请求、不扣费）。
  if (deps !== null && typeof deps === 'object' && deps.pauseCredits === true) throw creditsPausedError()
  let value
  if (deps !== null && typeof deps === 'object' && typeof deps.resolveKey === 'function') {
    try {
      value = await deps.resolveKey(config.apiKeyEnv, ctx)
    } catch (error) {
      // The Host resolver may word a missing credential its own way (lib/apikey.js
      // throws MISSING_CREDENTIAL); map that to the shared missing-key error and
      // keep other coded failures intact.
      if (error instanceof Error && error.code === 'MISSING_CREDENTIAL') throw missingKeyError(config.apiKeyEnv)
      if (error instanceof Error && typeof error.code === 'string') throw error
      throw new QwenImageError(
        'resolving the credential "' + config.apiKeyEnv + '" failed: ' + (error?.message ?? String(error)),
        'QWEN_IMAGE_NO_API_KEY',
      )
    }
    if (value !== null && typeof value === 'object') value = value.value ?? value.key
    if (!isNonBlankString(value)) throw missingKeyError(config.apiKeyEnv)
    return assertTokenPlanKey(value, config.apiKeyEnv)
  }
  const resolved = await resolveApiKey(ctx, config.apiKeyEnv)
  return assertTokenPlanKey(resolved, config.apiKeyEnv)
}
