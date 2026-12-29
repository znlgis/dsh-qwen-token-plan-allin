/**
 * Shared publishable-tarball path guard used by verify-pack and the repository tests.
 * Local build/test droppings (Python bytecode caches, OS metadata, env files, keys)
 * must never be included by the npm `files` whitelist.
 */
export const FORBIDDEN_PACK_PATTERNS = Object.freeze([
  /(^|\/)(node_modules|\.git|coverage|\.tmp|__pycache__|\.pytest_cache|\.venv|venv)(\/|$)/,
  /(^|\/)(\.DS_Store|Thumbs\.db)$/,
  /(^|\/)\.env(?:\.|$)/,
  /\.(tgz|log|pem|key|p12|pfx|pyc|pyo)$/i,
])

/** Normalize separators and report whether a packed path is forbidden. */
export function isForbiddenPackPath(filePath) {
  const normalized = String(filePath ?? '').replace(/\\/g, '/')
  return FORBIDDEN_PACK_PATTERNS.some((pattern) => pattern.test(normalized))
}

/** Return every forbidden path in a list of packed file names. */
export function findForbiddenPackPaths(paths) {
  return [...paths].filter((filePath) => isForbiddenPackPath(filePath))
}
