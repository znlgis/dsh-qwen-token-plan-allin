/**
 * Billing-channel routing for the media tools.
 *
 * Every tool accepts `channel: auto | credits | harness`. `credits` always uses
 * the Token Plan subscription key (sk-sp-). `harness` delegates to the Host's
 * Harness adapter via `deps.callHarness(key, args, exec)` and is only available
 * when the Host says so through `deps.harnessAvailable(key, args)` (or its
 * `deps.canHarness` alias) AND provides the adapter. `auto` prefers Harness only
 * when the Host reports it available, and otherwise falls back to Credits — the
 * fallback is always reported in the result so the caller can see which ledger
 * was charged.
 *
 * The tools never fall back from a chosen Harness call to a paid Credits call:
 * a Harness failure is surfaced, not re-billed. The Host owns the free-only /
 * overage policy inside `harnessAvailable`; the plugin never second-guesses it.
 *
 * @module dsh-qwen-token-plan-allin/media-channel
 */

import { CHANNEL_VALUES } from './config.js'
import { ImageArgsError, QwenImageError } from './errors.js'

/** Validate a tool's `channel` argument, defaulting to `auto`. */
export function parseChannel(value) {
  if (value === undefined || value === null || value === '') return 'auto'
  if (typeof value !== 'string') throw new ImageArgsError('channel must be one of ' + CHANNEL_VALUES.join(', '))
  const normalized = value.trim().toLowerCase()
  if (!CHANNEL_VALUES.includes(normalized)) {
    throw new ImageArgsError('channel "' + value + '" must be one of ' + CHANNEL_VALUES.join(', '))
  }
  return normalized
}

/**
 * Whether the Host says Harness can serve this capability. Requires both an
 * adapter (`callHarness`) and an explicit truthy answer from `harnessAvailable`
 * or `canHarness`; a missing dependency, a throw, or a non-boolean answer is
 * treated as unavailable so `auto` stays on Credits.
 */
export async function harnessAvailable(deps, key, args) {
  if (deps === null || typeof deps !== 'object') return false
  if (typeof deps.callHarness !== 'function') return false
  const probe = typeof deps.harnessAvailable === 'function'
    ? deps.harnessAvailable
    : typeof deps.canHarness === 'function'
      ? deps.canHarness
      : undefined
  if (probe === undefined) return false
  let answer
  try {
    answer = await probe(key, args)
  } catch {
    return false
  }
  if (answer === true) return true
  if (answer !== null && typeof answer === 'object' && !Array.isArray(answer) && answer.available === true) return true
  return false
}

/**
 * Ask the Host why Harness is unavailable for one call. Returns undefined when
 * the probe has no opinion (missing dependency, throw, or a plain boolean); a
 * non-empty string reason from an `{ available: false, reason }` answer is kept
 * so `billing.reason` can tell equity exhaustion apart from a missing adapter.
 */
async function harnessUnavailableReason(deps, key, args) {
  if (deps === null || typeof deps !== 'object') return undefined
  if (typeof deps.callHarness !== 'function') return undefined
  const probe = typeof deps.harnessAvailable === 'function'
    ? deps.harnessAvailable
    : typeof deps.canHarness === 'function'
      ? deps.canHarness
      : undefined
  if (probe === undefined) return undefined
  let answer
  try {
    answer = await probe(key, args)
  } catch {
    return undefined
  }
  if (answer !== null && typeof answer === 'object' && !Array.isArray(answer) && typeof answer.reason === 'string' && answer.reason.trim() !== '') {
    return answer.reason.trim()
  }
  return undefined
}

/**
 * Decide which ledger one call uses. `allowHarness` lets a capability opt out of
 * `auto` Harness even when the Host reports it available (ASR local files, which
 * the Harness benefit only accepts as public URLs); an explicit `harness` choice
 * still delegates so the Host can accept or reject it.
 *
 * @returns {{ channel: 'credits'|'harness', requested: string, harnessAvailable: boolean, fallback: boolean, reason?: string }}
 */
export async function resolveChannel(options) {
  const { requested, deps, key, args, allowHarness = true } = options
  const available = await harnessAvailable(deps, key, args)
  if (requested === 'credits') return { channel: 'credits', requested, harnessAvailable: available, fallback: false }
  if (requested === 'harness') {
    if (!available) {
      const unavailableReason = await harnessUnavailableReason(deps, key, args)
      throw new QwenImageError(
        'channel "harness" was requested for ' + key + ', but the Host has not provided an available Harness adapter for it; '
          + (unavailableReason === undefined ? '' : '(' + unavailableReason + ') ')
          + 'use channel "credits" (or "auto") to run on Token Plan Credits. No request was sent and nothing was charged.',
        'QWEN_HARNESS_UNAVAILABLE',
      )
    }
    return { channel: 'harness', requested, harnessAvailable: true, fallback: false }
  }
  if (available && allowHarness) return { channel: 'harness', requested, harnessAvailable: true, fallback: false }
  const unavailableReason = available ? undefined : await harnessUnavailableReason(deps, key, args)
  return {
    channel: 'credits',
    requested,
    harnessAvailable: available,
    fallback: true,
    reason: available && !allowHarness ? 'local-file-requires-credits' : (unavailableReason ?? 'harness-unavailable'),
  }
}

/** The `billing` object attached to every media tool result. */
export function billingOf(selection) {
  const billing = {
    channel: selection.channel,
    requested: selection.requested,
    harnessAvailable: selection.harnessAvailable,
    fallback: selection.fallback === true,
  }
  if (selection.reason !== undefined) billing.reason = selection.reason
  return billing
}

/**
 * Run one call through the Host's Harness adapter and tag its result with the
 * channel that served it. A Host error is rethrown unchanged (no Credits retry).
 * The adapter's result should match the tool's own output shape; `channel` and
 * `billing` are always stamped by the tool so the ledger is explicit.
 */
export async function delegateHarness(deps, key, args, exec, selection) {
  let raw
  try {
    raw = await deps.callHarness(key, args, exec)
  } catch (error) {
    if (error instanceof Error) throw error
    throw new QwenImageError('the Harness adapter for ' + key + ' failed: ' + String(error), 'QWEN_HARNESS_FAILED')
  }
  const billing = billingOf({
    channel: 'harness',
    requested: selection?.requested ?? 'harness',
    harnessAvailable: true,
    fallback: false,
  })
  if (raw !== null && typeof raw === 'object' && !Array.isArray(raw)) return { ...raw, channel: 'harness', billing }
  return { result: raw, channel: 'harness', billing }
}
