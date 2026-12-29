/**
 * Small, dependency-free helpers shared by every other module.
 *
 * @module dsh-qwen-token-plan-allin/media-util
 */



/** Whether a value is a non-blank string. */
export function isNonBlankString(value) {
  return typeof value === 'string' && value.trim() !== ''
}

/** A bounded, single-line rendering of one remote source for a message. */
export function shortSource(source) {
  const text = String(source ?? '')
  return text.length <= 120 ? text : text.slice(0, 117) + '...'
}

/** The file-name part of a path, whatever the platform separator. */
export function baseNameOf(path) {
  const separator = String.fromCharCode(92)
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf(separator))
  return cut === -1 ? path : path.slice(cut + 1)
}

/** Timestamp fragment shared by one batch so its files sort together. */
export function stamp(date = new Date()) {
  const pad = (value) => String(value).padStart(2, '0')
  return `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}_${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
}

/** Combine the caller's cancellation with the request budget. */
export function combineSignals(caller, timeout) {
  if (caller === undefined) return timeout
  if (typeof AbortSignal.any === 'function') return AbortSignal.any([caller, timeout])
  const controller = new AbortController()
  const abort = () => controller.abort()
  if (caller.aborted || timeout.aborted) {
    controller.abort()
    return controller.signal
  }
  caller.addEventListener('abort', abort, { once: true })
  timeout.addEventListener('abort', abort, { once: true })
  return controller.signal
}

/** Combine the caller's cancellation with one request budget. */
export function requestSignal(exec, budgetMs) {
  return combineSignals(exec.signal, AbortSignal.timeout(budgetMs))
}

/** Sleep for a poll interval while honouring cancellation. */
export function sleep(ms, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new Error('aborted'))
      return
    }
    const onAbort = () => {
      clearTimeout(timer)
      reject(signal.reason ?? new Error('aborted'))
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    signal?.addEventListener('abort', onAbort, { once: true })
  })
}

/** Whether an error means "the caller stopped waiting", not "the request failed". */
export function isAbortError(error) {
  return error?.name === 'AbortError' || error?.name === 'TimeoutError'
}

/** Whether an IPv4 literal is this host, a private network or otherwise non-public. */
function isPrivateIpv4(host) {
  const parts = host.split('.')
  if (parts.length !== 4) return false
  const octets = parts.map((part) => Number(part))
  if (octets.some((value) => !Number.isInteger(value) || value < 0 || value > 255)) return false
  const [a, b, c] = octets
  if (a === 0 || a === 10 || a === 127 || a >= 224) return true
  if (a === 169 && b === 254) return true
  if (a === 172 && b >= 16 && b <= 31) return true
  if (a === 192 && b === 168) return true
  if (a === 100 && b >= 64 && b <= 127) return true
  if (a === 192 && b === 0 && c === 0) return true
  if (a === 198 && (b === 18 || b === 19)) return true
  return false
}

/**
 * Whether a hostname literal names this machine or a private network. Only
 * literals are checked (no DNS lookup), so a downloaded result URL cannot point
 * fetch at loopback or LAN services; public hostnames stay the caller's risk.
 */
export function isPrivateHostLiteral(hostname) {
  let host = String(hostname ?? '').trim().toLowerCase()
  if (host.startsWith('[') && host.endsWith(']')) host = host.slice(1, -1)
  if (host === '') return true
  if (host === 'localhost' || host === 'localhost.' || host.endsWith('.localhost') || host.endsWith('.localhost.')) return true
  if (!host.includes(':')) return isPrivateIpv4(host)
  if (host === '::1' || host === '::') return true
  // fc00::/7 unique-local and fe80::/10 link-local ranges.
  if (/^f[cd][0-9a-f]{2}:/u.test(host) || /^fe[89ab][0-9a-f]:/u.test(host)) return true
  // IPv4-mapped IPv6 (::ffff:a.b.c.d) and URL-normalized hex form (::ffff:7f00:1).
  if (host.startsWith('::ffff:')) {
    const tail = host.slice(7)
    if (tail.includes('.')) return isPrivateIpv4(tail)
    const groups = tail.split(':')
    if (groups.length === 2 && groups.every((group) => /^[0-9a-f]{1,4}$/u.test(group))) {
      const hi = Number.parseInt(groups[0], 16)
      const lo = Number.parseInt(groups[1], 16)
      return isPrivateIpv4([hi >> 8, hi & 0xff, lo >> 8, lo & 0xff].join('.'))
    }
  }
  return false
}

/** Map with a concurrency cap, preserving order and collecting each outcome. */
export async function mapSettled(items, limit, run) {
  const outcomes = new Array(items.length)
  let next = 0
  const worker = async () => {
    for (;;) {
      const index = next
      next += 1
      if (index >= items.length) return
      try {
        outcomes[index] = { status: 'fulfilled', value: await run(items[index], index) }
      } catch (error) {
        outcomes[index] = { status: 'rejected', reason: error }
      }
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker))
  return outcomes
}
