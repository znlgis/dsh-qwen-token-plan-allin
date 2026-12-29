import fs from "node:fs";
import path from "node:path";
import { createMiniReact, findAll, findByTag, findButton, findButtonAll, findById, text, tick } from "./mini.mjs";

import { fileURLToPath } from "node:url";
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const ROOT = process.argv[2] ? path.resolve(process.argv[2]) : REPO_ROOT;

export { findAll, findByTag, findButton, findButtonAll, findById, text, tick };

export function baseStatus(overrides = {}) {
  const base = {
    ok: true,
    plugin: { name: "@dsh-gis/dsh-qwen-token-plan-allin", version: "0.1.0" },
    provider: { id: "qwen-token-plan-allin", displayName: "千问 Token Plan 全能版", registered: true, models: 20, catalogSource: "builtin", catalogSyncedAt: "2026-12-29T01:00:00.000Z", catalogError: null, endpoint: "https://token-plan.maas.qianwenaiapi.com", site: "cn", siteReason: "endpoint host" },
    credentials: {
      tokenPlan: { ref: "QWEN_TOKEN_PLAN_CN_API_KEY", configured: true, masked: "sk-sp-…abcd", source: "credential", validPrefix: true, aliasUsed: null },
      payg: { ref: "BAILIAN_PAYG_API_KEY", configured: false, masked: null, source: "none", validPrefix: true, aliasUsed: null },
      console: { mode: "none", configured: false },
    },
    auth: { mode: "none", login: { pending: false, url: null, error: null } },
    tier: { specCode: "standard", label: "Standard", source: "gateway", credits: { total: 80000, used: 12000, remaining: 68000, unit: "Credits" }, resetAt: "2027-01-15T00:00:00.000Z", fetchedAt: "2026-12-29T01:00:00.000Z", error: null },
    usage: {
      periodAnchor: "2026-12-15T00:00:00.000Z", periodAnchorSource: "gateway", totalCalls: 42,
      byEquity: { search_pro: 3 }, byService: { image_generation: 2 },
      equities: [
        { key: "search_pro", label: "联网搜索增强", unit: "次", total: 100, remaining: 97, used: 3, source: "gateway", fetchedAt: "2026-12-29T01:00:00.000Z" },
        { key: "tts", label: "语音合成", unit: "字符", total: 10000, remaining: 10000, used: 0, source: "estimated", fetchedAt: "2026-12-29T01:00:00.000Z" },
      ],
      serviceQuotas: [
        { key: "image_generation", unit: "张", total: 20, remaining: 18, expiresAt: "2027-03-01T00:00:00.000Z", source: "gateway", fetchedAt: "2026-12-29T01:00:00.000Z" },
      ],
      chargeSources: { search_pro: "equity", image_generation: "service", tts: "paid" },
    },
    mcp: { enabled: true, reason: "ok", keyPresent: false, toolLoading: "on-demand", servers: [
      { service: "EnhancedSearch", key: "search_pro", mounted: true, state: "ready", toolLoading: "on-demand" },
      { service: "WebFetch", key: "webfetch", mounted: false, state: "waiting-credentials", toolLoading: "on-demand" },
    ] },
    media: { enabled: true, defaultImageModel: "wan2.7-image-pro", defaultVideoModel: "wan3.0-video", imageModels: ["wan2.7-image-pro", "qwen-image-3.0-pro"], videoModels: ["wan3.0-video"], ttsModels: ["qwen-audio-3.0-tts-plus"], asrModels: ["qwen-audio-3.0-asr-flash"] },
    policy: { harnessPolicy: "free-only", allowOverage: false, budgets: { image_generation: 20, tts: 10000, asr: 18000, search_pro: 100, vertical_search: 100, webfetch: 1000, code_interpreter: 100 }, pauseCredits: false, pauseHarness: false },
    realtime: { supported: true, running: false, python: "3.12.16", deps: { websockets: true, sounddevice: true, certifi: true }, pid: null, startedAt: null, lastError: null },
    diagnostics: { checks: [{ id: "node", ok: true, label: "Node.js", detail: "v22" }, { id: "credentials", ok: false, label: "PAYG key", detail: "missing" }], warnings: ["PAYG Key 未配置，Harness 权益不可用"], conflicts: [] },
    dev: { noKey: false, testedLive: false },
  };
  return deepMerge(base, overrides);
}
function isPlain(v) { return v !== null && typeof v === "object" && !Array.isArray(v); }
function deepMerge(a, b) {
  if (!isPlain(a) || !isPlain(b)) return b === undefined ? a : b;
  const out = Object.assign({}, a);
  for (const k of Object.keys(b)) out[k] = isPlain(a[k]) && isPlain(b[k]) ? deepMerge(a[k], b[k]) : b[k];
  return out;
}

