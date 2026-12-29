#!/usr/bin/env node
// Runs every DOM-free client self-test for @dsh-gis/dsh-qwen-token-plan-allin.
// Usage: node docs/client-tests/run.mjs   (from the package root)
import { spawnSync } from "node:child_process";
import { readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..");
// Discover every suite in this directory so a new *.test.mjs cannot be silently skipped.
const suites = readdirSync(here).filter((name) => name.endsWith(".test.mjs")).sort();
if (suites.length === 0) { console.error("No client test suites found in " + here); process.exit(1); }
let failed = 0;
for (const suite of suites) {
  process.stdout.write("── " + suite + " ... ");
  const res = spawnSync(process.execPath, [path.join(here, suite), root], { cwd: root, encoding: "utf8", timeout: 120_000 });
  if (res.status === 0) { process.stdout.write("PASS\n"); if (res.stdout.trim()) process.stdout.write(res.stdout.replace(/^/gm, "   ")); }
  else { failed += 1; process.stdout.write("FAIL\n"); process.stdout.write(res.stdout || ""); process.stderr.write(res.stderr || ""); process.stderr.write(res.error ? String(res.error) + "\n" : ""); if (res.error?.code === "ETIMEDOUT") process.stderr.write("suite timed out after 120s\n"); }
}
if (failed) { console.error("\n" + failed + " client test suite(s) failed"); process.exit(1); }
console.log("\nAll " + suites.length + " client test suites passed.");
