/**
 * Registers the unified media list tool `qwen_media_list` and its deprecated
 * alias `qwen_image_list` (kept for one release so existing prompts keep working).
 *
 * Both tools share one implementation and read the JSONL manifests
 * (`.manifest.jsonl`) the image, video and TTS tools append to. A record's `kind`
 * is `image`, `video` or `audio`; records written by the old image-only tool have
 * no `kind` and are treated as images. `qwen_media_list` without `output_dir`
 * aggregates the default media leaves (`qwen-images`, `qwen-videos`, `qwen-audio`
 * and the legacy `qwen-media-output`) under the session directory; passing
 * `output_dir` reads that one directory exactly like `qwen_image_list` does.
 *
 * @module dsh-qwen-token-plan-allin/tools/list
 */

import { readFile } from 'node:fs/promises'
import { join, resolve as resolvePath } from 'node:path'
import { LIST_TIMEOUT_MS, MANIFEST_FILE, MEDIA_DIR_LEAVES, MEDIA_KINDS } from '../config.js'
import { ImageArgsError } from '../errors.js'
import { isNonBlankString } from '../util.js'
import { outputDirectory, sessionDirectory } from '../workspace.js'

const KIND_FILTERS = ['all', ...MEDIA_KINDS]

/** Normalize a manifest record's kind; a legacy line without one is an image. */
function kindOf(record) {
  const kind = typeof record.kind === 'string' ? record.kind.trim().toLowerCase() : ''
  return kind === 'video' || kind === 'audio' ? kind : 'image'
}

/** Project one manifest record onto the stable list entry shape. */
function entryOf(record) {
  const entry = { kind: kindOf(record), file: record.file }
  if (isNonBlankString(record.prompt)) entry.prompt = record.prompt
  if (isNonBlankString(record.text)) entry.text = record.text
  if (isNonBlankString(record.model)) entry.model = record.model
  if (isNonBlankString(record.createdAt)) entry.createdAt = record.createdAt
  if (Number.isInteger(record.width)) entry.width = record.width
  if (Number.isInteger(record.height)) entry.height = record.height
  if (Number.isInteger(record.bytes)) entry.bytes = record.bytes
  if (isNonBlankString(record.format)) entry.format = record.format
  if (isNonBlankString(record.voice)) entry.voice = record.voice
  if (Number.isInteger(record.durationSeconds)) entry.durationSeconds = record.durationSeconds
  return entry
}

/**
 * Read one manifest defensively. A missing file is an empty ledger; a truncated
 * or hand-edited line is skipped so it cannot hide the rest.
 */
async function readManifest(directory) {
  const manifestPath = join(directory, MANIFEST_FILE)
  let text = ''
  try {
    text = await readFile(manifestPath, 'utf8')
  } catch (error) {
    if (error?.code !== 'ENOENT') throw error
    return { records: [], manifestPath }
  }
  const records = []
  for (const line of text.split(String.fromCharCode(10))) {
    if (line.trim() === '') continue
    try {
      const parsed = JSON.parse(line)
      if (parsed !== null && typeof parsed === 'object' && !Array.isArray(parsed)) records.push(parsed)
    } catch {
      // A hand-edited or truncated line must not hide the rest of the ledger.
    }
  }
  return { records, manifestPath }
}

/** Build the single-directory result shape (also the original qwen_image_list shape). */
function singleResult(directory, records, manifestPath, limit, kind) {
  const matching = kind === 'all' ? records : records.filter((record) => kindOf(record) === kind)
  const result = {
    directory,
    entries: matching.slice(-limit).map(entryOf),
    total: matching.length,
  }
  if (records.length > 0) result.manifestPath = manifestPath
  return result
}

/** Read one directory and build its result. */
async function listOneDirectory(directory, limit, kind) {
  const { records, manifestPath } = await readManifest(directory)
  return singleResult(directory, records, manifestPath, limit, kind)
}

