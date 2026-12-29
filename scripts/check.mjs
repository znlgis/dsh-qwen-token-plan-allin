#!/usr/bin/env node
/** Syntax-check every JS/MJS file shipped by the package (node --check). */
import { execFileSync } from 'node:child_process'
import { readdirSync, statSync } from 'node:fs'
import path from 'node:path'
const roots = ['index.js', 'client.js', 'lib', 'src', 'scripts', 'test', 'realtime']
const files = []
const walk = (p) => {
  let st; try { st = statSync(p) } catch { return }
  if (st.isDirectory()) { for (const n of readdirSync(p)) walk(path.join(p, n)) }
  else if (/\.(mjs|js|cjs)$/.test(p)) files.push(p)
}
for (const r of roots) walk(r)
files.sort(); let bad = 0
for (const f of files) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }) }
  catch (e) { bad += 1; console.error('SYNTAX FAIL', f); console.error(String(e.stderr || e.message).slice(0, 600)) }
}
console.log(`syntax: ${files.length - bad}/${files.length} files ok`)
process.exit(bad ? 1 : 0)
