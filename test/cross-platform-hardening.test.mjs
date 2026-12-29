/**
 * Cross-platform invariants for the plugin and its offline test suite.
 *
 * Covers the behaviours that differ between Windows, Linux and macOS CI runners:
 *  - temp directories and paths containing spaces / non-ASCII / CJK characters;
 *  - path containment (sibling-prefix and traversal) and symlink escapes;
 *  - unique file writes and LF-only JSONL manifests on every platform;
 *  - the Host/Origin/sec-fetch-site route guard (DNS rebinding, cross-port CSRF);
 *  - browser-launch URL validation does not accept non-https or control bytes;
 *  - test isolation never writes to the real user profile (DSH_HOME is redirected);
 *  - shipped Node/test files avoid Windows-only shell/glob assumptions.
 * No network, no real browser launch, no keys required.
 */
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, mkdir, readFile, rm, symlink } from 'node:fs/promises'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const moduleUrl = (rel) => new URL('../' + rel, import.meta.url).href

const { isInside, resolvesInside, outputDirectory, writeUniqueFile, appendManifest } = await import(moduleUrl('src/workspace.js'))
const { trustedRouteRequest, isLoopbackAddress, isLoopbackHostname, hostnameOf } = await import(moduleUrl('lib/route-guard.js'))
const { openSystemBrowser } = await import(moduleUrl('lib/console-auth.js'))

test('workspace paths with spaces, unicode and session directories stay contained', async () => {
  const base = await mkdtemp(join(tmpdir(), 'qwen xplat 猫-'))
  const outside = await mkdtemp(join(tmpdir(), 'qwen xplat out 猫-'))
  try {
    assert.equal(isInside(base, base), true)
    assert.equal(isInside(base, join(base, 'a', 'b')), true)
    assert.equal(isInside(base, base + '-sibling'), false, 'a sibling sharing a textual prefix is not inside')
    assert.equal(isInside(base, join(base, '..', 'escape')), false)
    assert.equal(await resolvesInside(base, join(base, 'nested', 'file.png')), true)

    // The session directory service wins when available, even with non-ASCII paths.
    const ctx = { get: (key) => (key === 'workingDirectory' ? { ensure: async () => base } : undefined) }
    const exec = { agent: { id: 'agent-1' }, signal: new AbortController().signal }
    const out = await outputDirectory(ctx, '', '目录 with space/子目录', exec, 'qwen-images')
    assert.equal(out, join(base, '目录 with space', '子目录'))
    await mkdir(out, { recursive: true })
    await assert.rejects(
      () => outputDirectory(ctx, '', '../escape', exec, 'qwen-images'),
      (error) => error.code === 'INVALID_ARGS',
    )

    // A link planted inside the workspace must not redirect writes outside it.
    let linked = false
    try {
      await symlink(outside, join(base, 'link-out'), 'dir')
      linked = true
    } catch {
      // Windows without Developer Mode / admin rights cannot create symlinks.
    }
    if (linked) {
      assert.equal(await resolvesInside(base, join(base, 'link-out', 'x.png')), false)
    }
  } finally {
    await rm(base, { recursive: true, force: true })
    await rm(outside, { recursive: true, force: true })
  }
})

