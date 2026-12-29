#!/usr/bin/env node
/** Syntax-check every JS/MJS file shipped by the package (node --check). */
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const roots = ['index.js', 'client.js', 'lib', 'src', 'scripts', 'test', 'realtime', 'docs/client-tests']
const files = []
const walk = (p) => {
  const abs = path.isAbsolute(p) ? p : path.join(ROOT, p)
  let st; try { st = statSync(abs) } catch { return }
  if (st.isDirectory()) { for (const n of readdirSync(abs)) walk(path.join(abs, n)) }
  else if (/\.(mjs|js|cjs)$/.test(abs)) files.push(abs)
}
for (const r of roots) walk(r)
files.sort(); let bad = 0
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { cwd: ROOT, stdio: 'pipe' }) }
  catch (e) { bad += 1; console.error('SYNTAX FAIL', f); console.error(String(e.stderr || e.message).slice(0, 600)) }
}
const relative = (f) => path.relative(ROOT, f).split(path.sep).join('/')
console.log(`syntax: ${files.length - bad}/${files.length} files ok`)
process.exit(bad ? 1 : 0)