export function createMockDocument() {
  const listeners = { keydown: [], mousedown: [], touchstart: [] };
  const styles = [];
  const doc = {
    documentElement: { lang: "zh-CN", appendChild() {}, removeChild() {} },
    body: { children: [], appendChild(node) { this.children.push(node); node.parentNode = this; }, removeChild(node) { const i = this.children.indexOf(node); if (i >= 0) this.children.splice(i, 1); node.parentNode = null; } },
    head: { children: styles, appendChild(node) { styles.push(node); node.parentNode = this; }, removeChild(node) { const i = styles.indexOf(node); if (i >= 0) styles.splice(i, 1); node.parentNode = null; } },
    visibilityState: "visible",
    createElement(tag) {
      return { tagName: String(tag).toUpperCase(), dataset: {}, style: {}, children: [], parentNode: null, attributes: {}, value: "", setAttribute(k, v) { this.attributes[k] = v; }, select() {}, focus() {} };
    },
    addEventListener(type, fn) { if (!listeners[type]) listeners[type] = []; if (!listeners[type].includes(fn)) listeners[type].push(fn); },
    removeEventListener(type, fn) { const arr = listeners[type] || []; const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); },
    dispatch(type, event) { for (const fn of (listeners[type] || []).slice()) fn(event); },
    querySelector() { return null; },
    getElementById() { return null; },
    execCommand() { return true; },
  };
  return { doc, listeners, styles };
}

export function createMockWindow() {
  const listeners = {};
  return {
    addEventListener(type, fn) { (listeners[type] = listeners[type] || []).push(fn); },
    removeEventListener(type, fn) { const arr = listeners[type] || []; const i = arr.indexOf(fn); if (i >= 0) arr.splice(i, 1); },
    dispatch(type, event) { for (const fn of (listeners[type] || []).slice()) fn(event); },
  };
}

export function createApiMock(initialHandler, root) {
  const state = { handler: initialHandler, calls: [] };
  async function fetchMock(url, init) {
    init = init || {};
    const u = new URL(url, "http://localhost");
    const record = { path: u.pathname, method: init.method || "GET", body: init.body ? JSON.parse(init.body) : undefined, signal: init.signal, headers: init.headers, credentials: init.credentials, cache: init.cache };
    state.calls.push(record);
    if (init.signal && init.signal.aborted) { const e = new Error("aborted"); e.name = "AbortError"; throw e; }
    let result = state.handler(record);
    if (result && typeof result.then === "function") result = await result;
    if (result === undefined) result = { status: 404, body: { ok: false, error: { code: "NOT_FOUND", message: "no route for " + record.method + " " + record.path } } };
    if (result && result.passThrough) result = { status: 200, body: baseStatus() };
    const status = typeof result.status === "number" ? result.status : 200;
    const body = result.body !== undefined ? result.body : result;
    return {
      ok: status >= 200 && status < 300,
      status,
      headers: { get() { return null; } },
      async text() { return typeof body === "string" ? body : JSON.stringify(body); },
      async json() { return typeof body === "string" ? JSON.parse(body) : body; },
    };
  }
  return { fetchMock, state };
}

export function createTimers() {
  const map = new Map();
  let nextId = 1;
  let now = 0;
  function setTimeoutFake(fn, ms) { const id = nextId++; map.set(id, { fn, at: now + Math.max(0, Number(ms) || 0), args: Array.prototype.slice.call(arguments, 2) }); return id; }
  function clearTimeoutFake(id) { map.delete(id); }
  function advance(ms) {
    now += Math.max(0, Number(ms) || 0);
    let guard = 0;
    while (guard < 50) {
      guard += 1;
      const due = Array.from(map.entries()).filter(function (e) { return e[1].at <= now; }).sort(function (a, b) { return a[1].at - b[1].at; });
      if (!due.length) break;
      const first = due[0];
      map.delete(first[0]);
      first[1].fn.apply(null, first[1].args || []);
    }
  }
  return { setTimeout: setTimeoutFake, clearTimeout: clearTimeoutFake, advance, pending: () => map.size, now: () => now };
}

