/**
 * Test isolation: every test that imports the bundle entry must set DSH_HOME to a
 * throwaway directory BEFORE index.js evaluates, otherwise the plugin's own budget
 * and catalog cache would be written into the user's real ~/.dsh/qwen-token-plan-allin.
 * Import this module first in those test files.
 */
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

process.env.DSH_HOME = mkdtempSync(join(tmpdir(), 'qwen-allin-home-'))
