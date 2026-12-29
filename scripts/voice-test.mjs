#!/usr/bin/env node
/**
 * Offline checks for the bundled realtime voice helper (`realtime/qwen_realtime_voice.py`).
 *
 * This script never opens a network connection and never opens an audio device:
 *   - static checks: the helper and its README exist and carry the required protocol
 *     URL, environment variable, event names, sample rates and safety wording;
 *   - `python -m py_compile` when a Python 3.9+ interpreter is available;
 *   - argument / environment behaviour (`--help`, missing key, wrong key prefix, missing
 *     deps, `--check`, URL guard) using only paths that exit before connecting.
 *
 * A fake `sk-...` value is used for the prefix tests; no real credential is needed or read.
 * Python is optional: without it the static checks still run. Pass `--require-python` in CI
 * to fail when no Python 3.9+ interpreter is found.
 */
import { spawnSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PY_REL = 'realtime/qwen_realtime_voice.py'
const PY_FILE = join(ROOT, 'realtime', 'qwen_realtime_voice.py')
const README_FILE = join(ROOT, 'realtime', 'README.md')
const REQUIRE_PYTHON = process.argv.includes('--require-python')

// Clearly fake values: they only exercise prefix/redaction paths and are never sent anywhere.
const FAKE_PAYG_KEY = 'sk-' + 'b'.repeat(24)
const FAKE_SP_KEY = 'sk-sp-' + 'a'.repeat(24)
const KEY_ENV = 'QWEN_TOKEN_PLAN_CN_API_KEY'
const INSTALL_HINT = 'pip install "websockets>=15" sounddevice certifi'

const results = { passed: 0, failed: 0, skipped: 0 }

function assert(condition, message) {
  if (!condition) throw new Error(message)
}

function check(name, fn) {
  try {
    const detail = fn()
    results.passed += 1
    console.log('  [ok]   ' + name + (typeof detail === 'string' && detail !== '' ? ' — ' + detail : ''))
  } catch (error) {
    results.failed += 1
    console.error('  [FAIL] ' + name + ': ' + (error instanceof Error ? error.message : String(error)))
  }
}

function skip(name, why) {
  results.skipped += 1
  console.log('  [skip] ' + name + ' — ' + why)
}

function readText(path) {
  assert(existsSync(path), 'missing file: ' + path)
  return readFileSync(path, 'utf8')
}

function spawn(cmd, args, options = {}) {
  const result = spawnSync(cmd, args, {
    cwd: ROOT,
    encoding: 'utf8',
    timeout: options.timeoutMs ?? 20000,
    env: options.env ?? process.env,
    windowsHide: true,
  })
  return {
    status: result.status,
    stdout: result.stdout ?? '',
    stderr: result.stderr ?? '',
    error: result.error,
  }
}

function cleanEnv(extra = {}) {
  // Never let test runs drop __pycache__/*.pyc into the published realtime/ directory.
  const env = { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1', PYTHONDONTWRITEBYTECODE: '1' }
  for (const name of [KEY_ENV, 'QWEN_REALTIME_VOICE', 'QWEN_REALTIME_INSTRUCTIONS', 'QWEN_REALTIME_WS_URL', 'QWEN_VOICE_TEST_PYTHON', 'PYTHONPATH']) {
    delete env[name]
  }
  return { ...env, ...extra }
}

// ---------------------------------------------------------------------------
// 1. Static checks (always run)
// ---------------------------------------------------------------------------
console.log('voice-test: static checks')
let pySource = ''
let readme = ''

check('realtime/qwen_realtime_voice.py exists and is non-empty', () => {
  pySource = readText(PY_FILE)
  assert(pySource.length > 2000, 'helper looks unexpectedly small')
  return pySource.split('\n').length + ' lines'
})

check('README documents dependencies and manual install', () => {
  readme = readText(README_FILE)
  assert(readme.includes(INSTALL_HINT), 'README is missing the manual install command')
  assert(readme.includes('不会自动安装') || readme.includes('不会自动执行任何安装'), 'README must state that dependencies are not installed automatically')
  return 'pip install hint present'
})

check('official Token Plan realtime URL and model id are present', () => {
  assert(pySource.includes('wss://token-plan.maas.qianwenaiapi.com/api-ws/v1/realtime'), 'missing official wss endpoint')
  assert(pySource.includes('qwen-audio-3.0-realtime-plus'), 'missing realtime model id')
  assert(pySource.includes('?model=" + MODEL_ID') || pySource.includes('?model=qwen-audio-3.0-realtime-plus'), 'URL must select the realtime model')
  assert(!pySource.includes('dashscope.aliyuncs.com'), 'must not point at the pay-as-you-go dashscope host')
  return 'endpoint + model'
})

check('credential is read only from QWEN_TOKEN_PLAN_CN_API_KEY and sent as Bearer', () => {
  assert(pySource.includes('API_KEY_ENV = "QWEN_TOKEN_PLAN_CN_API_KEY"'), 'key env name must be QWEN_TOKEN_PLAN_CN_API_KEY')
  assert(pySource.includes('os.environ.get(API_KEY_ENV)'), 'key must be read from the environment')
  assert(pySource.includes('"Authorization": "Bearer " + options.api_key'), 'must send Authorization: Bearer')
  assert(pySource.includes('additional_headers'), 'websockets>=15 additional_headers expected')
  assert(!/add_argument\(\s*["'][^"']*key/i.test(pySource), 'must not accept the API key as a command-line argument')
  return 'env-only key + Bearer header'
})

check('protocol events, session.update fields and 16k/24k audio are present', () => {
  const tokens = [
    '"type": "session.update"',
    '"modalities": ["audio", "text"]',
    'DEFAULT_VOICE = "longanqian"',
    'DEFAULT_INSTRUCTIONS = "你是语音助手，回答简洁自然。"',
    '"input_audio_format": "pcm"',
    '"output_audio_format": "pcm"',
    '"type": "server_vad"',
    '"silence_duration_ms": VAD_SILENCE_DURATION_MS',
    '"type": "input_audio_buffer.append"',
    '"response.audio.delta"',
    '"response.audio_transcript.delta"',
    '"response.audio_transcript.done"',
    '"conversation.item.input_audio_transcription.completed"',
    '"input_audio_buffer.speech_started"',
    '"response.done"',
    '"error"',
    'INPUT_SAMPLE_RATE = 16000',
    'OUTPUT_SAMPLE_RATE = 24000',
    'INPUT_BLOCK_SIZE = 1600',
    'RawInputStream(',
    'RawOutputStream(',
    'samplerate=OUTPUT_SAMPLE_RATE',
    'samplerate=INPUT_SAMPLE_RATE',
  ]
  const missing = tokens.filter((token) => !pySource.includes(token))
  assert(missing.length === 0, 'missing protocol tokens: ' + missing.join(' | '))
  return tokens.length + ' tokens'
})

check('CLI supports --voice / --instructions / --check / --list-devices / --help', () => {
  for (const flag of ['"--voice"', '"--instructions"', '"--check"', '"--list-devices"', '"--url"', '"--verbose"']) {
    assert(pySource.includes(flag), 'missing argument ' + flag)
  }
  assert(pySource.includes('QWEN_REALTIME_VOICE'), 'missing voice env override')
  assert(pySource.includes('QWEN_REALTIME_INSTRUCTIONS'), 'missing instructions env override')
  return 'flags + env overrides'
})

check('transcript/print markers and clean Ctrl+C handling are present', () => {
  for (const token of ['[你说]', '[AI]', 'KeyboardInterrupt', '[结束]', 'Ctrl+C', 'server_vad']) {
    assert(pySource.includes(token), 'missing token ' + token)
  }
  return 'transcripts + KeyboardInterrupt'
})

check('missing dependencies produce a Chinese hint and never auto-install', () => {
  assert(pySource.includes('INSTALL_HINT'), 'install hint constant missing')
  assert(pySource.includes('websockets>=15') && pySource.includes('sounddevice') && pySource.includes('certifi'), 'must name all three dependencies')
  assert(pySource.includes('缺少运行实时语音所需的 Python 依赖'), 'missing Chinese dependency message')
  assert(pySource.includes('本客户端不会自动安装'), 'must state that nothing is installed automatically')
  assert(!/\b(?:subprocess|os\.system|os\.popen|os\.exec\w*)\b/.test(pySource), 'helper must not shell out (no auto-install)')
  assert(!/pip\s+(?:install|main)/.test(pySource.replace(/INSTALL_HINT = '[^']*'/g, '')), 'helper must not invoke pip')
  assert(pySource.includes('importlib.util.find_spec'), 'dependency probe expected')
  return 'manual install only'
})

check('key is never printed: redaction helper and boolean-only --check report', () => {
  assert(pySource.includes('def redact('), 'redact() helper missing')
  assert(pySource.includes('_SECRET_PATTERN.sub("sk-***", text)'), 'sk-* redaction expected')
  assert(pySource.includes('"key": {"ref": API_KEY_ENV, "present": False, "validPrefix": False}'), '--check key report must be boolean-only')
  assert(!/print\([^\n]*api_key(?!\s*==)/.test(pySource), 'api_key must not be passed to print()')
  return 'redact() + boolean-only check'
})

check('no hard-coded credential in helper or README', () => {
  for (const [name, text] of [['helper', pySource], ['README', readme]]) {
    const match = /sk-(?:sp-)?[A-Za-z0-9]{8,}/.exec(text)
    assert(match === null, name + ' contains a credential-like literal: ' + (match ? match[0].slice(0, 8) + '…' : ''))
  }
  return 'no sk-* literals'
})

check('README covers realtime usage, --check JSON, exit codes and limitations', () => {
  for (const token of [KEY_ENV, '--voice', '--instructions', '--check', '--list-devices', 'Ctrl+C', '16 kHz', '24 kHz', 'longanqian', '未使用真实', '不会自动安装', '--check` 输出']) {
    assert(readme.includes(token), 'README missing: ' + token)
  }
  assert(readme.includes('| `2` |') && readme.includes('| `1` |') && readme.includes('| `3` |'), 'README should document exit codes 1/2/3')
  return 'documented'
})

// ---------------------------------------------------------------------------
// 2. Python checks (optional; skipped when no interpreter is available)
// ---------------------------------------------------------------------------
function findPython() {
  const candidates = []
  if (process.env.QWEN_VOICE_TEST_PYTHON) candidates.push({ cmd: process.env.QWEN_VOICE_TEST_PYTHON, prefix: [] })
  candidates.push({ cmd: 'python', prefix: [] }, { cmd: 'python3', prefix: [] }, { cmd: 'py', prefix: ['-3'] })
  for (const candidate of candidates) {
    const probe = spawn(candidate.cmd, [...candidate.prefix, '--version'], { timeoutMs: 10000 })
    const text = (probe.stdout + probe.stderr).trim()
    const match = /Python\s+(3)\.(\d+)/.exec(text)
    if (probe.status === 0 && match !== null) {
      return { cmd: candidate.cmd, prefix: candidate.prefix, version: text, minor: Number(match[2]) }
    }
  }
  return null
}

function runPython(python, args, extraEnv = {}) {
  return spawn(python.cmd, [...python.prefix, ...args], { env: cleanEnv(extraEnv), timeoutMs: 30000 })
}

function runHelper(python, args, extraEnv = {}) {
  return runPython(python, [PY_REL, ...args], extraEnv)
}

const python = findPython()
console.log('')
console.log('voice-test: python checks')
if (python === null) {
  const reason = '未找到 Python 3 解释器（可设置 QWEN_VOICE_TEST_PYTHON 指定路径）'
  if (REQUIRE_PYTHON) {
    check('Python 3.9+ interpreter available', () => { throw new Error(reason) })
  } else {
    skip('py_compile', reason)
    skip('argument / environment behaviour', reason)
  }
} else if (python.minor < 9) {
  const reason = '找到 ' + python.version + '，但实时语音客户端需要 Python 3.9+'
  if (REQUIRE_PYTHON) {
    check('Python 3.9+ interpreter available', () => { throw new Error(reason) })
  } else {
    skip('py_compile', reason)
    skip('argument / environment behaviour', reason)
  }
} else {
  console.log('  using ' + python.version)

  check('python -m py_compile succeeds (bytecode written to a temp cache)', () => {
    const cacheDir = mkdtempSync(join(tmpdir(), 'qwen-voice-pycache-'))
    const pycache = join(ROOT, 'realtime', '__pycache__')
    try {
      const r = runPython(python, ['-m', 'py_compile', PY_REL], { PYTHONPYCACHEPREFIX: cacheDir })
      assert(r.status === 0, 'py_compile failed: ' + (r.stderr || r.stdout || String(r.error || '')).trim())
      assert(!existsSync(pycache), 'py_compile wrote realtime/__pycache__ into the repository')
      return 'syntax OK'
    } finally {
      try { rmSync(cacheDir, { recursive: true, force: true }) } catch { /* temp cleanup is best effort */ }
    }
  })

  function combined(r) { return r.stdout + r.stderr }

  check('--help exits 0 and documents flags and the key env name', () => {
    const r = runHelper(python, ['--help'])
    assert(r.status === 0, '--help exit=' + r.status + ' stderr=' + r.stderr.trim())
    for (const token of ['--voice', '--instructions', '--check', '--list-devices', KEY_ENV, 'longanqian', 'websockets>=15']) {
      assert(combined(r).includes(token), '--help missing: ' + token)
    }
    assert(!combined(r).includes('sk-sp-' + 'a'), '--help must not echo credentials')
    return 'exit 0'
  })

  check('--version exits 0', () => {
    const r = runHelper(python, ['--version'])
    assert(r.status === 0, '--version exit=' + r.status)
    assert(combined(r).includes('qwen_realtime_voice.py'), '--version output unexpected')
    return combined(r).trim()
  })

  check('missing key exits 2 before any network use, with a Chinese hint', () => {
    const r = runHelper(python, [])
    assert(r.status === 2, 'expected exit 2, got ' + r.status)
    assert(r.stderr.includes(KEY_ENV), 'error must name ' + KEY_ENV)
    assert(r.stderr.includes('未找到环境变量'), 'error must be the missing-key hint')
    assert(r.stderr.includes('未发起任何网络连接'), 'error should state that no connection was attempted')
    assert(r.stdout.trim() === '', 'no stdout expected on missing key')
    return 'exit 2'
  })

  check('wrong key prefix exits 2, explains sk-sp- and never echoes the value', () => {
    const r = runHelper(python, [], { [KEY_ENV]: FAKE_PAYG_KEY })
    assert(r.status === 2, 'expected exit 2, got ' + r.status)
    assert(r.stderr.includes('sk-sp-'), 'error must explain the required sk-sp- prefix')
    assert(r.stderr.includes('不是 sk-sp- 前缀'), 'error must be the wrong-prefix hint')
    assert(!combined(r).includes(FAKE_PAYG_KEY), 'fake key leaked to output')
    assert(!/sk-[A-Za-z0-9]{8,}/.test(combined(r)), 'a secret-looking token appeared in output')
    return 'exit 2, redacted'
  })

  check('invalid --url is rejected before connecting (wss only, no plaintext key)', () => {
    const r = runHelper(python, ['--url', 'ws://example.com/realtime'], { [KEY_ENV]: FAKE_SP_KEY })
    assert(r.status === 2, 'expected exit 2, got ' + r.status)
    assert(r.stderr.includes('wss://'), 'error must mention wss://')
    assert(!combined(r).includes(FAKE_SP_KEY), 'fake key leaked to output')
    // A non-official wss:// host would receive the Bearer key, so it must be refused too.
    const other = runHelper(python, ['--url', 'wss://evil.example/api-ws/v1/realtime'], { [KEY_ENV]: FAKE_SP_KEY })
    assert(other.status === 2, 'non-official wss host exit=' + other.status)
    assert(other.stderr.includes('官方') || other.stderr.includes('wss://'), 'error must explain the official-host restriction')
    assert(!combined(other).includes(FAKE_SP_KEY), 'fake key leaked to output')
    const envRedirect = runHelper(python, [], { [KEY_ENV]: FAKE_SP_KEY, QWEN_REALTIME_WS_URL: 'wss://evil.example/api-ws/v1/realtime' })
    assert(envRedirect.status === 2, 'QWEN_REALTIME_WS_URL non-official host exit=' + envRedirect.status)
    assert(!combined(envRedirect).includes(FAKE_SP_KEY), 'fake key leaked to output')
    return 'exit 2'
  })

  check('missing option value and unknown flags exit 2 (argparse)', () => {
    const missingValue = runHelper(python, ['--voice'])
    assert(missingValue.status === 2, '--voice without value exit=' + missingValue.status)
    assert(missingValue.stderr.includes('--voice'), 'stderr should name --voice')
    const unknown = runHelper(python, ['--definitely-not-an-option'])
    assert(unknown.status === 2, 'unknown flag exit=' + unknown.status)
    assert(unknown.stderr.includes('--definitely-not-an-option'), 'stderr should name the unknown flag')
    return 'exit 2'
  })

  let checkReport = null
  check('--check reports environment as one JSON line without network, audio streams or key values', () => {
    const r = runHelper(python, ['--check'])
    assert(r.status === 0 || r.status === 3, '--check exit must be 0 or 3, got ' + r.status)
    const line = r.stdout.trim()
    assert(line !== '' && !line.includes('\n'), '--check must print exactly one JSON line')
    const report = JSON.parse(line)
    assert(typeof report.ok === 'boolean', 'ok must be boolean')
    assert(report.key && report.key.ref === KEY_ENV, 'key.ref must be ' + KEY_ENV)
    assert(report.key.present === false && report.key.validPrefix === false, 'key report should be boolean-only and false without env')
    for (const dep of ['websockets', 'sounddevice', 'certifi']) assert(typeof report.deps?.[dep] === 'boolean', 'deps.' + dep + ' must be boolean')
    assert(typeof report.python === 'string' && report.python !== '', 'python version missing')
    assert(typeof report.audio?.input === 'boolean' && typeof report.audio?.output === 'boolean', 'audio report missing')
    assert((r.status === 0) === report.ok, 'exit code must match report.ok')
    assert(report.ok === (report.deps.websockets && report.deps.sounddevice && report.deps.certifi && report.audio.input && report.audio.output), 'ok must combine deps and audio availability')
    assert(!/sk-[A-Za-z0-9._-]{4,}/.test(line), '--check output must not contain credential-like values')
    checkReport = report
    return report.ok ? 'ok=true' : 'ok=false exit=' + r.status + ' problems=' + (report.problems || []).length
  })

  check('--check with a valid-prefix fake key reports booleans only and never prints the key', () => {
    const r = runHelper(python, ['--check'], { [KEY_ENV]: FAKE_SP_KEY })
    assert(r.status === 0 || r.status === 3, '--check exit must be 0 or 3, got ' + r.status)
    const report = JSON.parse(r.stdout.trim())
    assert(report.key.present === true && report.key.validPrefix === true, 'key flags should be true')
    assert(!combined(r).includes(FAKE_SP_KEY), 'fake key leaked to output')
    assert(!/sk-[A-Za-z0-9._-]{4,}/.test(combined(r)), '--check output must not contain credential-like values')
    return 'key present + validPrefix'
  })

  check('--help with a fake key in the environment never echoes it', () => {
    const r = runHelper(python, ['--help'], { [KEY_ENV]: FAKE_SP_KEY })
    assert(r.status === 0, '--help exit=' + r.status)
    assert(!combined(r).includes(FAKE_SP_KEY), 'fake key leaked to --help output')
    return 'no echo'
  })

  // Only exercise the missing-dependency path when a dependency is actually absent:
  // a fully provisioned machine would otherwise proceed to a real connection attempt.
  const depsMissing = checkReport !== null && !(checkReport.deps.websockets && checkReport.deps.sounddevice && checkReport.deps.certifi)
  if (depsMissing) {
    check('missing dependencies exit 2 with a Chinese hint and the manual pip command', () => {
      const r = runHelper(python, [], { [KEY_ENV]: FAKE_SP_KEY })
      assert(r.status === 2, 'expected exit 2, got ' + r.status)
      assert(r.stderr.includes('缺少运行实时语音所需的 Python 依赖'), 'missing Chinese dependency message: ' + r.stderr.trim().slice(0, 160))
      assert(r.stderr.includes(INSTALL_HINT), 'missing manual pip install command')
      assert(r.stderr.includes('不会自动安装'), 'must state nothing is auto-installed')
      assert(!combined(r).includes(FAKE_SP_KEY), 'fake key leaked to output')
      assert(!/sk-[A-Za-z0-9]{20,}/.test(combined(r)), 'secret-looking token leaked in dependency error')
      return 'exit 2'
    })
  } else {
    skip('missing dependency path', 'all three Python dependencies are installed; refusing to run a real session in this offline test')
  }
}

// ---------------------------------------------------------------------------
// 3. Summary
// ---------------------------------------------------------------------------
console.log('')
console.log('voice-test: ' + results.passed + ' passed, ' + results.failed + ' failed, ' + results.skipped + ' skipped')
process.exit(results.failed === 0 ? 0 : 1)
