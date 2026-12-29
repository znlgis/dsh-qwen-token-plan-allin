/**
 * Hardening regressions for the media tool layer:
 *  - a dropped connection while downloading a generated image is wrapped as
 *    QWEN_IMAGE_NETWORK so the image retry policy retries it, and an abort is
 *    still surfaced as cancellation;
 *  - the image manifest records the size actually sent (including a size
 *    derived from a workspace reference image);
 *  - a finished video whose download fails keeps the task id in the actionable
 *    error, so the caller can re-download instead of paying for a new render;
 *  - a CDN error page returned with HTTP 200 is refused instead of saved as a
 *    video;
 *  - appending an empty manifest batch creates no file.
 */

import './_isolate.mjs'
import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { resolveConfig } from '../src/config.js'
import { downloadImage, downloadVideo } from '../src/http.js'
import { registerImageTool } from '../src/tools/image.js'
import { registerVideoTool } from '../src/tools/video.js'
import { appendManifest } from '../src/workspace.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-hardening-'))
after(async () => {
  await rm(root, { recursive: true, force: true })
})

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.alloc(32),
])

/** Build a 640x480 PNG header so reference-image shape derivation has real dimensions. */
function pngHeaderOf(width, height) {
  const buffer = Buffer.alloc(40)
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(buffer, 0)
  buffer.writeUInt32BE(width, 16)
  buffer.writeUInt32BE(height, 20)
  return buffer
}

const exec = { agent: { id: 'a', options: {}, session: {} }, signal: undefined }

test('a dropped connection while downloading an image is wrapped as retryable network failure', async () => {
  const dropped = async () => { throw new TypeError('fetch failed') }
  await assert.rejects(
    () => downloadImage('https://cdn.example/a.png', undefined, 1024, dropped),
    (error) => error.code === 'QWEN_IMAGE_NETWORK' && error.message.includes('before a response'),
  )
  // Cancellation keeps its shape so the caller can tell it apart from a failure.
  const aborted = async () => { const error = new Error('cancelled'); error.name = 'AbortError'; throw error }
  await assert.rejects(
    () => downloadImage('https://cdn.example/a.png', undefined, 1024, aborted),
    (error) => error.name === 'AbortError',
  )
})

