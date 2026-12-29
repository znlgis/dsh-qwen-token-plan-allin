/**
 * Repository release-readiness and CI contract guards.
 *
 * These checks encode the invariants verified during the cross-platform / packaging
 * audit so that a future edit cannot silently regress:
 *  - package metadata (engines.floor, repository URLs, files whitelist) stays honest;
 *  - every npm script / exported / packaged entry point actually exists;
 *  - the default test run reaches the new test files and never requires network or keys;
 *  - the CI workflow exercises the declared Node floor on Linux and runs the offline gates;
 *  - the source tree avoids runtime APIs newer than the declared Node >=20.10 floor.
 * Pure Node core, no network, no install, works on Windows/Linux/macOS.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { findForbiddenPackPaths, isForbiddenPackPath } from '../scripts/pack-guard.mjs'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'))
const read = (rel) => readFileSync(join(root, rel), 'utf8')

/** Normalize a version string like "20.10" or "20.10.0" into [major, minor, patch]. */
function parseVersion(text) {
  const match = /^(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(String(text ?? '').trim())
  return match ? [Number(match[1]), Number(match[2] ?? 0), Number(match[3] ?? 0)] : null
}
function cmp(a, b) {
  for (let i = 0; i < 3; i += 1) {
    if (a[i] !== b[i]) return a[i] - b[i]
  }
  return 0
}

test('package engines pin the Node >=20.10 floor and the DSH 0.4 line', () => {
  assert.equal(typeof manifest.engines, 'object')
  const range = String(manifest.engines.node ?? '')
  // The package uses JSON import attributes (Node >=20.10) and AbortSignal.any (>=20.3),
  // so a bare ">=20" would claim support for Node 20.0-20.9 that crashes at import time.
  const lower = /^>=\s*(\d+(?:\.\d+){0,2})$/.exec(range.trim())
  assert.ok(lower, 'engines.node should be a simple ">=X.Y" range so CI can pin its floor: ' + range)
  const want = parseVersion(lower[1])
  const floor = [20, 10, 0]
  assert.ok(cmp(want, floor) >= 0, 'engines.node ' + range + ' is below the 20.10 floor required by JSON import attributes')
  assert.match(String(manifest.engines.dsh ?? ''), /^>=0\.4\.0-rc\.1 <0\.5\.0-0$/)
})

test('repository, homepage and bugs URLs point at the real repository (no "all-in" typo)', () => {
  const slug = 'znlgis/dsh-qwen-token-plan-allin'
  const urls = [
    manifest.repository?.url,
    manifest.homepage,
    manifest.bugs?.url,
  ]
  for (const url of urls) {
    assert.equal(typeof url, 'string')
    assert.ok(url.includes('github.com/' + slug), 'URL must point at github.com/' + slug + ': ' + url)
    assert.equal(/all-in(?:\b|\.git|\/|$)/.test(url), false, 'URL must not use the old "all-in" spelling: ' + url)
  }
  assert.equal(manifest.repository?.type, 'git')
})

test('files whitelist ships runtime, docs, tests and scripts; package is publishable', () => {
  assert.equal(manifest.private, false)
  assert.equal(manifest.publishConfig?.access, 'public')
  for (const entry of ['index.js', 'client.js', 'cordis.patch.yml', 'lib/', 'src/', 'skill/', 'realtime/', 'locale/*.json', 'docs/', 'scripts/', 'test/', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md']) {
    assert.ok(manifest.files.includes(entry), 'package.json files must include ' + entry)
  }
  for (const pattern of manifest.files) {
    if (pattern.endsWith('/')) {
      assert.equal(existsSync(join(root, pattern.slice(0, -1))), true, 'packaged directory missing: ' + pattern)
    } else if (!pattern.includes('*')) {
      assert.equal(existsSync(join(root, pattern)), true, 'packaged file missing: ' + pattern)
    }
  }
  // The test runner entry points are installed into the tarball, so no shipped script may
  // invoke a file that is not shipped (npm run test / test:media / check / pack:verify).
  for (const shipped of ['scripts/test.mjs', 'scripts/media-test.mjs', 'scripts/check.mjs', 'scripts/voice-test.mjs', 'scripts/verify-pack.mjs', 'test/_isolate.mjs', 'docs/client-tests/run.mjs']) {
    assert.equal(existsSync(join(root, shipped)), true, 'shipped script/test missing on disk: ' + shipped)
  }
  for (const shipped of ['scripts/pack-guard.mjs']) {
    assert.equal(existsSync(join(root, shipped)), true, 'shipped script/test missing on disk: ' + shipped)
  }
})

test('every npm script and package export resolves to a repository file', () => {
  for (const [name, command] of Object.entries(manifest.scripts)) {
    assert.equal(typeof command, 'string')
    const m = /^node\s+(\S+)/.exec(command)
    if (m) {
      assert.equal(existsSync(join(root, m[1])), true, 'script "' + name + '" references missing file ' + m[1])
    }
  }
  assert.equal(existsSync(join(root, manifest.main)), true, 'main entry missing: ' + manifest.main)
  assert.equal(existsSync(join(root, manifest.icon)), true, 'icon missing: ' + manifest.icon)
  for (const [key, target] of Object.entries(manifest.exports ?? {})) {
    if (typeof target === 'string' && !target.includes('*')) {
      assert.equal(existsSync(join(root, target)), true, 'exports["' + key + '"] target missing: ' + target)
    }
  }
  for (const locale of ['en', 'zh']) {
    const target = manifest.exports['./locale/*.json'].replace('*', locale)
    assert.equal(existsSync(join(root, target)), true, 'exported locale missing: ' + target)
    JSON.parse(read(target))
  }
  assert.equal(manifest.scripts.test, 'node scripts/test.mjs')
  assert.equal(manifest.scripts['test:client'], 'node docs/client-tests/run.mjs')
  assert.ok(manifest.scripts.ci, 'package.json should expose an aggregate CI script')
})

test('the default test runner discovers new test/*.test.mjs files and check.mjs covers them', () => {
  const runner = read('scripts/test.mjs')
  const all = readdirSync(join(root, 'test')).filter((name) => name.endsWith('.test.mjs')).sort()
  // The runner builds its file list with readdirSync (resolved from the script's own
  // directory) so new files are included automatically and it works from any cwd; it
  // must never use shell glob expansion (fails under cmd.exe).
  assert.match(runner, /readdirSync\((?:join\(ROOT, 'test'\)|['"]test['"])\)/)
  assert.match(runner, /import\.meta\.url/)
  assert.equal(/\*\*\.test\.mjs['"]/.test(runner), false, 'test runner must not rely on shell/Node glob expansion')
  for (const name of ['repo-hardening.test.mjs', 'cross-platform-hardening.test.mjs']) {
    assert.ok(all.includes(name), 'runner would pick up ' + name)
  }
  const check = read('scripts/check.mjs')
  for (const dir of ["'index.js'", "'client.js'", "'lib'", "'src'", "'scripts'", "'test'", "'realtime'", "'docs/client-tests'"]) {
    assert.ok(check.includes(dir), 'check.mjs should syntax-check ' + dir)
  }
})

test('CI workflow covers the OS matrix, the 20.10 floor, and the offline gates', () => {
  const workflowPath = '.github/workflows/ci.yml'
  assert.equal(existsSync(join(root, workflowPath)), true, 'missing CI workflow: ' + workflowPath)
  const yaml = read(workflowPath)
  // Matrix: Ubuntu exercises the declared floor plus current LTS lines; Windows/macOS at least one line.
  assert.match(yaml, /ubuntu-latest/)
  assert.match(yaml, /windows-latest/)
  // macOS is pinned to the Intel image; `macos-latest` (arm64) runners are
  // frequently not acquired within 15 minutes and cancel the run before steps.
  assert.match(yaml, /macos-15-intel/)
  const osMatrix = yaml.match(/^\s*os:\s*\[([^\]]+)\]/m)?.[1] ?? ''
  assert.equal(osMatrix.includes('macos-latest'), false, 'macOS leg must not use the arm64 macos-latest pool')
  assert.match(yaml, /['"]?20\.10(?:\.0)?['"]?/, "CI must pin the declared Node 20.10 floor explicitly")
  assert.match(yaml, /node-version:/)
  // Gates: syntax, offline unit tests, DOM-free client tests, voice helper, tarball verification.
  assert.match(yaml, /npm run check/)
  assert.match(yaml, /npm test/)
  assert.match(yaml, /npm run test:client/)
  assert.match(yaml, /scripts\/voice-test\.mjs/)
  assert.match(yaml, /pack:verify|verify-pack\.mjs/)
  // No lockfile is committed (zero runtime dependencies), so CI must not require npm ci.
  assert.equal(yaml.includes('npm ci'), false, 'CI must not run npm ci: the repository has no lockfile')
  assert.equal(existsSync(join(root, 'package-lock.json')), false)
  // Least privilege and a job timeout keep the workflow safe/fast.
  assert.match(yaml, /permissions:\s*\n\s+contents:\s*read/)
  assert.match(yaml, /timeout-minutes:/)
  // macOS Intel runners can queue for 10+ minutes before the job starts, and the
  // job timeout includes that queue wait: keep at least 30 minutes of headroom.
  const timeout = Number(/timeout-minutes:\s*(\d+)/.exec(yaml)?.[1] ?? 0)
  assert.ok(timeout >= 30, 'CI job timeout should leave queue headroom for macOS Intel runners')
  // The workflow must never invoke live/paid probes or require real credentials.
  assert.equal(/scripts\/probe\.mjs/.test(yaml), false, 'CI must not run the live probe')
  assert.equal(/run:\s*npm\s+install/.test(yaml), false, 'CI does not need to install runtime dependencies')
})

test('runtime code does not use APIs newer than the declared Node >=20.10 floor', () => {
  const roots = ['index.js', 'client.js', 'lib', 'src', 'scripts', 'test', 'realtime', 'docs/client-tests']
  const files = []
  const walk = (abs, rel) => {
    for (const name of readdirSync(abs, { withFileTypes: true })) {
      const childAbs = join(abs, name.name)
      const childRel = rel ? rel + '/' + name.name : name.name
      if (name.isDirectory()) {
        if (name.name === 'node_modules' || name.name === '__pycache__') continue
        walk(childAbs, childRel)
      } else if (/\.(?:mjs|js|cjs)$/.test(name.name)) {
        files.push({ abs: childAbs, rel: childRel })
      }
    }
  }
  for (const entry of roots) {
    const abs = join(root, entry)
    if (!existsSync(abs)) continue
    try { walk(abs, entry) } catch { /* optional directory */ }
  }
  // Each pattern is an API that only exists after Node 20.10 (or never in Node 20):
  // fs.glob/globSync (22.0), path.matchesGlob (22.5), Array.fromAsync (22.0),
  // Object.groupBy / Map.groupBy (21.0), Promise.withResolvers (22.0),
  // RegExp.escape (24.0), Iterator helpers (22.0), import.meta.dirname/filename (20.11),
  // URL.parse (22.1), Array.prototype.toSorted/toReversed/toSpliced/with/findLast (20.0+ but
  // keep the list conservative: these are fine on 20.10; only later lines are banned).
  const banned = [
    ['fs.glob / globSync', /\bglobSync\s*\(|\bfs\.glob\s*\(/],
    ['path.matchesGlob', /\bmatchesGlob\s*\(/],
    ['Array.fromAsync', /\bArray\.fromAsync\s*\(/],
    ['Object.groupBy / Map.groupBy', /\b(?:Object|Map)\.groupBy\s*\(/],
    ['Promise.withResolvers', /\bPromise\.withResolvers\s*\(/],
    ['RegExp.escape', /\bRegExp\.escape\s*\(/],
    ['import.meta.dirname/filename', /import\.meta\.(?:dirname|filename)\b/],
    ['URL.parse', /\bURL\.parse\s*\(/],
    ['Iterator helpers', /\bIterator\.(?:from|map|filter|take|drop|toArray)\s*\(/],
  ]
  const findings = []
  for (const file of files) {
    // This guard file itself mentions the banned API names in its pattern table
    // and comments; the other test files are scanned to keep the release gate honest
    // for the shipped runtime/tests without self-flagging.
    if (file.rel === 'test/repo-hardening.test.mjs') continue
    const source = readFileSync(file.abs, 'utf8')
    for (const [label, pattern] of banned) {
      if (pattern.test(source)) findings.push(file.rel + ': ' + label)
    }
  }
  assert.deepEqual(findings, [], 'APIs newer than Node 20.10 found:\n' + findings.join('\n'))
})

test('release-facing metadata files exist and are not accidentally packaged', () => {
  for (const required of ['LICENSE', 'LICENSE.image-generate', 'LICENSE.qwen-token-plan-full', 'THIRD_PARTY_NOTICES.md', 'README.md', 'icon.svg', 'cordis.patch.yml', '.github/workflows/ci.yml']) {
    assert.equal(existsSync(join(root, required)), true, 'missing repository file: ' + required)
  }
  // Private/local artifacts must stay out of the tarball whitelist.
  for (const forbidden of ['node_modules', '.git', 'pack-dryrun.json', 'coverage']) {
    assert.equal(manifest.files.includes(forbidden), false, 'package.json files must not list ' + forbidden)
  }
  // The pack guard must cover Python bytecode caches and OS metadata, which `files`
  // directory entries could otherwise sweep into the tarball.
  assert.equal(isForbiddenPackPath('realtime/__pycache__/qwen_realtime_voice.cpython-312.pyc'), true)
  assert.equal(isForbiddenPackPath('realtime/qwen_realtime_voice.py'), false)
  assert.equal(isForbiddenPackPath('docs/.DS_Store'), true)
  assert.equal(isForbiddenPackPath('docs/DETAIL.md'), false)
  assert.deepEqual(findForbiddenPackPaths(['realtime/__pycache__/a.pyc', 'lib/app.js']), ['realtime/__pycache__/a.pyc'])
  const gitignore = read('.gitignore').replace(/\r\n/g, '\n')
  for (const line of ['node_modules/', '*.tgz', '__pycache__/', 'coverage/']) {
    assert.ok(gitignore.includes(line), '.gitignore should ignore ' + line)
  }
  // The bundle entry only re-exports the composition root; no default export shadows metadata.
  const entry = read('index.js')
  assert.match(entry, /export\s*\{[^}]*\bapply\b[^}]*\}\s*from\s*['"]\.\/lib\/app\.js['"]/)
  assert.equal(/export\s+default\b/.test(entry), false, 'index.js must not add a default export')
})

test('the live probe validates --json before touching credentials and never prints key fragments', () => {
  const probe = read('scripts/probe.mjs')
  // No partial key masks in console output or the report; only ref + prefix flags.
  assert.equal(/mask\(/.test(probe), false, 'probe must not mask/print key material')
  assert.match(probe, /prefixOk/)
  const res = spawnSync(process.execPath, [join(root, 'scripts', 'probe.mjs'), '--json', '--paid'], { cwd: root, encoding: 'utf8', timeout: 15_000, windowsHide: true })
  assert.equal(res.status, 2, 'a missing --json value must be rejected: ' + (res.stderr || res.stdout || '').slice(0, 200))
  assert.match(res.stderr || '', /--json requires/)
  assert.equal(existsSync(join(root, '--paid')), false, 'a flag must never become the report file name')
})

test('npm pack --dry-run (via verify-pack) succeeds and includes the shipped tests', { timeout: 60_000 }, async () => {
  const { spawnSync } = await import('node:child_process')
  const candidates = [
    process.env.npm_execpath,
    join(dirname(process.execPath), 'node_modules', 'npm', 'bin', 'npm-cli.js'),
    join(dirname(process.execPath), '..', 'lib', 'node_modules', 'npm', 'bin', 'npm-cli.js'),
  ].filter(Boolean)
  const npmCli = candidates.find((candidate) => existsSync(candidate))
  assert.ok(npmCli, 'npm CLI not found next to node; cannot verify pack contents')
  const args = [npmCli, 'pack', '--dry-run', '--json', '--silent']
  const res = spawnSync(process.execPath, args, { cwd: root, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, windowsHide: true, timeout: 45_000 })
  assert.equal(res.status, 0, 'npm pack --dry-run failed: ' + (res.stderr || res.stdout || String(res.error || '')).slice(0, 800))
  const report = JSON.parse(res.stdout)
  const entry = Array.isArray(report) ? report[0] : report
  const packed = new Set((entry.files ?? []).map((file) => file.path))
  assert.equal(entry.name, manifest.name)
  assert.equal(entry.version, manifest.version)
  for (const required of [
    'package.json', 'index.js', 'client.js', 'cordis.patch.yml', 'icon.svg', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md',
    'locale/en.json', 'locale/zh.json', 'skill/SKILL.md', 'realtime/qwen_realtime_voice.py', 'realtime/README.md',
    'scripts/test.mjs', 'scripts/check.mjs', 'scripts/verify-pack.mjs',
    'test/_isolate.mjs', 'test/repo-hardening.test.mjs', 'test/cross-platform-hardening.test.mjs',
    'docs/client-tests/run.mjs', 'docs/DETAIL.md',
  ]) {
    assert.ok(packed.has(required), 'tarball is missing ' + required)
  }
  const forbidden = findForbiddenPackPaths(packed)
  assert.deepEqual(forbidden, [], 'tarball would ship local/secret-shaped files: ' + forbidden.join(', '))
  assert.equal(packed.size > 110, true, 'tarball unexpectedly small (' + packed.size + ' files)')
})
