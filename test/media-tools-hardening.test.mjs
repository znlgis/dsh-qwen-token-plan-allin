/**
 * Regression tests for lib/media-tools.js: SSRF guards, redirect re-validation,
 * streamed download limits, temp-file hygiene, MCP equity budget preflight and
 * registration rollback. Offline: public documentation IP literals are used so
 * no real DNS or network call is made; DNS is mocked at the node:dns boundary.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import dns from 'node:dns'
import os from 'node:os'
import path from 'node:path'

import { HarnessBudget } from '../lib/budget.js'
import { isPrivateHostLiteral, assertDownloadUrl, upgradeAliyuncsHttps, download, extractMcpImages, registerMediaTools } from '../lib/media-tools.js'

const PNG_BYTES = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(48, 7)])
const PUBLIC_IP_URL = 'https://203.0.113.10/result.png'

function responseHeaders(headers) {
  const map = new Map(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), String(v)]))
  return { get: (name) => map.get(String(name).toLowerCase()) ?? null }
}

function makeResponse({ status = 200, headers = {}, chunks = [] } = {}) {
  const body = new ReadableStream({
    pull(controller) {
      for (const chunk of chunks) controller.enqueue(typeof chunk === 'string' ? Buffer.from(chunk) : chunk)
      controller.close()
    },
  })
  return { status, ok: status >= 200 && status < 300, headers: responseHeaders(headers), body }
}

test('download URL guards reject non-https, embedded credentials and private literals', () => {
  const ok = assertDownloadUrl('https://cdn.example.com/out/a.png?sig=1')
  assert.equal(ok.hostname, 'cdn.example.com')
  for (const bad of [
    'http://cdn.example.com/a.png',
    'file:///etc/passwd',
    'https://user:pass@cdn.example.com/a.png',
    'https://127.0.0.1/a.png',
    'https://10.1.2.3/a.png',
    'https://169.254.169.254/latest/meta-data',
    'https://100.64.0.7/a.png',
    'https://[::1]/a.png',
    'https://[::ffff:127.0.0.1]/a.png',
    'https://localhost./a.png',
    'https://foo.localhost/a.png',
    'https://0x7f000001/a.png',
  ]) {
    assert.throws(() => assertDownloadUrl(bad), Error, bad)
  }
  assert.equal(isPrivateHostLiteral('127.0.0.1'), true)
  assert.equal(isPrivateHostLiteral('203.0.113.10'), false)
  assert.equal(isPrivateHostLiteral('fe80::1'), true)
  assert.equal(isPrivateHostLiteral('2002:7f00:1::'), true)
  assert.equal(isPrivateHostLiteral('fd00:ec2::254'), true)
  assert.equal(isPrivateHostLiteral(''), true)
  assert.equal(upgradeAliyuncsHttps('http://bucket.oss-cn-beijing.aliyuncs.com/x.png?t=1'), 'https://bucket.oss-cn-beijing.aliyuncs.com/x.png?t=1')
  assert.equal(upgradeAliyuncsHttps('http://x.aliyuncs.com:80/x'), 'https://x.aliyuncs.com/x')
  assert.equal(upgradeAliyuncsHttps('http://evil-aliyuncs.com/x'), 'http://evil-aliyuncs.com/x')
})

test('download writes an https media result and enforces content-type, size and error-page limits', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qwen-media-dl-'))
  try {
    let seenInit = null
    const fetchOk = async (url, init) => {
      seenInit = init
      return makeResponse({ status: 200, headers: { 'content-type': 'image/png', 'content-length': String(PNG_BYTES.length) }, chunks: [PNG_BYTES] })
    }
    const saved = await download(fetchOk, PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1024 * 1024)
    assert.equal(seenInit.redirect, 'manual')
    assert.equal(saved.bytes, PNG_BYTES.length)
    assert.equal(path.dirname(saved.path), dir)
    assert.ok(saved.path.endsWith('.png'))
    assert.deepEqual(await readFile(saved.path), PNG_BYTES)

    await assert.rejects(
      () => download(async () => makeResponse({ status: 200, headers: { 'content-type': 'text/html' }, chunks: ['<html>x</html>'] }), PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1000),
      /Content-Type/,
    )
    await assert.rejects(
      () => download(async () => makeResponse({ status: 200, headers: { 'content-type': 'image/png' }, chunks: ['<!doctype html><html><body>gateway error</body></html>'] }), PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1000),
      /疑似 HTML/,
    )
    await assert.rejects(
      () => download(async () => {
        return makeResponse({ status: 200, headers: { 'content-type': 'image/png', 'content-length': '5000' }, chunks: [PNG_BYTES] })
      }, PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1000),
      /声明 5000 字节/,
    )
    await assert.rejects(
      () => download(async () => makeResponse({ status: 200, headers: { 'content-type': 'image/png' }, chunks: [Buffer.alloc(8, 1), Buffer.alloc(8, 2), Buffer.alloc(8, 3)] }), PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 10),
      /超过大小上限/,
    )
    await assert.rejects(
      () => download(async () => makeResponse({ status: 200, headers: { 'content-type': 'image/png' }, chunks: [] }), PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1000),
      /内容为空/,
    )
    const leftovers = (await readdir(dir)).filter((name) => name !== path.basename(saved.path))
    assert.deepEqual(leftovers, [], 'failed downloads must not leave temp or partial files: ' + leftovers.join(', '))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('download re-validates every redirect hop and caps redirect depth', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qwen-media-redir-'))
  try {
    const calls = []
    const redirectFetch = (location, status = 302) => async (url) => {
      calls.push(String(url))
      return makeResponse({ status, headers: { location } })
    }
    await assert.rejects(
      () => download(redirectFetch('http://127.0.0.1/secret.png'), PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1024),
      /拒绝下载非 https/,
    )
    assert.deepEqual(calls, [PUBLIC_IP_URL])
    calls.length = 0
    await assert.rejects(
      () => download(redirectFetch('https://127.0.0.1/secret.png'), PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1024),
      /本机\/内网/,
    )
    assert.deepEqual(calls, [PUBLIC_IP_URL], 'the private redirect target must not be fetched')
    calls.length = 0
    await assert.rejects(
      () => download(redirectFetch('/loop.png'), PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1024),
      /重定向超过/,
    )
    assert.equal(calls.length, 6, 'initial request plus five redirects, then refusal')
    calls.length = 0
    let hop = 0
    const twoHopFetch = async (url) => {
      calls.push(String(url))
      hop += 1
      if (hop === 1) return makeResponse({ status: 302, headers: { location: 'https://198.51.100.20/final.png' } })
      return makeResponse({ status: 200, headers: { 'content-type': 'image/png' }, chunks: [PNG_BYTES] })
    }
    const saved = await download(twoHopFetch, PUBLIC_IP_URL, dir, 'qwen-test', 'png', undefined, 1024)
    assert.deepEqual(calls, [PUBLIC_IP_URL, 'https://198.51.100.20/final.png'])
    assert.ok(existsSync(saved.path))
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
})

test('download resolves domains and blocks private DNS answers on the first hop and on redirects', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qwen-media-dns-'))
  const originalLookup = dns.promises.lookup
  const logs = []
  try {
    dns.promises.lookup = async () => [{ address: '127.0.0.1', family: 4 }]
    let fetches = 0
    const countFetch = async () => { fetches += 1; return makeResponse({ status: 200, headers: { 'content-type': 'image/png' }, chunks: [PNG_BYTES] }) }
    await assert.rejects(
      () => download(countFetch, 'https://rebind.example.com/a.png', dir, 'qwen-test', 'png', undefined, 1024),
      /解析到 127\.0\.0\.1/,
    )
    assert.equal(fetches, 0, 'a private DNS answer must block before fetch')

    dns.promises.lookup = async (host) => (String(host) === 'evil.example.com'
      ? [{ address: '10.0.0.8', family: 4 }]
      : [{ address: '203.0.113.10', family: 4 }])
    fetches = 0
    const redirectFetch = async (url) => {
      fetches += 1
      assert.equal(String(url), 'https://cdn.example.com/a.png')
      return makeResponse({ status: 302, headers: { location: 'https://evil.example.com/b.png' } })
    }
    await assert.rejects(
      () => download(redirectFetch, 'https://cdn.example.com/a.png', dir, 'qwen-test', 'png', undefined, 1024),
      /evil\.example\.com（解析到 10\.0\.0\.8）/,
    )
    assert.equal(fetches, 1, 'a private redirect target must never be fetched')

    dns.promises.lookup = async () => [{ address: '198.18.0.5', family: 4 }]
    fetches = 0
    const okFetch = async () => { fetches += 1; return makeResponse({ status: 200, headers: { 'content-type': 'image/png' }, chunks: [PNG_BYTES] }) }
    const saved = await download(okFetch, 'https://cdn.example.com/a.png', dir, 'qwen-test', 'png', undefined, 1024, { warn: (m) => logs.push(String(m)) })
    assert.ok(existsSync(saved.path))
    assert.ok(logs.some((m) => m.includes('198.18.0.0/15')), 'proxy fake-IP range stays allowed with a warning')
  } finally {
    dns.promises.lookup = originalLookup
    await rm(dir, { recursive: true, force: true })
  }
})

test('extractMcpImages collects documented URL shapes and inline images without duplicates', () => {
  const result = extractMcpImages({
    structuredContent: { image_urls: ['https://203.0.113.10/a.png', 'https://203.0.113.10/a.png'], images: [{ url: 'https://203.0.113.10/b.png' }] },
    content: [{ type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' }],
  })
  assert.deepEqual(result.urls, ['https://203.0.113.10/a.png', 'https://203.0.113.10/b.png'])
  assert.deepEqual(result.inline, [])
  const inline = extractMcpImages({ content: [{ type: 'image', data: 'aGVsbG8=', mimeType: 'image/png' }] })
  assert.equal(inline.inline.length, 1)
  assert.equal(extractMcpImages({ isError: true, structuredContent: { urls: ['https://example.com/x.png'] } }).urls.length, 0)
})

test('registerMediaTools rolls back already-registered tools when a later registration fails', () => {
  const registered = []
  const ctx = {
    tools: {
      register(tool) {
        if (tool.name === 'qwen_generate_speech') throw new Error('registry rejected speech')
        registered.push(tool.name)
        return () => { const i = registered.indexOf(tool.name); if (i >= 0) registered.splice(i, 1) }
      },
    },
  }
  const options = {
    apiKeyEnv: 'QWEN_MEDIA_TEST_KEY',
    imageModels: ['qwen-image-test'], defaultImageModel: 'qwen-image-test',
    videoModels: ['wan-test'], defaultVideoModel: 'wan-test',
    pluginName: 'test', origin: 'https://token-plan.example',
    fetchImpl: async () => { throw new Error('no network expected') },
  }
  assert.throws(() => registerMediaTools(ctx, options), /registry rejected speech/)
  assert.deepEqual(registered, [], 'the image tool registered before the failure must be rolled back')
})

const proTierForMedia = () => ({
  specCode: 'pro',
  quota: { pro: { monthly: 200000, five_hour: 12000 } },
  usage: { per1MonthPercentage: 0.01, per1MonthResetTime: Date.now() + 10 * 86400000 },
  subscription: { remainingDays: 10 },
  fetchedAt: Date.now(),
})

test('image generation skips the MCP equity channel when the monthly budget cannot fit n images', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qwen-media-budget-img-'))
  const budget = new HarnessBudget({
    config: { harnessBudget: {}, tier: 'pro', equityFreshMinutes: 15, budgets: { image_generation: 1 } },
    filePath: path.join(dir, 'budget.json'),
  })
  budget.setTier(proTierForMedia())
  budget.setEquities([{ key: 'image_generation', available: 25, total: 50 }])
  budget.record('image_generation', 1) // budget limit 1 is spent while 24 free equity images remain
  let mcpCalls = 0
  const mcp = {
    usesEquity: () => true,
    callTool: async () => {
      mcpCalls += 1
      return { tool: 'txt2img', value: { structuredContent: { urls: ['https://203.0.113.10/mcp.png'] } } }
    },
    reserve() {}, release() {}, reserved: () => 0, refresh() {},
  }
  const tools = new Map()
  const ctx = {
    get: (key) => (key === 'workingDirectory' ? { ensure: async () => dir } : undefined),
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } },
  }
  const warnings = []
  const dispose = registerMediaTools(ctx, {
    apiKeyEnv: 'QWEN_MEDIA_TEST_KEY', bailianApiKeyEnv: 'BAILIAN_PAYG_API_KEY', pluginName: 'test',
    imageModels: ['qwen-image-test'], videoModels: ['wan-test'],
    defaultImageModel: 'qwen-image-test', defaultVideoModel: 'wan-test',
    origin: 'https://token-plan.example',
    fetchImpl: async (url, init) => {
      const u = String(url)
      if (u.includes('/multimodal-generation/generation')) {
        return { ok: true, status: 200, async text() { return JSON.stringify({ output: { choices: [{ message: { content: [{ type: 'image', image: 'https://203.0.113.10/model.png' }] } }] } }) } }
      }
      if (init && init.redirect === 'manual') {
        return makeResponse({ status: 200, headers: { 'content-type': 'image/png' }, chunks: [PNG_BYTES] })
      }
      throw new Error('unexpected fetch ' + u)
    },
    logger: { warn: (m) => warnings.push(String(m)), info() {}, debug() {} },
    budget, mcp,
  })
  const prevKey = process.env.QWEN_MEDIA_TEST_KEY
  process.env.QWEN_MEDIA_TEST_KEY = 'sk-sp-test-key'
  try {
    const tool = tools.get('qwen_generate_image')
    assert.ok(tool)
    const result = await tool.execute({ prompt: 'cat' }, { agent: { id: 'a' }, signal: new AbortController().signal, onProgress() {} })
    assert.equal(mcpCalls, 0, 'the MCP equity channel must be skipped once the budget cannot fit the request')
    assert.equal(result.model, 'qwen-image-test', 'falls back to the model API')
    assert.equal(result.count, 1)
    assert.equal(path.dirname(result.paths[0]), dir)
    assert.deepEqual(await readFile(result.paths[0]), PNG_BYTES)
    assert.equal(budget.budgetState('image_generation').used, 1, 'Credits fallback must not be charged to the equity budget')
    assert.ok(warnings.some((w) => w.includes('月度预算不足')), 'warns why MCP was skipped: ' + warnings.join(' | '))
  } finally {
    if (prevKey === undefined) delete process.env.QWEN_MEDIA_TEST_KEY
    else process.env.QWEN_MEDIA_TEST_KEY = prevKey
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})

test('speech synthesis rejects over-budget text up front and still uses MCP within budget', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'qwen-media-budget-tts-'))
  const budget = new HarnessBudget({
    config: { harnessBudget: {}, tier: 'pro', equityFreshMinutes: 15, budgets: { tts: 5 } },
    filePath: path.join(dir, 'budget.json'),
  })
  budget.setTier(proTierForMedia())
  budget.setEquities([{ key: 'tts', available: 5000, total: 10000 }])
  const WAV_BYTES = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(60, 1)])
  let mcpCalls = 0
  let reservedTotal = 0
  let refreshes = 0
  const mcp = {
    usesEquity: () => true,
    callTool: async () => {
      mcpCalls += 1
      return { tool: 'tts', value: { structuredContent: { result: 'https://203.0.113.10/out.wav' } } }
    },
    reserve(_key, n) { reservedTotal += n },
    release(_key, n) { reservedTotal -= n },
    reserved: () => reservedTotal,
    refresh() { refreshes += 1 },
  }
  const tools = new Map()
  const ctx = {
    get: (key) => (key === 'workingDirectory' ? { ensure: async () => dir } : undefined),
    tools: { register(tool) { tools.set(tool.name, tool); return () => tools.delete(tool.name) } },
  }
  const dispose = registerMediaTools(ctx, {
    apiKeyEnv: 'QWEN_MEDIA_TEST_KEY', bailianApiKeyEnv: 'BAILIAN_PAYG_API_KEY', pluginName: 'test',
    imageModels: ['qwen-image-test'], defaultImageModel: 'qwen-image-test',
    videoModels: ['wan-test'], defaultVideoModel: 'wan-test',
    origin: 'https://token-plan.example',
    fetchImpl: async (url, init) => {
      if (init && init.redirect === 'manual') {
        return makeResponse({ status: 200, headers: { 'content-type': 'audio/wav' }, chunks: [WAV_BYTES] })
      }
      throw new Error('unexpected fetch ' + String(url))
    },
    logger: { warn() {}, info() {}, debug() {} },
    budget, mcp,
  })
  try {
    const tool = tools.get('qwen_generate_speech')
    assert.ok(tool)
    await assert.rejects(
      () => tool.execute({ text: '0123456789' }, { agent: { id: 'a' }, signal: new AbortController().signal }),
      /语音合成月度预算不足（tts）.*本次 10 字符/,
    )
    assert.equal(mcpCalls, 0, 'the MCP channel must not be called when the monthly budget rejects the text')
    assert.equal(reservedTotal, 0, 'no in-flight reservation may leak when the budget rejects')

    const result = await tool.execute({ text: '12345' }, { agent: { id: 'a' }, signal: new AbortController().signal })
    assert.equal(mcpCalls, 1)
    assert.equal(result.characters, 5)
    assert.ok(existsSync(result.path))
    assert.equal(reservedTotal, 0, 'in-flight reservation is released after the call')
    assert.equal(budget.budgetState('tts').used, 5)
    assert.ok(refreshes >= 1, 'a budget-exhausted benefit asks the MCP layer to refresh immediately')
  } finally {
    dispose()
    await rm(dir, { recursive: true, force: true })
  }
})