export async function setup(options) {
  options = options || {};
  const source = fs.readFileSync(path.join(ROOT, "client.js"), "utf8");
  const mini = createMiniReact();
  const { doc, listeners, styles } = createMockDocument();
  const win = createMockWindow();
  let clipboard = "";
  const nav = { language: options.navLang || "zh-CN", clipboard: { writeText: async (textValue) => { clipboard = textValue; } } };
  doc.documentElement.lang = options.lang || "zh-CN";
  const timers = createTimers();
  const api = createApiMock(options.handler || (() => ({ status: 200, body: baseStatus() })));
  let loaded = null;
  win.__ModuleLoader__ = { load(entry) { loaded = entry; } };
  const requireCalls = [];
  function requireFn(name) { requireCalls.push(name); if (name === "react") return mini.React; throw new Error("unexpected require: " + name); }
  const runner = new Function("window", "document", "navigator", "fetch", "AbortController", "setTimeout", "clearTimeout", source);
  runner(win, doc, nav, api.fetchMock, AbortController, timers.setTimeout, timers.clearTimeout);
  if (!loaded) throw new Error("client did not register with __ModuleLoader__");
  const mod = loaded.factory(requireFn);
  // slots mock
  const declarations = new Set(["plugins.bundle.config"]);
  const registrations = [];
  const waiters = new Map();
  const slots = {
    inject(name, cb) {
      const entry = { name, cb, active: false, dispose: null, disposed: false };
      if (!waiters.has(name)) waiters.set(name, []);
      waiters.get(name).push(entry);
      if (declarations.has(name)) { entry.active = true; entry.dispose = cb(); }
      return function () { entry.disposed = true; entry.active = false; if (typeof entry.dispose === "function") entry.dispose(); };
    },
    register(opts, component) { const reg = { options: opts, component, live: true }; registrations.push(reg); return function () { reg.live = false; }; },
  };
  function declare(name) {
    declarations.add(name);
    for (const entry of waiters.get(name) || []) { if (entry.disposed || entry.active) continue; entry.active = true; entry.dispose = entry.cb(); }
  }
  const effects = [];
  const warnings = [];
  const ctx = {
    effect(fn, label) { const cleanup = fn(); effects.push({ cleanup, label }); return function () { if (typeof cleanup === "function") cleanup(); }; },
    get(name) { if (name === "slots") return slots; if (name === "locale") return options.localeService || undefined; if (name === "modelDirectories") return options.modelDirectories; return undefined; },
    logger: { warn(err) { warnings.push(String(err && err.message || err)); } },
  };
  if (options.ctxExtra) Object.assign(ctx, options.ctxExtra);
  mod.apply(ctx);
  const mountKind = options.mount || "panel";
  if (mountKind === "badge") declare(options.badgeSeat || "conversation.input.right");
  const panelReg = registrations.find((r) => r.options.name === "plugins.bundle.config");
  const badgeReg = registrations.find((r) => r.options.id === "qwen-token-plan-allin" && r.live);
  const target = mountKind === "badge" ? badgeReg : panelReg;
  if (!target) throw new Error("target component was not registered");
  mini.mount("main", target.component, mountKind === "badge" ? Object.assign({ seat: options.badgeSeat || "conversation.input.right" }, options.badgeProps || {}) : { view: "page" });
  await tick(6);

  const h = {
    mini, doc, win, nav, timers, api, slots, ctx, registrations, effects, warnings, styles, clipboard: () => clipboard, requireCalls,
    root: () => mini.getRoot("main"),
    tree: () => mini.getTree(),
    ui: () => text(mini.getRoot("main")),
    calls: api.state.calls,
    setHandler(handler) { api.state.handler = handler; },
    inputs: () => findAll(mini.getRoot("main"), (n) => n.tag === "input"),
    selects: () => findAll(mini.getRoot("main"), (n) => n.tag === "select"),
    forms: () => findAll(mini.getRoot("main"), (n) => n.tag === "form"),
    buttons: () => findAll(mini.getRoot("main"), (n) => n.tag === "button"),
    button(label) { const b = findButton(mini.getRoot("main"), label); return b; },
    async click(label, event) {
      const b = h.button(label);
      if (!b) throw new Error("button not found: " + label + " | buttons: " + h.buttons().map((x) => text(x).trim() + (x.props["aria-label"] ? "[" + x.props["aria-label"] + "]" : "")).join(" | "));
      if (b.props.onClick) b.props.onClick(event || { preventDefault() {}, stopPropagation() {} });
      await tick(8);
      return b;
    },
    async fire(node, handler, event) { if (!node) throw new Error("node missing for " + handler); if (typeof node.props[handler] !== "function") throw new Error("handler missing: " + handler + " on " + node.tag + " text=" + text(node).slice(0, 40)); node.props[handler](event || { preventDefault() {}, stopPropagation() {} }); await tick(8); },
    async type(node, value) { await h.fire(node, "onChange", { target: { value }, preventDefault() {}, stopPropagation() {} }); },
    async submit(form) { await h.fire(form, "onSubmit", { preventDefault() {}, stopPropagation() {} }); },
    async select(node, value) { await h.fire(node, "onChange", { target: { value }, preventDefault() {}, stopPropagation() {} }); },
    async switchAt(index, next) {
      const sw = findAll(mini.getRoot("main"), (n) => n.props.role === "switch")[index];
      if (!sw) throw new Error("switch " + index + " not found");
      await h.fire(sw, "onClick", { preventDefault() {}, stopPropagation() {} });
    },
    async tick(n) { await tick(n || 6); },
    advance(ms) { timers.advance(ms); },
    statusCalls: () => api.state.calls.filter((c) => c.path === "/qwen-token-plan-allin/status"),
    callsTo: (path) => api.state.calls.filter((c) => c.path === "/qwen-token-plan-allin" + path),
    dispose() { try { mini.unmountAll(); } catch (_) {} for (const e of effects) { if (typeof e.cleanup === "function") { try { e.cleanup(); } catch (_) {} } } },
  };
  return h;
}