test('unique writes never overwrite and JSONL manifests use LF on every platform', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'qwen xplat write 猫-'))
  try {
    const first = await writeUniqueFile(dir, 'cat 猫', '.png', Buffer.from('one'))
    const second = await writeUniqueFile(dir, 'cat 猫', '.png', Buffer.from('two'))
    assert.equal(first.endsWith('cat 猫.png'), true)
    assert.equal(second.endsWith('cat 猫-2.png'), true)
    assert.equal(await readFile(first, 'utf8'), 'one')
    assert.equal(await readFile(second, 'utf8'), 'two')

    const manifest = await appendManifest(dir, [{ kind: 'image', stem: '猫' }, { kind: 'audio', stem: 'a' }])
    const raw = await readFile(manifest, 'utf8')
    assert.equal(raw.includes('\r'), false, 'JSONL must not contain CR bytes regardless of platform EOL')
    const lines = raw.trim().split('\n').map((line) => JSON.parse(line))
    assert.deepEqual(lines, [{ kind: 'image', stem: '猫' }, { kind: 'audio', stem: 'a' }])
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('route guard: host/origin checks are platform-independent and reject rebinding', () => {
  const loopback = { headers: { host: '127.0.0.1:49419' }, socket: { remoteAddress: '127.0.0.1' } }
  // Allow: local process without Origin but with a loopback Host.
  assert.equal(trustedRouteRequest(loopback), true)
  // Allow: browser same-origin request (GET or POST) on loopback.
  for (const method of ['GET', 'POST']) {
    assert.equal(trustedRouteRequest({
      ...loopback, method,
      headers: { host: '127.0.0.1:49419', origin: 'http://127.0.0.1:49419', 'sec-fetch-site': 'same-origin' },
    }), true)
  }
  // Allow: GET navigation (sec-fetch-site: none) without Origin.
  assert.equal(trustedRouteRequest({ ...loopback, method: 'GET', headers: { host: '127.0.0.1:49419', 'sec-fetch-site': 'none' } }), true)
  // Reject: a state-changing request with sec-fetch-site: none has no browser origin to trust.
  assert.equal(trustedRouteRequest({ ...loopback, method: 'POST', headers: { host: '127.0.0.1:49419', 'sec-fetch-site': 'none' } }), false)
  // Reject: DNS rebinding (Host + Origin match each other but are not loopback/bind host).
  assert.equal(trustedRouteRequest({ ...loopback, headers: { host: 'evil.example:49419', origin: 'http://evil.example:49419' } }), false)
  // Reject: another local port (CSRF), same-site subdomain, opaque/null origin, https-on-http.
  assert.equal(trustedRouteRequest({ ...loopback, headers: { host: '127.0.0.1:49419', origin: 'http://127.0.0.1:50000' } }), false)
  assert.equal(trustedRouteRequest({ ...loopback, headers: { host: '127.0.0.1:49419', 'sec-fetch-site': 'same-site' } }), false)
  assert.equal(trustedRouteRequest({ ...loopback, headers: { host: '127.0.0.1:49419', origin: 'null' } }), false)
  assert.equal(trustedRouteRequest({ ...loopback, headers: { host: '127.0.0.1:49419', origin: 'https://127.0.0.1:49419' } }), false)
  // Reject: non-loopback peer socket even when headers claim loopback.
  assert.equal(trustedRouteRequest({ ...loopback, socket: { remoteAddress: '192.168.1.5' } }), false)
  // Allow: an explicit non-wildcard bind address, reject wildcard bind.
  assert.equal(trustedRouteRequest({ ...loopback, headers: { host: '192.168.1.5:3000' } }, '192.168.1.5'), true)
  assert.equal(trustedRouteRequest({ ...loopback, headers: { host: 'evil.example:3000' } }, '0.0.0.0'), false)
  // Host header parsing: IPv6, port, trailing dot, case; malformed authority is rejected.
  assert.equal(hostnameOf('[::1]:3000'), '[::1]')
  assert.equal(hostnameOf('LOCALHOST.:3000'), 'localhost.')
  assert.equal(hostnameOf('https://user:pass@127.0.0.1/'), null)
  assert.equal(hostnameOf('127.0.0.1\\evil'), null)
  assert.equal(hostnameOf('127.0.0.1x:3000'), '127.0.0.1x')
  assert.equal(isLoopbackHostname('[::1]'), true)
  assert.equal(isLoopbackHostname('::ffff:127.0.0.1'), false)
  assert.equal(isLoopbackAddress('::ffff:7f00:1'), true)
  assert.equal(isLoopbackAddress('fe80::1%lo0'), false)
})

test('browser launch refuses non-https and control-character URLs before spawning anything', async () => {
  for (const bad of ['http://example.com', 'javascript:alert(1)', 'file:///etc/passwd', 'not a url', 'https://example.com/\nnext', 'https://example.com/\tnext', '']) {
    assert.equal(await openSystemBrowser(bad), false, 'must refuse: ' + JSON.stringify(bad))
  }
  for (const nonString of [undefined, null, 42, {}]) {
    assert.equal(await openSystemBrowser(nonString), false)
  }
})

test('test isolation redirects DSH_HOME before the bundle is imported', () => {
  // Every test file that imports the bundle entry (directly or via ../index.js) must set
  // DSH_HOME to a temp dir before the import. Keep the guarantee machine-checkable.
  const dir = join(root, 'test')
  const files = readdirSync(dir).filter((name) => name.endsWith('.test.mjs'))
  const offenders = []
  for (const name of files) {
    const source = readFileSync(join(dir, name), 'utf8')
    // Importing app/index/catalog/model-visibility reads dataDir() at import/apply time;
    // HarnessBudget tests are fine when they pass an explicit filePath, so only flag a
    // budget import when no explicit filePath is supplied.
    const importsApp = /from\s+['"]\.\.\/(?:index|lib\/app|lib\/catalog|lib\/model-visibility)\.js['"]|import\(['"]\.\.\/(?:index|lib\/app)\.js['"]\)/.test(source)
    const importsBudgetDefault = /from\s+['"]\.\.\/lib\/budget\.js['"]/.test(source) && !/\bfilePath\s*:/.test(source)
    const importsBundle = importsApp || importsBudgetDefault
    if (!importsBundle) continue
    const setsHome = /process\.env\.DSH_HOME\s*=/.test(source)
    const importsIsolate = /import\s+['"]\.\/_isolate\.mjs['"]/.test(source)
    if (!setsHome && !importsIsolate) offenders.push(name)
  }
  assert.deepEqual(offenders, [], 'tests import the bundle/app without DSH_HOME isolation: ' + offenders.join(', '))

  // _isolate.mjs itself uses os.tmpdir() + mkdtempSync, never a hard-coded path.
  const isolate = readFileSync(join(dir, '_isolate.mjs'), 'utf8')
  assert.match(isolate, /mkdtempSync\(/)
  assert.match(isolate, /tmpdir\(\)/)
})

test('shipped scripts/tests avoid Windows-only shell and glob assumptions', () => {
  // scripts/test.mjs and scripts/check.mjs must build file lists in Node (not rely on
  // shell glob expansion, which cmd.exe does not perform).
  for (const rel of ['scripts/test.mjs', 'scripts/check.mjs', 'scripts/media-test.mjs', 'docs/client-tests/run.mjs']) {
    const source = readFileSync(join(root, rel), 'utf8')
    assert.equal(/\bglobSync\b|\bglob\s*\(/.test(source), false, rel + ' must not rely on glob APIs newer than Node 20.10')
    assert.equal(/['"]\*\.test\.mjs['"]/.test(source), false, rel + ' must pass explicit file arguments')
  }
  // The test runner resolves files from its own location (not process.cwd()) and passes
  // explicit file arguments, so it works from any cwd on every OS.
  const runner = readFileSync(join(root, 'scripts', 'test.mjs'), 'utf8')
  assert.match(runner, /readdirSync\(join\(ROOT, 'test'\)\)/)
  assert.match(runner, /import\.meta\.url/)
  assert.match(runner, /execFileSync\(process\.execPath, \['--test'/)
  const checker = readFileSync(join(root, 'scripts', 'check.mjs'), 'utf8')
  assert.match(checker, /import\.meta\.url/)
  assert.match(checker, /'docs\/client-tests'/)
  // verify-pack resolves npm via process.execPath (no npm.cmd spawn EINVAL on Windows).
  const pack = readFileSync(join(root, 'scripts', 'verify-pack.mjs'), 'utf8')
  assert.match(pack, /npm_execpath/)
  assert.match(pack, /process\.execPath/)
  // No runtime/test module hard-codes the developer's Windows drive path.
  const jsRoots = ['index.js', 'lib', 'src', 'scripts', 'test', 'docs/client-tests']
  const suspicious = []
  const checkFile = (abs, rel) => {
    const source = readFileSync(abs, 'utf8')
    // Allow deliberate test fixtures for hostile path strings (C:\\Windows, Q:\\...), but
    // not the developer's D:\\self\\code workspace path in shipped code.
    const badPath = /[A-Za-z]:[/\\]self[/\\]code[/\\]dsh-qwen-token-plan-all-in/.exec(source)
    if (badPath) suspicious.push(rel + ': ' + badPath[0])
  }
  const scan = (abs, rel) => {
    if (!statSync(abs).isDirectory()) {
      if (/\.(?:mjs|js|cjs)$/.test(abs)) checkFile(abs, rel)
      return
    }
    for (const entry of readdirSync(abs, { withFileTypes: true })) {
      const childAbs = join(abs, entry.name)
      const childRel = rel + '/' + entry.name
      if (entry.isDirectory()) {
        if (entry.name === 'node_modules' || entry.name === '__pycache__') continue
        scan(childAbs, childRel)
      } else if (/\.(?:mjs|js|cjs)$/.test(entry.name)) {
        checkFile(childAbs, childRel)
      }
    }
  }
  for (const rel of jsRoots) scan(join(root, rel), rel)
  assert.deepEqual(suspicious, [], 'developer workspace paths leaked into JS/MJS: ' + suspicious.join('; '))
})
