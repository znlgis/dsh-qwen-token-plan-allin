import test from 'node:test'
import assert from 'node:assert/strict'
import { LlmError, resolveRetryPolicy, attributionHeaders, isQuotaExceededError, isContextWindowExceededError, normalizeApiKey } from '../lib/dsh-compat.js'

test('LlmError exposes own failure and code data properties', () => {
  const e = new LlmError('rate limited', 'RATE_LIMIT', { status: 429, providerRetryAfterMs: 1500, requestId: 'req_1' })
  assert.equal(e.code, 'RATE_LIMIT')
  assert.equal(e.failure.code, 'RATE_LIMIT')
  assert.equal(e.failure.status, 429)
  assert.equal(e.failure.providerRetryAfterMs, 1500)
  assert.equal(e.failure.requestId, 'req_1')
  assert.ok(Object.prototype.hasOwnProperty.call(e, 'failure'))
  assert.ok(Object.prototype.hasOwnProperty.call(e, 'code'))
})

test('retry policy resolves to the DSH 0.4 ResolvedRetryPolicy shape', () => {
  const r = resolveRetryPolicy(undefined)
  assert.equal(r.mode, 'normal')
  assert.equal(r.maxRetries, 5)
  assert.ok(r.retryableCodes.includes('RATE_LIMIT'))
  assert.equal(r.initialDelayMs, 500)
  const custom = resolveRetryPolicy({ mode: 'normal', maxRetries: 2, retryableCodes: ['STREAM_CLOSED'], backoff: { initialDelayMs: 1000, maxDelayMs: 5000, jitterRatio: 0.1 } })
  assert.equal(custom.maxRetries, 2)
  assert.equal(custom.maxDelayMs, 5000)
  assert.throws(() => resolveRetryPolicy({ mode: 'normal', maxRetries: 1, retryableCodes: [] }))
  assert.throws(() => resolveRetryPolicy({ mode: 'normal', backoff: { initialDelayMs: 9000, maxDelayMs: 100 } }))
})

test('attribution header and key validation', () => {
  const h = attributionHeaders()
  assert.match(h['user-agent'], /^deepseek-harness\/.*qwen-token-plan-allin/)
  assert.deepEqual(normalizeApiKey(' sk-sp-abc '), { ok: true, value: 'sk-sp-abc' })
  assert.equal(normalizeApiKey('  ').ok, false)
  assert.equal(normalizeApiKey('a\nb').reason, 'illegalCharacters')
})

test('error classifiers mirror DSH semantics', () => {
  assert.equal(isQuotaExceededError('insufficient_quota'), true)
  assert.equal(isQuotaExceededError('random network failure'), false)
  assert.equal(isContextWindowExceededError('maximum context length exceeded'), true)
})
