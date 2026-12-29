/**
 * Package manifest contract for the DSH release this plugin targets.
 *
 * DSH refuses a bundle whose engines.dsh rejects the running version, so these
 * checks keep the declared range, the release version and the packaged bundle
 * resources in step with the compatibility claim documented in README/CHANGELOG.
 */

import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile, stat } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const manifest = JSON.parse(await readFile(join(root, 'package.json'), 'utf8'))

test('the manifest names this package, its version and the DSH 0.4 line', () => {
  assert.equal(manifest.name, '@dsh-gis/dsh-qwen-token-plan-allin')
  assert.equal(manifest.version, '0.1.0')
  assert.equal(manifest.engines.dsh, '>=0.4.0-rc.1 <0.5.0-0')
  assert.equal(manifest.engines.node, '>=20.10')
  assert.equal(manifest.type, 'module')
})

test('the bundle patch points at this package and its config row', async () => {
  assert.equal(manifest.dsh.bundle.patch, './cordis.patch.yml')
  const patch = await readFile(join(root, manifest.dsh.bundle.patch), 'utf8')
  assert.match(patch, new RegExp('id: qwen-token-plan-allin'))
  assert.match(patch, new RegExp('name: ' + JSON.stringify(manifest.name)))
  // The migrated media toolset no longer registers under the old image-generate row.
  assert.equal(patch.includes('dsh-qwen-image-generate'), false)
})

test('runtime, client, assets and docs are exported and packaged', async () => {
  assert.equal(manifest.exports['.'], './' + manifest.main)
  assert.equal(manifest.exports['./client'], './client.js')
  assert.equal(manifest.exports['./package.json'], './package.json')
  assert.equal(manifest.exports['./locale/*.json'], './locale/*.json')
  assert.equal(manifest.exports['./icon'], './' + manifest.icon)
  for (const entry of ['index.js', 'client.js', 'src/', 'lib/', 'skill/', 'cordis.patch.yml', 'locale/*.json', 'icon.svg', 'README.md', 'docs/', 'THIRD_PARTY_NOTICES.md']) {
    assert.equal(manifest.files.includes(entry), true, entry + ' must be packaged')
  }
  // The image-generate CHANGELOG was not carried into the unified package.
  assert.equal(manifest.files.includes('CHANGELOG.md'), false)
  await stat(join(root, 'index.js'))
  await stat(join(root, 'client.js'))
  await stat(join(root, 'icon.svg'))
  assert.equal(manifest.icon, 'icon.svg')
})

test('the bundle declares its web client and both locale catalogs are valid JSON', async () => {
  assert.equal(manifest.dsh.client.platform, 'web')
  assert.equal(manifest.dsh.client.immediately, true)
  for (const locale of ['en', 'zh']) {
    const messages = JSON.parse(await readFile(join(root, 'locale', locale + '.json'), 'utf8'))
    assert.equal(typeof messages.meta.title, 'string')
    assert.equal(messages.meta.title.length > 0, true)
    assert.equal(messages.meta.description.length > 0, true)
  }
})

test('the media tool module is shipped and the test scripts keep their entry points', async () => {
  await stat(join(root, 'src', 'register.js'))
  await stat(join(root, 'src', 'tools', 'tts.js'))
  await stat(join(root, 'src', 'tools', 'asr.js'))
  await stat(join(root, 'src', 'tools', 'list.js'))
  assert.equal(manifest.scripts['test:media'], 'node scripts/media-test.mjs')
  assert.equal(manifest.scripts.test, 'node scripts/test.mjs')
})
