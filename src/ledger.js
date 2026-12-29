/**
 * The pending-task ledger: a submitted render is billed immediately, so its task
 * id is written before the first poll and only dropped once the file is on disk.
 * Updates are serialized per directory and are advisory — bookkeeping must never
 * fail a request that already spent quota.
 *
 * @module dsh-qwen-token-plan-allin/media-ledger
 */

import { readFile, rename, rm, writeFile } from 'node:fs/promises'
import { join, resolve as resolvePath } from 'node:path'
import { PENDING_TASKS_FILE } from './config.js'

// Task ids come from model arguments or upstream responses. Keys such as `__proto__`
// must never mutate a plain object's prototype (the write would be silently lost or
// corrupt lookups), so only ordinary own keys are stored.
const RESERVED_TASK_KEYS = new Set(['__proto__', 'constructor', 'prototype'])
const isSafeTaskId = (taskId) => typeof taskId === 'string' && taskId !== '' && !RESERVED_TASK_KEYS.has(taskId)

/** Per-directory promise chains that serialize ledger read-modify-write. */
export const ledgerLocks = new Map()

/**
 * Serialize one ledger update per output directory. Two concurrent video calls
 * would otherwise both read the old file and the later write would drop the
 * other call's task id — the id of a render that was already billed.
 */
export function withLedgerLock(directory, run) {
  const key = resolvePath(directory)
  const previous = ledgerLocks.get(key) ?? Promise.resolve()
  const result = previous.then(run, run)
  const settled = result.catch(() => {})
  ledgerLocks.set(key, settled)
  return result.finally(() => {
    if (ledgerLocks.get(key) === settled) ledgerLocks.delete(key)
  })
}

/**
 * Read the pending-task ledger. A missing file reads as an empty ledger: a
 * request that already cost quota must never be blocked by bookkeeping. A
 * corrupt file is moved aside first, so the next update cannot silently erase
 * the only trace of task ids that may still be rendering.
 */
export async function readPendingTasks(directory) {
  const file = join(directory, PENDING_TASKS_FILE)
  try {
    const parsed = JSON.parse(await readFile(file, 'utf8'))
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) return {}
    const safe = {}
    for (const [key, value] of Object.entries(parsed)) {
      if (isSafeTaskId(key)) safe[key] = value
    }
    return safe
  } catch (error) {
    if (error?.code !== 'ENOENT') {
      // Best effort: the ledger is unreadable either way, and the copy exists
      // only so the next update cannot erase the trace of a billed task.
      try {
        await rename(file, file + '.corrupt-' + Date.now())
      } catch {
        // Nothing else to do; the caller still gets an empty ledger.
      }
    }
    return {}
  }
}

/** Persist the pending-task ledger, dropping the file when nothing is pending. */
export async function writePendingTasks(directory, tasks) {
  const file = join(directory, PENDING_TASKS_FILE)
  if (Object.keys(tasks).length === 0) {
    await rm(file, { force: true })
    return
  }
  // Write beside the ledger and rename over it: a process killed mid-write must
  // never leave a truncated ledger that the next update would overwrite with a
  // single task, losing every other task id.
  const temporary = file + '.' + process.pid + '-' + Date.now() + '.tmp'
  // The ledger can contain prompts and local paths; keep it private to this user.
  await writeFile(temporary, JSON.stringify(tasks, null, 2) + '\n', { mode: 0o600 })
  try {
    await rename(temporary, file)
  } catch (error) {
    // Best effort: the write already failed, and the temporary name is throwaway.
    try {
      await rm(temporary, { force: true })
    } catch {
      // The original failure is the one that matters.
    }
    throw error
  }
}

/**
 * Apply one advisory change to the pending-task ledger under the directory lock.
 * Bookkeeping must never fail a request that already spent quota, so every
 * failure is swallowed; `change` returns false to skip an unchanged write.
 */
async function updatePendingTasks(directory, change) {
  try {
    await withLedgerLock(directory, async () => {
      const tasks = await readPendingTasks(directory)
      if (change(tasks) === false) return
      await writePendingTasks(directory, tasks)
    })
  } catch {
    // Advisory only: never fail a request that already spent quota.
  }
}

/** Record one submitted task so a later call can resume it after a crash. */
export async function rememberPendingTask(directory, taskId, record) {
  if (!isSafeTaskId(taskId)) return
  await updatePendingTasks(directory, (tasks) => {
    Object.defineProperty(tasks, taskId, { value: record, enumerable: true, writable: true, configurable: true })
  })
}

/** Drop one task from the ledger once its file is on disk. */
export async function forgetPendingTask(directory, taskId) {
  if (!isSafeTaskId(taskId)) return
  await updatePendingTasks(directory, (tasks) => {
    if (!Object.hasOwn(tasks, taskId)) return false
    delete tasks[taskId]
  })
}