/**
 * Aggregate the default media leaves under the session (or the configured
 * outputDir when all families share one directory). Records from different
 * directories are ordered by `createdAt` (newest last), preserving manifest order
 * within one directory when timestamps are absent.
 */
async function listMediaLeaves(ctx, config, exec, limit, kind) {
  const session = await sessionDirectory(ctx, exec)
  if (isNonBlankString(config.outputDir)) {
    const configured = await outputDirectory(ctx, config.outputDir, undefined, exec, 'qwen-images')
    return listOneDirectory(configured, limit, kind)
  }
  const directories = MEDIA_DIR_LEAVES.map((leaf) => join(session, leaf))
  const collected = []
  const manifests = []
  for (const directory of directories) {
    const { records, manifestPath } = await readManifest(directory)
    if (records.length > 0) manifests.push({ directory, manifestPath, count: records.length })
    for (const record of records) collected.push({ record, order: collected.length })
  }
  const matching = kind === 'all' ? collected : collected.filter(({ record }) => kindOf(record) === kind)
  const timestampOf = (entry) => (isNonBlankString(entry.record.createdAt) ? entry.record.createdAt : '')
  const ordered = matching.slice().sort((left, right) => {
    const a = timestampOf(left)
    const b = timestampOf(right)
    if (a !== b) return a < b ? -1 : 1
    return left.order - right.order
  })
  const result = {
    directory: session,
    directories,
    manifests,
    entries: ordered.slice(-limit).map(({ record }) => entryOf(record)),
    total: matching.length,
  }
  if (manifests.length === 1) result.manifestPath = manifests[0].manifestPath
  return result
}

