#!/usr/bin/env node
/**
 * Phase-0 / live compatibility probe for @dsh-gis/dsh-qwen-token-plan-allin.
 *
 * SAFETY:
 *  - Default run is ZERO-COST: GET /models only (Token Plan docs say /models is free).
 *  - Any generation / decision / Responses probe is PAID and requires --paid --yes.
 *  - --video adds one short low-resolution video task (expensive; requires --paid --yes --video).
 *  - Keys are read from the environment or ~/.dsh/.credentials.yaml refs (never printed).
 *  - This script is NOT part of CI and never runs automatically from the plugin.
 *
 * Usage:
 *   node scripts/probe.mjs                       # zero-cost checks
 *   node scripts/probe.mjs --paid --yes          # + minimal paid checks (decision, TTS, ASR, image, responses)
 *   node scripts/probe.mjs --paid --yes --video  # + one 5s 720P video task
 *   node scripts/probe.mjs --mcp                 # include MCP tools/list (needs PAYG key; non-generating)
 *   node scripts/probe.mjs --json report.json    # write a sanitised report
 */
import { readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const args = new Set(process.argv.slice(2))
const jsonAt = process.argv.indexOf('--json')
const reportFile = jsonAt >= 0 ? process.argv[jsonAt + 1] : null
if (jsonAt >= 0 && (!reportFile || reportFile.startsWith('--'))) {
  console.error('--json requires an output file path (e.g. --json report.json)')
  process.exit(2)
}
const PAID = args.has('--paid') && args.has('--yes')
const NO_IMAGE = args.has('--no-image')
const NO_RESPONSES = args.has('--no-responses')
const WANT_VIDEO = args.has('--video') && PAID && !args.has('--no-video')
const WANT_MCP = args.has('--mcp')
const TIMEOUT_MS = 120_000

const BASE = 'https://token-plan.maas.qianwenaiapi.com'
const EP = {
  responses: BASE + '/compatible-mode/v1/responses',
  chat: BASE + '/compatible-mode/v1/chat/completions',
  models: BASE + '/compatible-mode/v1/models',
  decision: BASE + '/compatible-mode/v1/systemone',
  image: BASE + '/api/v1/services/aigc/multimodal-generation/generation',
  video: BASE + '/api/v1/services/aigc/video-generation/video-synthesis',
  task: BASE + '/api/v1/tasks/',
  tts: BASE + '/api/v1/services/audio/tts/SpeechSynthesizer',
}
const MCP_HOST = 'https://cn-beijing.maas.qianwenaiapi.com'
const MCP_SERVICES = ['EnhancedSearch', 'VerticalSearch', 'WebFetch', 'CodeInterpreter', 'TextGenerateImage', 'TextGenerateSpeech', 'SpeechGenerateText']

function readCredsFromFile() {
  try {
    const file = path.join(process.env.DSH_HOME || path.join(os.homedir(), '.dsh'), '.credentials.yaml')
    const text = readFileSync(file, 'utf8')
    const out = {}
    let inRefs = false
    for (const line of text.split(/\r?\n/)) {
      if (/^refs:\s*$/.test(line)) { inRefs = true; continue }
      if (!inRefs) continue
      if (/^\S/.test(line) && !/^refs:/.test(line)) { inRefs = false; continue }
      const m = /^\s+([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/.exec(line)
      if (m) out[m[1]] = String(m[2]).trim().replace(/^['"]|['"]$/g, '')
    }
    return out
  } catch { return {} }
}
const fileRefs = readCredsFromFile()
const resolveRef = (names) => { for (const n of names) { const v = (process.env[n] ?? fileRefs[n] ?? '').trim(); if (v) return { ref: n, value: v } } return null }
const tp = resolveRef(['QWEN_TOKEN_PLAN_CN_API_KEY', 'QWEN_TOKEN_PLAN_API_KEY', 'TOKEN_PLAN_API_KEY'])
const payg = resolveRef(['BAILIAN_PAYG_API_KEY', 'QWEN_MCP_KEY'])
// Never record key fragments (not even a partial mask) in the console or the report.
const report = { generatedAt: new Date().toISOString(), paid: PAID, video: WANT_VIDEO, keys: { tokenPlan: tp ? { ref: tp.ref, prefixOk: tp.value.startsWith('sk-sp-') } : null, payg: payg ? { ref: payg.ref, prefixOk: payg.value.startsWith('sk-ws-') || payg.value.startsWith('sk-') } : null }, checks: [] }

async function call(name, url, init) {
  const started = Date.now()
  try {
    const res = await fetch(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) })
    let text = ''
    try { text = await res.text() } catch { /* ignore */ }
    let data = null
    try { data = JSON.parse(text) } catch { /* keep text */ }
    const row = { name, http: res.status, ms: Date.now() - started, ok: res.ok, requestId: res.headers.get('x-request-id') || data?.request_id || data?.id || null, error: res.ok ? null : (data?.error?.message || data?.message || text.slice(0, 240)) }
    report.checks.push(row)
    console.log(`${row.ok ? 'OK  ' : 'FAIL'} ${name} http=${row.http} ${row.ms}ms${row.requestId ? ' req=' + row.requestId : ''}${row.error ? ' :: ' + row.error : ''}`)
    return { row, data, text, res }
  } catch (error) {
    const row = { name, http: null, ms: Date.now() - started, ok: false, error: String(error?.message || error) }
    report.checks.push(row)
    console.log(`ERR  ${name}: ${row.error}`)
    return { row, data: null, text: '', res: null }
  }
}

console.log('Qwen Token Plan probe —', PAID ? 'PAID mode (--paid --yes)' : 'zero-cost mode', WANT_VIDEO ? '+ video' : '')
console.log('token-plan key:', tp ? `${tp.ref} prefixOk=${tp.value.startsWith('sk-sp-')}` : 'NOT CONFIGURED')
console.log('payg key:', payg ? `${payg.ref} prefixOk=${payg.value.startsWith('sk-ws-') || payg.value.startsWith('sk-')}` : 'not configured')

if (!tp) { console.error('No Token Plan key found (env or ~/.dsh/.credentials.yaml refs).'); process.exit(2) }
if (!tp.value.startsWith('sk-sp-')) { console.error('Token Plan key must start with sk-sp-; refusing to call anything.'); process.exit(2) }
const auth = { Authorization: 'Bearer ' + tp.value }
const jsonAuth = { ...auth, 'Content-Type': 'application/json' }

// 1) zero-cost: GET /models
const models = await call('models', EP.models, { headers: auth })
const modelIds = (models.data?.data ?? models.data?.models ?? []).map((m) => typeof m === 'string' ? m : m?.id).filter(Boolean)
report.models = { count: modelIds.length, sample: modelIds.slice(0, 8), hasQwen4Max: modelIds.includes('qwen4-max'), hasDecision: modelIds.includes('decision-model') }
console.log('models:', modelIds.length, report.models.sample.join(','))

if (PAID) {
  // 2) decision model — the cheapest structured call
  const dec = await call('decision-model', EP.decision, { method: 'POST', headers: jsonAuth, body: JSON.stringify({ model: 'decision-model', state: { text: '这个插件测试消息是否正常？' }, questions: { q1: { type: 'choice', instructions: '这条消息是否正常？', criteria: { ok: '正常测试消息', other: '其他' } } } }) })
  report.decision = dec.data ? { keys: Object.keys(dec.data) } : null

  // 3) TTS — short sentence (Credits by characters)
  const tts = await call('tts', EP.tts, { method: 'POST', headers: jsonAuth, body: JSON.stringify({ model: 'qwen-audio-3.0-tts-plus', input: { text: '你好。', voice: 'longanlingxin', format: 'mp3', sample_rate: 22050 } }) })
  report.tts = { audioUrl: Boolean(tts.data?.output?.audio?.url), usage: tts.data?.usage ?? null }

  // 4) ASR — feed the speech just produced by TTS (the service rejects silence-only audio)
  const ttsAudioUrl = tts.data?.output?.audio?.url
  if (ttsAudioUrl) {
    const audioRes = await fetch(ttsAudioUrl, { signal: AbortSignal.timeout(TIMEOUT_MS) })
    const audioBytes = Buffer.from(await audioRes.arrayBuffer())
    const asrUrl = await call('asr(live-tts-url)', EP.image, { method: 'POST', headers: jsonAuth, body: JSON.stringify({ model: 'qwen-audio-3.0-asr-flash', input: { messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: ttsAudioUrl } }] }] }, parameters: { format: 'mp3' } }) })
    const asrB64 = await call('asr(live-tts-base64)', EP.image, { method: 'POST', headers: jsonAuth, body: JSON.stringify({ model: 'qwen-audio-3.0-asr-flash', input: { messages: [{ role: 'user', content: [{ type: 'input_audio', input_audio: { data: 'data:audio/mpeg;base64,' + audioBytes.toString('base64') } }] }] }, parameters: { format: 'mp3' } }) })
    report.asr = { url: { status: asrUrl.row.http, text: asrUrl.data?.output?.text ?? null, usage: asrUrl.data?.usage ?? null }, base64: { status: asrB64.row.http, text: asrB64.data?.output?.text ?? null, usage: asrB64.data?.usage ?? null } }
  } else report.asr = { skipped: true, reason: 'TTS returned no audio URL' }

  // 5) image — one small image (skip with --no-image)
  if (!NO_IMAGE) {
    const img = await call('image', EP.image, { method: 'POST', headers: jsonAuth, body: JSON.stringify({ model: 'qwen-image-3.0-pro', input: { messages: [{ role: 'user', content: [{ text: 'a small blue circle on white background' }] }] }, parameters: { size: '1024*1024' } }) })
    const imgUrl = img.data?.output?.choices?.[0]?.message?.content?.[0]?.image
    report.image = { hasUrl: Boolean(imgUrl), usage: img.data?.usage ?? null }
  }

  // 6) Responses built-in tools — tiny prompt with web_search declared (skip with --no-responses)
  if (!NO_RESPONSES) {
    const resp = await call('responses (web_search declared)', EP.responses, { method: 'POST', headers: jsonAuth, body: JSON.stringify({ model: 'qwen4-max', input: [{ role: 'user', content: '今天北京天气如何？请简短回答。' }], tools: [{ type: 'web_search' }], max_output_tokens: 64 }) })
    report.responses = { ok: resp.row.ok, bodySample: resp.row.ok ? 'received' : resp.row.error }
  }

  // 7) optional short video task
  if (WANT_VIDEO) {
    const v = await call('video-submit', EP.video, { method: 'POST', headers: { ...jsonAuth, 'X-DashScope-Async': 'enable' }, body: JSON.stringify({ model: 'happyhorse-1.1-t2v', input: { prompt: 'a white cat sleeping in the sun' }, parameters: { resolution: '480P', ratio: '16:9', duration: 3 } }) })
    const taskId = v.data?.output?.task_id
    report.video = { submitted: Boolean(taskId), taskId: taskId || null }
    if (taskId) { for (let i = 0; i < 20; i += 1) { await new Promise((r) => setTimeout(r, 15000)); const q = await call('video-query', EP.task + encodeURIComponent(taskId), { headers: auth }); const st = q.data?.output?.task_status; console.log('video status:', st); if (['SUCCEEDED', 'FAILED', 'CANCELED', 'UNKNOWN'].includes(st)) { report.video.status = st; report.video.videoUrl = Boolean(q.data?.output?.video_url); break } } }
  }
}

