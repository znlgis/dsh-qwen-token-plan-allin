import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// Static i18n audit: the hand-written COPY dictionary inside client.js must stay in
// lockstep with locale/zh.json + locale/en.json (keys, values, placeholders), every
// literal t("...") key used by the client must exist in both languages, and no
// user-facing Chinese text may bypass the dictionary in the English UI.
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const src = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");

function extractCopy(source) {
  const start = source.indexOf("var COPY = {");
  assert.ok(start !== -1, "COPY literal found");
  const end = source.indexOf("// ── Small, side-effect free helpers", start);
  assert.ok(end !== -1, "COPY literal end marker found");
  const literal = source.slice(start + "var COPY = ".length, end).trim().replace(/;\s*$/, "");
  return new Function("return (" + literal + ")")();
}
function flattenLocale(json) {
  const out = {};
  for (const [section, values] of Object.entries(json)) {
    if (section === "meta") continue;
    assert.equal(typeof values, "object", "locale section " + section + " must be an object");
    for (const [key, value] of Object.entries(values)) {
      assert.equal(typeof value, "string", "locale value " + section + "." + key + " must be a string");
      out[key] = value;
    }
  }
  return out;
}
const COPY = extractCopy(src);
assert.deepEqual(Object.keys(COPY).sort(), ["en", "zh"], "COPY has zh and en dictionaries");
const en = JSON.parse(fs.readFileSync(path.join(ROOT, "locale/en.json"), "utf8"));
const zh = JSON.parse(fs.readFileSync(path.join(ROOT, "locale/zh.json"), "utf8"));
const enUi = flattenLocale(en);
const zhUi = flattenLocale(zh);

for (const lang of ["zh", "en"]) {
  const copy = COPY[lang];
  const locale = lang === "zh" ? zhUi : enUi;
  assert.deepEqual(Object.keys(copy).sort(), Object.keys(locale).sort(), lang + ": COPY and locale keys must match exactly");
  for (const key of Object.keys(copy)) {
    assert.equal(copy[key], locale[key], lang + ": value drift for " + key);
    assert.ok(copy[key].trim().length > 0, lang + ": empty copy for " + key);
  }
}
assert.deepEqual(Object.keys(zhUi).sort(), Object.keys(enUi).sort(), "locale zh/en keys must match");
for (const key of Object.keys(zhUi)) {
  assert.equal(typeof enUi[key], "string", "en value for " + key);
  assert.ok(enUi[key].trim().length > 0, "en value for " + key + " must not be empty");
}

