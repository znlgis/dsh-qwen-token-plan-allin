/**
 * Unified media list tests: qwen_media_list reads image/video/audio manifests
 * (including legacy image-only lines), filters by kind and merges the default
 * leaves; qwen_image_list stays a compatible deprecated alias sharing the code.
 */

import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { registerListTool } from '../src/tools/list.js'
import { resolveConfig } from '../src/config.js'

const root = await mkdtemp(join(tmpdir(), 'qwen-media-list-'))
after(async () => { await rm(root, { recursive: true, force: true }) })

const dir = (name) => join(root, name)
const writeManifest = async (name, lines) => {
  const directory = dir(name)
  await mkdir(directory, { recursive: true })
  await writeFile(join(directory, '.manifest.jsonl'), lines.join('\n') + '\n')
  return directory
}

const makeTools = (rawConfig = {}) => {
  const tools = {}
  const ctx = {
    get: (name) => (name === 'workingDirectory' ? { ensure: async () => root } : undefined),
    tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
  }
  const dispose = registerListTool(ctx, resolveConfig(rawConfig))
  return { tools, dispose }
}
const exec = { agent: { id: 'a', options: {}, session: {} }, signal: undefined }

test('both tools register from the shared implementation and keep their presentations', () => {
  const { tools, dispose } = makeTools()
  assert.equal(tools.qwen_media_list.name, 'qwen_media_list')
  assert.equal(tools.qwen_image_list.name, 'qwen_image_list')
  assert.equal(typeof tools.qwen_media_list.execute, 'function')
  assert.equal(typeof tools.qwen_image_list.execute, 'function')
  assert.deepEqual(tools.qwen_image_list.presentCall(), { card: 'generic', title: 'List generated files', kind: 'other' })
  assert.deepEqual(tools.qwen_media_list.presentCall(), { card: 'generic', title: 'List generated media', kind: 'other' })
  assert.equal(tools.qwen_media_list.isConcurrencySafe(), true)
  assert.equal(tools.qwen_image_list.isConcurrencySafe(), true)
  // The alias advertises its deprecation; the unified tool is the primary name.
  assert.match(tools.qwen_image_list.description, /Deprecated alias of qwen_media_list/u)
  assert.match(tools.qwen_media_list.description, /images, videos and audio/u)
  assert.equal(typeof dispose, 'function')
})

test('qwen_media_list merges the default media directories newest last and filters kinds', async () => {
  await writeManifest('qwen-images', [
    JSON.stringify({ kind: 'image', file: '/img-1.png', prompt: 'first', model: 'wan2.7-image-pro', createdAt: '2026-01-01T00:00:01Z', width: 10, height: 20, bytes: 30 }),
    JSON.stringify({ kind: 'image', file: '/img-2.png', prompt: 'second', model: 'qwen-image-3.0-pro', createdAt: '2026-01-01T00:00:04Z', bytes: 40 }),
  ])
  await writeManifest('qwen-videos', [
    JSON.stringify({ kind: 'video', file: '/vid-1.mp4', prompt: 'a cat', model: 'wan3.0-video', createdAt: '2026-01-01T00:00:02Z', bytes: 50, durationSeconds: 5 }),
  ])
  await writeManifest('qwen-audio', [
    JSON.stringify({ kind: 'audio', file: '/aud-1.mp3', text: 'hello world', model: 'qwen-audio-3.0-tts-plus', format: 'mp3', voice: 'v1', bytes: 60, createdAt: '2026-01-01T00:00:03Z' }),
  ])
  const { tools } = makeTools()
  const listed = await tools.qwen_media_list.execute({}, exec)
  assert.equal(listed.total, 4)
  assert.equal(listed.directory, root)
  assert.deepEqual(listed.directories, ['qwen-images', 'qwen-videos', 'qwen-audio', 'qwen-media-output'].map((leaf) => join(root, leaf)))
  assert.deepEqual(listed.entries.map((entry) => entry.file), ['/img-1.png', '/vid-1.mp4', '/aud-1.mp3', '/img-2.png'])
  assert.deepEqual(listed.entries.map((entry) => entry.kind), ['image', 'video', 'audio', 'image'])
  assert.equal(listed.manifests.length, 3)
  assert.equal(listed.manifests.every((row) => typeof row.manifestPath === 'string' && row.count === 1 || row.count === 2), true)
  // Audio entries expose the TTS fields the old image list never had.
  const audio = listed.entries.find((entry) => entry.kind === 'audio')
  assert.deepEqual(audio, { kind: 'audio', file: '/aud-1.mp3', text: 'hello world', model: 'qwen-audio-3.0-tts-plus', createdAt: '2026-01-01T00:00:03Z', bytes: 60, format: 'mp3', voice: 'v1' })
  const video = listed.entries.find((entry) => entry.kind === 'video')
  assert.equal(video.durationSeconds, 5)

  const images = await tools.qwen_media_list.execute({ kind: 'image' }, exec)
  assert.deepEqual(images.entries.map((entry) => entry.file), ['/img-1.png', '/img-2.png'])
  assert.equal(images.total, 2)
  const videos = await tools.qwen_media_list.execute({ kind: 'video' }, exec)
  assert.deepEqual(videos.entries.map((entry) => entry.file), ['/vid-1.mp4'])
  const audioOnly = await tools.qwen_media_list.execute({ kind: 'audio' }, exec)
  assert.deepEqual(audioOnly.entries.map((entry) => entry.file), ['/aud-1.mp3'])
  const all = await tools.qwen_media_list.execute({ kind: 'all' }, exec)
  assert.equal(all.total, 4)
  assert.deepEqual((await tools.qwen_media_list.execute({ limit: 2 }, exec)).entries.map((entry) => entry.file), ['/aud-1.mp3', '/img-2.png'])
  assert.equal((await tools.qwen_media_list.execute({ limit: 2 }, exec)).total, 4, 'total counts every matching entry, not just the page')
})