if (WANT_MCP) {
  if (!payg) console.log('MCP checks skipped: no PAYG key')
  else {
    report.mcp = []
    for (const service of MCP_SERVICES) {
      const url = `${MCP_HOST}/api/v1/mcps/${service}/mcp`
      const body = { jsonrpc: '2.0', id: 1, method: 'tools/list', params: {} }
      const r = await call(`mcp tools/list ${service}`, url, { method: 'POST', headers: { Authorization: 'Bearer ' + payg.value, 'Content-Type': 'application/json', Accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) })
      let tools = []
      const text = r.text || ''
      try { const j = JSON.parse(text); tools = (j?.result?.tools ?? []).map((t) => t.name) } catch { const m = /data:\s*(\{.*\})/.exec(text); if (m) { try { tools = (JSON.parse(m[1])?.result?.tools ?? []).map((t) => t.name) } catch { /* ignore */ } } }
      report.mcp.push({ service, http: r.row.http, ok: r.row.ok, tools })
    }
  }
}

if (reportFile) {
  try {
    writeFileSync(reportFile, JSON.stringify(report, null, 2) + '\n')
    console.log('report written:', reportFile)
  } catch (error) {
    console.error('could not write report:', error?.message ?? String(error))
    process.exit(1)
  }
}
const failed = report.checks.filter((c) => !c.ok).length
console.log(`summary: ${report.checks.length - failed}/${report.checks.length} checks ok${PAID ? '' : ' (zero-cost mode; re-run with --paid --yes for paid probes)'}`)
process.exit(failed > 0 ? 1 : 0)