// Placeholder parity: {name} tokens must match across languages so interpolation never
// silently drops a value in one UI language.
const placeholders = (value) => [...String(value).matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
for (const key of Object.keys(COPY.zh)) {
  assert.deepEqual(placeholders(COPY.zh[key]), placeholders(COPY.en[key]), "placeholder mismatch for " + key);
}

// Every literal t("key") call must resolve in both dictionaries.
const used = new Set([...src.matchAll(/\bt\("([a-z][a-zA-Z0-9_.-]*)"\)/g)].map((m) => m[1]));
assert.ok(used.size > 200, "expected 200+ literal t() keys, found " + used.size);
for (const key of used) {
  assert.ok(key in COPY.zh, "t(\"" + key + "\") missing from COPY.zh");
  assert.ok(key in COPY.en, "t(\"" + key + "\") missing from COPY.en");
}

// Dynamic key families built at runtime (tabs.X, source.X, charge.X, ...).
const families = {
  "tabs.": ["overview", "credentials", "models", "policy", "harness", "media", "voice", "diagnostics"],
  "source.": ["gateway", "estimated", "fallback", "unknown", "credential", "environment", "alias", "none"],
  "charge.": ["equity", "paid", "credits", "budget", "paused", "unknown"],
  "harness.state.": ["ready", "connecting", "failed", "disabled", "waiting-credentials", "unknown"],
  "harness.reason.": ["off", "no-manager", "no-key", "ok", "paused", "none-mounted", "team-unsupported", "plan-ineligible", "init-failed"],
  "policy.budget.": ["image_generation", "tts", "asr", "search_pro", "vertical_search", "webfetch", "code_interpreter"],
  "refresh.scope.": ["plan", "equities", "models"],
};
for (const [prefix, suffixList] of Object.entries(families)) {
  for (const suffix of suffixList) {
    const key = prefix + suffix;
    assert.ok(key in COPY.zh && key in COPY.en, "dynamic key " + key + " missing from COPY");
  }
}
// Removed service free-quota layer and live-verification prompt keys must stay gone from
// the dictionaries, the locale files, and the client source. (overview.byService is also
// removed: usage.byService remains accepted from legacy payloads but is not rendered.)
const deletedKeys = [
  "charge.service",
  "refresh.scope.serviceQuotas",
  "badge.quotaTitle",
  "panel.notLive",
  "overview.byService",
  "overview.quotasLayer",
  "overview.emptyQuotas",
  "overview.expiresAt",
  "diagnostics.testedLive",
  "diagnostics.notTestedLive",
];
for (const key of deletedKeys) {
  assert.ok(!(key in COPY.zh), "removed key " + key + " still in COPY.zh");
  assert.ok(!(key in COPY.en), "removed key " + key + " still in COPY.en");
  assert.ok(!(key in zhUi), "removed key " + key + " still in locale/zh.json");
  assert.ok(!(key in enUi), "removed key " + key + " still in locale/en.json");
  assert.ok(!src.includes('"' + key + '"'), "removed key " + key + " is still referenced by client.js");
}
// The overview quota copy must describe only the Token Plan benefit layer.
for (const lang of ["zh", "en"]) {
  for (const key of ["overview.harnessTitle", "overview.harnessHint", "overview.equitiesLayer"]) {
    const value = COPY[lang][key];
    assert.ok(value && value.trim().length > 0, lang + ": " + key + " non-empty");
    assert.ok(!/两层|第一层|第二层|服务免费|服务自带|two-layer|layer 1|layer 2/i.test(value), lang + ": " + key + " must not mention a two-layer/service quota: " + value);
  }
  assert.ok(!/两层|服务免费|two-layer|service free/i.test(JSON.stringify(lang === "zh" ? zhUi : enUi)), lang + ": no stale two-layer/service-quota copy in dictionary");
  assert.ok(!/联调验证|live-verified/i.test(JSON.stringify(lang === "zh" ? zhUi : enUi)), lang + ": no live-verification prompt copy in dictionary");
}
// The Host emits these mcp.reason values (lib/mcp-equity.js + lib/app.js); each one the
// client maps must have copy in both languages. The client maps them in HARNESS_REASON_KEYS.
assert.ok(src.includes('"missing-key": "harness.reason.no-key"'), "missing-key mapped to no-key copy");
assert.ok(src.includes('"mounted": "harness.reason.ok"'), "mounted mapped to ok copy");
assert.ok(src.includes('"none-mounted": "harness.reason.none-mounted"'), "none-mounted mapped");
assert.ok(src.includes('"team-unsupported": "harness.reason.team-unsupported"'), "team-unsupported mapped");
assert.ok(src.includes('"plan-ineligible": "harness.reason.plan-ineligible"'), "plan-ineligible mapped");
assert.ok(src.includes('"init-failed": "harness.reason.init-failed"'), "init-failed mapped");

// Locale metadata used by the DSH plugin details/list pages.
for (const [lang, json] of [["zh", zh], ["en", en]]) {
  assert.ok(json.meta && typeof json.meta.title === "string" && json.meta.title.length > 0, lang + ": meta.title");
  assert.ok(typeof json.meta.description === "string" && json.meta.description.length > 0, lang + ": meta.description");
  assert.equal(json.meta.detail, "docs/DETAIL.md", lang + ": meta.detail points at the shipped detail doc");
  assert.ok(fs.existsSync(path.join(ROOT, json.meta.detail)), lang + ": meta.detail file exists");
}
assert.notEqual(zh.meta.title, en.meta.title, "zh/en meta titles should be localized");

// Guard against new hard-coded CJK user-facing strings outside COPY. Comments are allowed;
// a small allowlist covers locale-neutral formatting that intentionally embeds dashes.
const copyStart = src.indexOf("var COPY = {");
const copyEnd = src.indexOf("// ── Small, side-effect free helpers", copyStart);
const withoutCopy = src.slice(0, copyStart) + src.slice(copyEnd);
const cjkLines = withoutCopy.split(/\r?\n/).map((line, i) => ({ line: line.trim(), no: i + 1 }))
  .filter(({ line }) => /[\u4e00-\u9fff]/.test(line) && !line.startsWith("//") && !line.startsWith("*") && !line.startsWith("/*"));
assert.deepEqual(cjkLines, [], "user-facing CJK literals outside the COPY dictionary: " + JSON.stringify(cjkLines));

// The credentials tab must not advertise an enabled OAuth login when the Host reports
// consoleAuth=false through the real status shape (credentials.console.enabled /
// policy.consoleEnabled); covered dynamically in a11y_redaction/robustness suites.
assert.ok(src.includes("consoleCred.enabled === false"), "client honours credentials.console.enabled");
assert.ok(src.includes("policy.consoleEnabled === false"), "client honours policy.consoleEnabled");

console.log("ok: COPY ↔ locale parity, placeholders, dynamic keys, metadata and no CJK bypass");