test('qwen_media_list treats legacy lines without kind as images and skips broken lines', async () => {
  await writeManifest('legacy-media', [
    JSON.stringify({ file: '/old-1.png', prompt: 'legacy image', model: 'wan2.7-image' }),
    '{not json',
    JSON.stringify({ kind: 'video', file: '/old-2.mp4' }),
    JSON.stringify([]),
    JSON.stringify({ kind: 'AUDIO', file: '/old-3.mp3', format: 'wav', bytes: '9' }),
  ])
  const { tools } = makeTools()
  const listed = await tools.qwen_media_list.execute({ output_dir: 'legacy-media' }, exec)
  assert.equal(listed.directory, join(root, 'legacy-media'))
  assert.equal(listed.manifestPath, join(root, 'legacy-media', '.manifest.jsonl'))
  assert.deepEqual(listed.entries.map((entry) => [entry.kind, entry.file]), [['image', '/old-1.png'], ['video', '/old-2.mp4'], ['audio', '/old-3.mp3']])
  assert.equal(listed.entries[2].bytes, undefined, 'non-integer bytes are dropped')
  assert.equal(listed.total, 3)
  assert.equal(listed.manifests, undefined, 'a single directory keeps the original shape')
  const onlyImages = await tools.qwen_media_list.execute({ output_dir: 'legacy-media', kind: 'image' }, exec)
  assert.deepEqual(onlyImages.entries.map((entry) => entry.file), ['/old-1.png'])
  assert.equal(onlyImages.total, 1)
})

test('a missing manifest is an empty ledger and bad filters are rejected', async () => {
  // A fresh session directory so earlier fixtures in the shared root do not leak in.
  const freshRoot = await mkdtemp(join(tmpdir(), 'qwen-media-list-empty-'))
  try {
    const tools = {}
    const ctx = {
      get: (name) => (name === 'workingDirectory' ? { ensure: async () => freshRoot } : undefined),
      tools: { register: (definition) => { tools[definition.name] = definition; return () => {} } },
    }
    registerListTool(ctx, resolveConfig({}))
    const empty = await tools.qwen_media_list.execute({}, exec)
  assert.equal(empty.entries.length, 0)
  assert.equal(empty.total, 0)
  assert.equal(empty.directory, freshRoot)
  assert.deepEqual(empty.manifests, [])
  assert.deepEqual(await tools.qwen_media_list.execute({ output_dir: 'nothing-here' }, exec), { directory: join(freshRoot, 'nothing-here'), entries: [], total: 0 })
  for (const kind of ['bogus', 5, '', 'pictures', 'video/audio']) {
    await assert.rejects(() => tools.qwen_media_list.execute({ kind }, exec), (error) => error.code === 'INVALID_ARGS', String(kind))
  }
  // Kind values are normalized for case and surrounding whitespace.
  assert.equal((await tools.qwen_media_list.execute({ kind: ' Audio ' }, exec)).total, 0)
  for (const limit of [0, 51, 1.5, '5']) {
    await assert.rejects(() => tools.qwen_media_list.execute({ limit }, exec), (error) => error.code === 'INVALID_ARGS', String(limit))
  }
  await assert.rejects(() => tools.qwen_media_list.execute({ output_dir: '../escape' }, exec), (error) => error.code === 'INVALID_ARGS')
  } finally {
    await rm(freshRoot, { recursive: true, force: true })
  }
})

