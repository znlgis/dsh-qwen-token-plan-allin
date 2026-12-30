/**
 * /qwen-status shows the remaining Credits percentage using the same convention
 * as the console ("剩余 X (Y%)"): remaining / total, one decimal place.
 */
import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

process.env.DSH_HOME = mkdtempSync(path.join(os.tmpdir(), 'qwen-status-percent-'))
const { apply } = await import('../lib/app.js')

function makeCtx() {
  const state = { routes: [], disposers: [], commands: [] }
  const ctx = {
    logger: { info() {}, warn() {}, error() {}, debug() {} },
    fiber: { entry: { id: 'qwen-token-plan-allin', options: { id: 'qwen-token-plan-allin' } } },
    llm: { registerAdapter() { return () => {}; }, listProviders: () => [] },
    tools: { register() { return () => {}; } },
    on() { return () => {}; },
    emit() {},
    effect(fn) { const d = fn(); if (typeof d === 'function') state.disposers.push(d); return d },
    get(key) {
      if (key === 'credentials') return undefined
      if (key === 'webServer') return state.webServer
      if (key === 'commands') return { register(cmd) { state.commands.push(cmd); return () => {} } }
      return undefined
    },
    inject(deps, cb) { if (deps.includes('webServer') || deps.includes('commands')) cb(ctx) },
  }
  state.webServer = { register(route) { state.routes.push(route); return () => {} } }
  return { ctx, state }
}

test('/qwen-status prints the remaining percentage with one decimal', async () => {
  const { ctx, state } = makeCtx()
  apply(ctx, { plan: 'personal-pro', consoleAuth: false, registerProvider: false, proxy: 'none' })
  const cmd = state.commands.find((c) => c.name === 'qwen-status')
  assert.ok(cmd, 'qwen-status command registered')
  // A legacy ledger with estimated Credits (68,000 / 80,000 = 85.0%) is enough to
  // exercise the formatting path without hitting the network.
  const r = await cmd.handler({})
  assert.equal(r.kind, 'success')
  assert.match(r.text, /Credits: 剩余 [\d,]+\.\d{2} \(\d+\.\d%\) \/ [\d,]+\.\d{2}（已用 [\d,]+\.\d{2}）/)
  for (const d of state.disposers) { try { d() } catch {} }
})
