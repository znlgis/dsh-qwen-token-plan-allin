#!/usr/bin/env node
/** Run all offline tests (core + media baseline). Never reaches the network. */
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const media = new Set([
  'config.test.mjs','deadline.test.mjs','errors.test.mjs','http.test.mjs','image-tool.test.mjs','ledger.test.mjs','list.test.mjs','manifest.test.mjs','media.test.mjs','offline.test.mjs','properties.test.mjs','retry.test.mjs','util.test.mjs','video-args.test.mjs','video-tool.test.mjs','workspace.test.mjs',
  // Media-layer tests added with the TTS/ASR/channel/unified-list work.
  'asr-tool.test.mjs','audio.test.mjs','channel.test.mjs','media-config.test.mjs','media-integration.test.mjs','media-list.test.mjs','tts-tool.test.mjs',
])
const all = readdirSync(join(ROOT, 'test')).filter((n) => n.endsWith('.test.mjs')).sort()
const core = all.filter((n) => !media.has(n))
let failed = 0
const run = (files, label) => {
  if (files.length === 0) { console.log(`${label}: no tests`); return }
  console.log(`\n== ${label}: ${files.length} file(s) ==`)
  // Run test files one at a time: several suites assert wall-clock bounds and write
  // shared temp ledgers, so parallel workers add flakiness on small CI runners.
  try {
    execFileSync(process.execPath, ['--test', '--test-concurrency=1', ...files.map((f) => join(ROOT, 'test', f))], {
      cwd: ROOT,
      stdio: 'inherit',
      timeout: 300_000,
    })
  } catch { failed = 1 }
}
run(core, 'core')
const mediaFiles = all.filter((n) => media.has(n))
run(mediaFiles, 'media')
process.exit(failed)