/** Shared list-tool definition builder: `unified` selects the qwen_media_list behaviour. */
function buildListTool(ctx, config, options) {
  const { name, unified } = options
  return {
    name,
    description: unified
      ? 'List generated media (images, videos and audio) from the unified .manifest.jsonl ledger. '
        + 'Without output_dir, reads the default qwen-images, qwen-videos, qwen-audio and qwen-media-output directories under the session workspace and merges them newest last; '
        + 'with output_dir, reads that one directory. Filter with kind (all/image/video/audio) and cap the newest entries with limit. '
        + 'Legacy image-only records without kind are treated as images.'
      : 'Deprecated alias of qwen_media_list; kept for one release. List what qwen_image_generate already produced in an output directory: '
        + 'the entries of its .manifest.jsonl ledger (newest last), each with the file path, prompt, model and byte count. '
        + 'Use it to rediscover earlier generations without re-reading the workspace.',
    parameters: {
      type: 'object',
      additionalProperties: false,
      properties: {
        output_dir: {
          type: 'string',
          description: unified
            ? 'Directory holding the .manifest.jsonl ledger; relative paths resolve against the session directory and must stay inside the workspace. Omit it to merge the default media directories.'
            : 'Directory holding the .manifest.jsonl ledger; relative paths resolve against the session directory. Defaults to qwen-images under it.',
        },
        kind: {
          type: 'string',
          enum: KIND_FILTERS,
          description: 'Filter entries by media kind: all (default), image, video or audio.',
        },
        limit: {
          type: 'integer',
          description: 'How many of the newest entries to return, 1 through 50. Defaults to 10.',
        },
      },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        required: ['directory', 'entries', 'total'],
        properties: {
          directory: { type: 'string', description: 'Directory the ledger was read from (the session directory when the default media directories are merged).' },
          manifestPath: { type: 'string', description: 'Path of the ledger file (single-directory reads, or exactly one non-empty merged ledger).' },
          directories: { type: 'array', items: { type: 'string' }, description: 'Media directories considered when merging the default leaves.' },
          manifests: {
            type: 'array',
            description: 'One entry per non-empty merged ledger.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['directory', 'manifestPath', 'count'],
              properties: {
                directory: { type: 'string' },
                manifestPath: { type: 'string' },
                count: { type: 'integer' },
              },
            },
          },
          entries: {
            type: 'array',
            description: 'Newest entries last, each describing one generated file.',
            items: {
              type: 'object',
              additionalProperties: false,
              required: ['kind', 'file'],
              properties: {
                kind: { type: 'string', description: 'image, video or audio.' },
                file: { type: 'string', description: 'Saved file path.' },
                prompt: { type: 'string', description: 'Prompt that produced the file.' },
                text: { type: 'string', description: 'Spoken text of a synthesized audio entry.' },
                model: { type: 'string', description: 'Model that produced the file.' },
                createdAt: { type: 'string', description: 'ISO timestamp recorded with the entry.' },
                width: { type: 'integer', description: 'Pixel width, when recorded.' },
                height: { type: 'integer', description: 'Pixel height, when recorded.' },
                bytes: { type: 'integer', description: 'Saved byte size, when recorded.' },
                format: { type: 'string', description: 'Audio format, when recorded.' },
                voice: { type: 'string', description: 'TTS voice, when recorded.' },
                durationSeconds: { type: 'integer', description: 'Duration in seconds, when recorded.' },
              },
            },
          },
          total: { type: 'integer', description: 'How many entries the ledger holds in total (after kind filtering).' },
        },
      },
      render: (_args, value) => [{
        type: 'text',
        text: '<generatedFiles directory="' + value.directory + '" total="' + value.total + '">' + String.fromCharCode(10)
          + (value.entries.length === 0
            ? '(no entries)'
            : value.entries.map((entry) => '- [' + (entry.kind ?? 'image') + '] ' + entry.file
              + (entry.model === undefined ? '' : ' (' + entry.model + ')')).join(String.fromCharCode(10)))
          + String.fromCharCode(10) + '</generatedFiles>',
      }],
      presentationMeta: (_args, value) => ({ paths: value.entries.map((entry) => entry.file) }),
    },
    isConcurrencySafe: () => true,
    // One local ledger read (or a handful for the merged view): the declared
    // deadline only guards a stuck filesystem, never a legitimate call.
    timeoutMs: LIST_TIMEOUT_MS,
    async execute(args, exec) {
      const hasOutputDir = isNonBlankString(args?.output_dir)
      // The original image list always read one directory; the unified list only
      // merges the default leaves when no explicit directory was given.
      const directory = (!unified || hasOutputDir)
        ? await outputDirectory(ctx, config.outputDir, args?.output_dir, exec, 'qwen-images')
        : undefined
      const limit = args?.limit === undefined ? 10 : args.limit
      if (!Number.isInteger(limit) || limit < 1 || limit > 50) {
        throw new ImageArgsError('limit must be an integer from 1 to 50')
      }
      let kind = 'all'
      if (args?.kind !== undefined) {
        if (typeof args.kind !== 'string' || !KIND_FILTERS.includes(args.kind.trim().toLowerCase())) {
          throw new ImageArgsError('kind must be one of ' + KIND_FILTERS.join(', '))
        }
        kind = args.kind.trim().toLowerCase()
      }
      if (directory !== undefined) return listOneDirectory(directory, limit, kind)
      return listMediaLeaves(ctx, config, exec, limit, kind)
    },
    presentCall() {
      return { card: 'generic', title: unified ? 'List generated media' : 'List generated files', kind: 'other' }
    },
  }
}

/**
 * Register `qwen_media_list` and its deprecated alias `qwen_image_list`.
 * Returns one disposer that unregisters both.
 */
export function registerListTool(ctx, config) {
  const disposers = []
  try {
    const media = ctx.tools.register(buildListTool(ctx, config, { name: 'qwen_media_list', unified: true }))
    if (typeof media === 'function') disposers.push(media)
    const alias = ctx.tools.register(buildListTool(ctx, config, { name: 'qwen_image_list', unified: false }))
    if (typeof alias === 'function') disposers.push(alias)
  } catch (error) {
    for (const dispose of disposers.splice(0)) {
      try { dispose() } catch { /* registration already failed; keep the original error */ }
    }
    throw error
  }
  return () => {
    for (const dispose of disposers.splice(0)) {
      try { dispose() } catch { /* best effort */ }
    }
  }
}
