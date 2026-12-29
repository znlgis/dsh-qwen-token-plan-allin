#!/usr/bin/env node
/**
 * Verify the published tarball contents without writing one.
 *
 * Runs `npm pack --dry-run --json` and asserts that the runtime, client, locales,
 * docs, license files and the test scripts used by `npm test` are all packaged,
 * and that no local-only or secret-shaped files sneak in.
 */
import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findForbiddenPackPaths } from './pack-guard.mjs'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'))

let report
try {
  // Prefer running npm's own JS entry point with the current Node so Windows does
  // not hit EINVAL while spawning npm.cmd (Node >=20 refuses .cmd without a shell).
  const candidates = [
    process.env.npm_execpath,
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter(Boolean)
  const npmCli = candidates.find((candidate) => existsSync(candidate))
  const command = npmCli ? process.execPath : (process.platform === 'win32' ? 'npm.cmd' : 'npm')
  const args = npmCli ? [npmCli, 'pack', '--dry-run', '--json', '--silent'] : ['pack', '--dry-run', '--json', '--silent']
  const out = execFileSync(command, args, {
    cwd: ROOT,
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
    windowsHide: true,
    shell: !npmCli && process.platform === 'win32',
  })
  report = JSON.parse(out)
} catch (error) {
  console.error('pack: could not run npm pack --dry-run --json:', error.message)
  process.exit(1)
}

const entry = Array.isArray(report) ? report[0] : report
if (!Array.isArray(entry?.files) || entry.files.length === 0) {
  console.error('pack: npm pack --dry-run returned no file list')
  process.exit(1)
}
const packed = new Set(entry.files.map((file) => file.path))

const required = [
  'package.json',
  'index.js',
  'client.js',
  'cordis.patch.yml',
  'icon.svg',
  'README.md',
  'LICENSE',
  'THIRD_PARTY_NOTICES.md',
  'locale/en.json',
  'locale/zh.json',
  'skill/SKILL.md',
  'realtime/qwen_realtime_voice.py',
  'realtime/README.md',
  'docs/DETAIL.md',
  'scripts/check.mjs',
  'scripts/test.mjs',
  'scripts/media-test.mjs',
  'scripts/voice-test.mjs',
  'scripts/verify-pack.mjs',
  'test/core-app.test.mjs',
  'lib/app.js',
  'lib/budget.js',
  'src/register.js',
]
const missing = required.filter((path) => !packed.has(path))
if (missing.length) {
  console.error('pack: missing required files:\n  ' + missing.join('\n  '))
  process.exit(1)
}

const forbidden = findForbiddenPackPaths(packed)
if (forbidden.length) {
  console.error('pack: forbidden files would be published:\n  ' + forbidden.join('\n  '))
  process.exit(1)
}

const expectedName = manifest.name
if (entry?.name !== expectedName || entry?.version !== manifest.version) {
  console.error(`pack: manifest drift (packed ${entry?.name}@${entry?.version}, expected ${expectedName}@${manifest.version})`)
  process.exit(1)
}

console.log(`pack: ${packed.size} files ok (${expectedName}@${manifest.version}, ${entry.size} bytes tarball)`)