test('image tool takes transport from deps and retries a dropped image download', async () => {
  const directory = join(root, 'image-retry-deps')
  await mkdir(directory, { recursive: true })
  const tools = {}
  const ctx = {
    get: (service) => {
      if (service === 'credentials') return { resolve: async () => ({ value: 'sk-sp-test' }) }
      if (service === 'workingDirectory') return { ensure: async () => directory }
      return undefined
    },
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  let downloads = 0
  registerImageTool(ctx, resolveConfig({}), {
    fetch: async (url, init) => {
      if (init?.body) {
        return new Response(JSON.stringify({
          request_id: 'r-1',
          output: { choices: [{ message: { content: [{ image: 'https://cdn.example/flaky.png' }] } }] },
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      downloads += 1
      if (downloads === 1) throw new TypeError('socket hang up')
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
    },
  })
  const result = await tools.qwen_image_generate.execute({ prompt: 'a cat' }, exec)
  assert.equal(downloads, 2, 'the first dropped download should be retried once')
  assert.equal(result.images.length, 1)
  assert.equal(result.images[0].path.endsWith('.png'), true)
})

test('the image manifest records the effective derived size, not the default', async () => {
  const directory = join(root, 'derived-size')
  await mkdir(join(directory, 'refs'), { recursive: true })
  await writeFile(join(directory, 'refs', 'wide.png'), pngHeaderOf(800, 450))
  const requests = []
  const tools = {}
  const ctx = {
    get: (service) => {
      if (service === 'credentials') return { resolve: async () => ({ value: 'sk-sp-test' }) }
      if (service === 'workingDirectory') return { ensure: async () => directory }
      return undefined
    },
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  registerImageTool(ctx, resolveConfig({}), {
    fetch: async (url, init) => {
      if (init?.body) {
        requests.push(JSON.parse(init.body))
        return new Response(JSON.stringify({
          request_id: 'r-2',
          output: { choices: [{ message: { content: [{ image: 'https://cdn.example/wide.png' }] } }] },
        }), { status: 200, headers: { 'content-type': 'application/json' } })
      }
      return new Response(PNG, { status: 200, headers: { 'content-type': 'image/png' } })
    },
  })
  const result = await tools.qwen_image_generate.execute({ prompt: 'keep the shape', image_paths: ['refs/wide.png'] }, exec)
  const sentSize = requests[0].parameters.size
  assert.notEqual(sentSize, '1024*1024', 'the derived size should differ from the default')
  const manifest = (await readFile(join(directory, 'qwen-images', '.manifest.jsonl'), 'utf8'))
    .trim().split(String.fromCharCode(10)).map((line) => JSON.parse(line))
  assert.equal(manifest[0].file, result.images[0].path)
  assert.equal(manifest[0].size, sentSize, 'the manifest should record the size that was actually sent')
})

test('a failed video download keeps the task id in the actionable error', async () => {
  const directory = join(root, 'video-download-fail')
  await mkdir(directory, { recursive: true })
  const tools = {}
  const calls = []
  const ctx = {
    get: (service) => {
      if (service === 'credentials') return { resolve: async () => ({ value: 'sk-sp-test' }) }
      if (service === 'workingDirectory') return { ensure: async () => directory }
      return undefined
    },
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  const fetchImpl = async (url, init) => {
    const target = String(url)
    calls.push({ target, init })
    if (target.endsWith('/video-synthesis')) {
      return new Response(JSON.stringify({ output: { task_id: 'task-saved' } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    if (target.includes('/tasks/task-saved')) {
      return new Response(JSON.stringify({ output: { task_status: 'SUCCEEDED', video_url: 'https://cdn.example/v.mp4' } }), { status: 200, headers: { 'content-type': 'application/json' } })
    }
    return new Response('expired', { status: 404, headers: { 'content-type': 'text/plain' } })
  }
  registerVideoTool(ctx, resolveConfig({}), { fetch: fetchImpl })
  await assert.rejects(
    () => tools.qwen_video_generate.execute({ prompt: 'a cat', wait_seconds: 1 }, exec),
    (error) => {
      assert.equal(error.code, 'QWEN_VIDEO_DOWNLOAD_FAILED')
      assert.equal(error.status, 404)
      assert.equal(error.message.includes('https://cdn.example/v.mp4'), true)
      assert.equal(error.message.includes('task_id "task-saved"'), true, 'the error must name the task id and how to resume')
      return true
    },
  )
  // The submission was sent once; reusing the task id must not resubmit.
  assert.equal(calls.filter((call) => call.target.endsWith('/video-synthesis')).length, 1)
  const ledger = JSON.parse(await readFile(join(directory, 'qwen-videos', '.pending-tasks.json'), 'utf8'))
  assert.equal(Object.hasOwn(ledger, 'task-saved'), true)
})

test('a CDN error page returned with HTTP 200 is refused as a video', async () => {
  const html = '<!doctype html><html><body>Access Denied</body></html>'
  const fetchImpl = async () => new Response(html, { status: 200, headers: { 'content-type': 'text/html' } })
  await assert.rejects(
    () => downloadVideo('https://cdn.example/v.mp4', undefined, 1024, fetchImpl),
    (error) => error.code === 'QWEN_VIDEO_DOWNLOAD_FAILED' && error.message.includes('error page'),
  )
})

test('appending an empty manifest batch creates no file', async () => {
  const directory = join(root, 'empty-manifest')
  await mkdir(directory, { recursive: true })
  const file = await appendManifest(directory, [])
  await assert.rejects(() => stat(file), (error) => error.code === 'ENOENT')
})