test('qwen_image_list keeps the original behaviour and result shape', async () => {
  await writeManifest('qwen-images', [])
  // Replace the ledger with the legacy fixture so counts are deterministic.
  await writeManifest('alias-images', [
    JSON.stringify({ kind: 'image', file: '/a.png', prompt: 'a cat', model: 'm', createdAt: '2026-01-01', width: 10, height: 20, bytes: 30 }),
    JSON.stringify({ file: '/b.png' }),
  ])
  const { tools } = makeTools()
  const listed = await tools.qwen_image_list.execute({ output_dir: 'alias-images' }, exec)
  assert.equal(listed.total, 2)
  assert.equal(listed.manifestPath, join(root, 'alias-images', '.manifest.jsonl'))
  assert.deepEqual(listed.entries[0], { kind: 'image', file: '/a.png', prompt: 'a cat', model: 'm', createdAt: '2026-01-01', width: 10, height: 20, bytes: 30 })
  assert.deepEqual(listed.entries[1], { kind: 'image', file: '/b.png' })
  assert.deepEqual(await tools.qwen_image_list.execute({ output_dir: 'missing-dir' }, exec), { directory: join(root, 'missing-dir'), entries: [], total: 0 })
  // Without output_dir the alias keeps reading qwen-images only.
  const defaultRead = await tools.qwen_image_list.execute({}, exec)
  assert.equal(defaultRead.directory, join(root, 'qwen-images'))
  assert.deepEqual(defaultRead.entries, [])
  assert.equal((await tools.qwen_image_list.execute({ output_dir: 'alias-images', limit: 1 }, exec)).entries.length, 1)
  for (const limit of [0, 51, 1.5, '5']) {
    await assert.rejects(() => tools.qwen_image_list.execute({ output_dir: 'alias-images', limit }, exec), (error) => error.code === 'INVALID_ARGS')
  }
  assert.deepEqual(tools.qwen_image_list.output.presentationMeta({}, { entries: [{ file: '/a.png' }] }), { paths: ['/a.png'] })
})

test('qwen_media_list can filter the alias-style single directory by kind too', async () => {
  await writeManifest('single-mixed', [
    JSON.stringify({ kind: 'video', file: '/v.mp4', model: 'wan3.0-video' }),
    JSON.stringify({ kind: 'audio', file: '/a.mp3', model: 'qwen-audio-3.0-tts-plus' }),
  ])
  const { tools } = makeTools()
  const listed = await tools.qwen_media_list.execute({ output_dir: 'single-mixed', kind: 'video' }, exec)
  assert.deepEqual(listed.entries.map((entry) => entry.file), ['/v.mp4'])
  assert.equal(listed.manifestPath, join(root, 'single-mixed', '.manifest.jsonl'))
})

test('a configured outputDir means every media family lives in one directory', async () => {
  const configured = await writeManifest('shared-out', [
    JSON.stringify({ kind: 'image', file: '/i.png', createdAt: '2026-01-01T00:00:01Z' }),
    JSON.stringify({ kind: 'audio', file: '/a.mp3', createdAt: '2026-01-01T00:00:02Z' }),
  ])
  const { tools } = makeTools({ outputDir: 'shared-out' })
  const listed = await tools.qwen_media_list.execute({}, exec)
  assert.equal(listed.directory, configured)
  assert.equal(listed.manifestPath, join(configured, '.manifest.jsonl'))
  assert.deepEqual(listed.entries.map((entry) => entry.file), ['/i.png', '/a.mp3'])
  assert.equal(listed.total, 2)
  assert.equal(listed.manifests, undefined)
})

test('the legacy qwen-media-output directory is read only and merged', async () => {
  await writeManifest('qwen-media-output', [
    JSON.stringify({ kind: 'image', file: '/legacy.png', createdAt: '2025-12-31T00:00:00Z' }),
  ])
  const { tools } = makeTools()
  const listed = await tools.qwen_media_list.execute({ kind: 'image' }, exec)
  assert.equal(listed.entries.some((entry) => entry.file === '/legacy.png'), true)
  assert.equal(listed.total, 1)
})

test('the renderer prints each kind and reports an empty ledger', () => {
  const { tools } = makeTools()
  const empty = tools.qwen_media_list.output.render({}, { directory: '/d', entries: [], total: 0 })
  assert.equal(empty[0].text.includes('(no entries)'), true)
  const filled = tools.qwen_media_list.output.render({}, {
    directory: '/d',
    total: 3,
    entries: [{ kind: 'image', file: '/a.png', model: 'm' }, { kind: 'video', file: '/b.mp4' }, { kind: 'audio', file: '/c.mp3', model: 'qwen-audio-3.0-tts-plus' }],
  })
  assert.equal(filled[0].text.includes('- [image] /a.png (m)'), true)
  assert.equal(filled[0].text.includes('- [video] /b.mp4'), true)
  assert.equal(filled[0].text.includes('- [audio] /c.mp3 (qwen-audio-3.0-tts-plus)'), true)
})

test('the disposer unregisters both list tools', () => {
  const tools = {}
  const removed = []
  const ctx = {
    get: (name) => (name === 'workingDirectory' ? { ensure: async () => root } : undefined),
    tools: { register: (definition) => { tools[definition.name] = definition; return () => { removed.push(definition.name); delete tools[definition.name] } } },
  }
  const dispose = registerListTool(ctx, resolveConfig({}))
  assert.deepEqual(Object.keys(tools).sort(), ['qwen_image_list', 'qwen_media_list'])
  dispose()
  assert.deepEqual(Object.keys(tools), [])
  assert.deepEqual(removed.sort(), ['qwen_image_list', 'qwen_media_list'])
})
