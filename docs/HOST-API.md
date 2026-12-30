# Host HTTP / RPC contract (v1) — `@dsh-gis/dsh-qwen-token-plan-allin`

All panel traffic stays on the plugin's own same-origin prefix route registered on `ctx.webServer` with `{ kind: 'prefix', path: '/qwen-token-plan-allin', auth: 'required' }`. Clients call relative URLs (`fetch('/qwen-token-plan-allin/...')`); cookies are sent by the page. No secret value ever appears in any response; only `{configured, masked, source}`.

Runner shim used by the Host: `{ ok: true, status, ... }` on 2xx; `{ ok: false, error: { code, message } }` with HTTP 400/404/500/502 on failure. All JSON responses: `content-type: application/json; charset=utf-8`, `cache-control: no-store`.

## GET `/qwen-token-plan-allin/status`

Returns a snapshot of everything the panel needs (all fields optional-tolerant in the client):

```json
{
  "ok": true,
  "plugin": { "name": "@dsh-gis/dsh-qwen-token-plan-allin", "version": "0.3.2" },
  "provider": { "id": "qwen-token-plan-allin", "displayName": "千问 Token Plan 全能版", "registered": true, "models": 16, "modelsAvailable": 16, "modelsHidden": 0, "catalogSource": "builtin|live|cache", "catalogSyncedAt": "ISO|null", "catalogError": "string|null", "endpoint": "https://token-plan.maas.qianwenaiapi.com/compatible-mode/v1/responses", "site": "cn|intl", "siteReason": "string" },
  "models": [ { "id": "qwen4-max", "name": "Qwen-4 Max", "description": "1M · 视觉 · Responses · 全能", "enabled": true } ],
  "credentials": {
    "tokenPlan": { "ref": "QWEN_TOKEN_PLAN_CN_API_KEY", "configured": true, "masked": "sk-sp-…abcd", "source": "credential|environment|alias|none", "validPrefix": true, "aliasUsed": "DASHSCOPE_API_KEY|null" },
    "payg": { "ref": "BAILIAN_PAYG_API_KEY", "configured": false, "masked": null, "source": "none", "validPrefix": true, "aliasUsed": null },
    "console": { "mode": "none|oauth|aksk", "configured": false, "enabled": false, "hasOAuth": false, "hasAksk": false }
  },
  "auth": { "mode": "none|oauth|aksk", "hasOAuth": false, "hasAksk": false, "login": { "pending": false, "url": null, "error": null } },
  "tier": { "specCode": "lite|essential|standard|pro|team|unknown", "label": "string", "source": "gateway|estimated|fallback", "credits": { "total": 200000, "used": 2110.96, "remaining": 197889.04, "unit": "Credits", "percentage": 1.0555, "promoTotal": 0, "promoUsed": 0 } | null, "resetAt": "ISO|null", "fetchedAt": "ISO|null", "error": "string|null" },
  "usage": {
    "periodAnchor": "ISO|null", "periodAnchorSource": "gateway|estimated|unknown", "totalCalls": 0, "byEquity": {},
    "equities": [ { "key": "search_pro", "label": "联网搜索增强", "unit": "次", "total": 100, "remaining": 100, "used": 0, "source": "gateway|estimated", "fetchedAt": "ISO|null" } ],
    "chargeSources": { "search_pro": "equity|paid|credits|budget|paused|unknown" },
    "equitiesFresh": true, "equityFreshMinutes": 15,
    "budgets": [ { "key": "search_pro", "label": "联网搜索增强", "unit": "次", "limit": 500, "used": 3, "remaining": 497, "exceeded": false, "source": "config", "enforced": true } ],
    "paused": { "any": false, "reason": "equity|budget|none", "exhausted": [], "budgetExceeded": [], "until": "ISO|null" }
  },
  "mcp": { "enabled": true, "reason": "off|no-manager|missing-key|mounted|none-mounted|paused|plan-ineligible|team-unsupported|init-failed", "keyPresent": false, "toolLoading": "on-demand|eager", "host": "https://…", "servers": [ { "service": "EnhancedSearch", "key": "search_pro", "mounted": true, "state": "ready|connecting|failed|disabled|waiting-credentials|unknown", "toolLoading": "on-demand", "error": null } ] },
  "media": { "enabled": true, "defaultImageModel": "wan2.7-image-pro", "defaultVideoModel": "wan3.0-video", "imageModels": ["..."], "videoModels": ["..."], "ttsModels": ["qwen-audio-3.0-tts-plus"], "asrModels": ["qwen-audio-3.0-asr-flash"] },
  "policy": { "harnessPolicy": "free-only|allow-overage", "allowOverage": false, "budgets": { "image_generation": 50, "tts": 10000, "asr": 18000, "search_pro": 500, "vertical_search": 500, "webfetch": 5000, "code_interpreter": 500 }, "pauseCredits": false, "pauseHarness": false, "plan": "personal-pro", "consoleEnabled": false, "recordPrompts": true, "harnessEligible": true },
  "realtime": { "supported": true, "running": false, "python": "3.12.16", "deps": { "websockets": true, "sounddevice": true, "certifi": true }, "pid": null, "startedAt": null, "lastError": null },
  "diagnostics": { "checks": [ { "id": "node", "ok": true, "label": "string", "detail": "string" } ], "warnings": ["string"], "conflicts": ["string"] },
  "dev": { "noKey": true }
}
```

Notes: `provider.models` is the number of models currently advertised to the DSH model picker (`adapter.listModels`), `provider.modelsAvailable` is the full plan-visible catalog size, and `provider.modelsHidden = modelsAvailable - models`. `models[]` lists every catalog model with its `enabled` flag (the per-model switches live in `models.json` under the plugin data directory and take effect immediately without reloading the plugin row; switching a model off emits `llm/models-updated(provider)` so the DSH picker reloads). `tier.credits` is computed from the console gateway's exact `per1MonthUsedCredits` / `per1MonthTotalCredits` fields (not by rounding a 0.1%-precision percentage): `total` / `used` / `remaining` are rounded to two decimals (same as the Qwen console), `used + remaining = total`, and `percentage` is a 0–100 percentage kept to at most 4 decimals (`1.0555` means 1.0555% used). The UI derives the console-style **remaining percentage** client-side as `remaining / total * 100` clamped to 0–100 and formatted with one decimal (e.g. `98.9%`) next to the remaining Credits in the overview, composer badge, summary popover and `/qwen-status`; it is omitted when `total` is missing/non-positive or `remaining` is not a finite number. `promoTotal` / `promoUsed` are only present when the gateway reports a non-zero add-on (加油包) balance; add-on Credits are never folded into `total`. The ledger keeps 6-decimal `tier.usedCredits` / `tier.totalCredits` internally, and legacy ledgers without those fields fall back to the old percentage estimate until the next refresh. `usage.lastRefreshAt` records the last explicit `/refresh` (or auth-triggered refresh). `qwen_plan_status` returns the same shape. tier/usage numbers may be `null` when no console/OAuth data is available; local counters (`totalCalls` and `byEquity`) are always present: `byEquity` is the per-benefit local counter map for the current period (same source as the budget/gate), and `chargeSources.video_generation` is `credits` (or `paused` when pauseCredits is on) since video has no Harness equity instance. This plugin does not query or manage the service-level free quota (first layer): `usage.serviceQuotas`, `usage.fresh.serviceQuotas`, `usage.errors.serviceQuotas` and the `service` charge source are no longer emitted (old ledger fields are ignored and dropped on save). `chargeSources` values: `equity` (Token Plan Harness benefit), `paid` (88折 pay-as-you-go), `credits` (model API Credits), `budget` (monthly budget used up; calls are blocked), `paused` (channel paused via `pauseHarness`/`pauseCredits`), `unknown`. `usage.budgets[].enforced` is false when the budget mechanism is disabled (`harnessBudget:false`). `mcp.reason=paused` means `pauseHarness:true` (no entitlement MCP is mounted).

Client compatibility notes: `mcp.reason` is emitted by `lib/mcp-equity.js`/`lib/app.js` as one of `off`, `no-manager`, `missing-key` (PAYG key absent), `mounted` (at least one benefit server mounted), `none-mounted`, `paused` (`pauseHarness:true`), `plan-ineligible`, `team-unsupported` or `init-failed`. The client maps each to a localized `harness.reason.*` label and still accepts the older `ok` / `no-key` aliases; unknown values fall back to the raw token. `dev` only carries `noKey`; the old `dev.liveVerified` / `dev.testedLive` flags and their "尚未…联调验证" prompts were removed (the Host hard-coded `liveVerified:false`, so they were always misleading; clients silently ignore legacy payloads). `credentials.console.enabled` and `policy.consoleEnabled` reflect `consoleAuth`; when false the panel disables console OAuth sign-in and shows “Not enabled” without calling `/login`. `config` (omitted in light mode) includes `proxy` already redacted by `redactProxyUrl`; the client additionally scrubs secret-looking field names and URL query parameters from diagnostics exports and the read-only custom MCP list. Remaining-Credits percentage shown in the UI is derived from `tier.credits.remaining / tier.credits.total` (one decimal, clamped to 0–100, omitted when `total` is absent/non-positive); the emitted `percentage` field still means percent used.

## POST `/qwen-token-plan-allin/refresh`

Body: `{}` or `{ "scope": "all|models|usage|mcp" }`. Returns `{ ...status, refreshFailed: ["plan"|"equities"|"models"], refreshErrors: {} }`. Never triggers paid capability probing; only `/models` GET + optional console quota refresh (plan tier + Token Plan benefit equities; service free quotas are never requested) + MCP status.

Automatic quota refresh: when `consoleAuth` is on, tier Credits and Token Plan benefit equities share ONE interval configured by `quotaRefreshMinutes` (default `10`, min `1`; the legacy `tierRefreshHours` key is converted from hours to minutes when `quotaRefreshMinutes` is absent). One tick calls both `refreshTier()` and `refreshEquities()` together; an initial refresh runs 2 s after startup. The client's 20 s polling only re-reads `GET /status` (in-memory snapshot); it does not contact the console. The equity freshness window is `max(15, ceil(quotaRefreshMinutes * 1.5))` minutes (default 15) and is reported as `usage.equityFreshMinutes` together with `usage.equitiesFresh`; beyond the window, non-exhausted equities fall back to local estimates. A failed refresh keeps the last good snapshot and sets `tier.error` / `usage.errors.equities`; a partial failure (`usage` refused, `quota-config` available) preserves the previous exact `usedCredits` / `totalCredits` values instead of overwriting them with an estimate.

## POST `/qwen-token-plan-allin/models`

Body: `{ "id": "qwen3.8-flash", "enabled": false }` (also `{ "disabled": ["id", ...] }` for a bulk set such as “Disable all”, or `{ "action": "reset" }` for “Enable all”). Only ids present in the current plan-visible catalog are accepted (`404 MODEL_NOT_FOUND` otherwise; missing id → `400 MODEL_ID_REQUIRED`; write failure → `500 MODEL_VISIBILITY_SAVE_FAILED`). Persists `models.json` (`{ "version": 1, "disabled": [...] }`) in the plugin data directory, emits `llm/models-updated` for this provider (so the DSH model picker / `/model` refreshes immediately) and returns `{ ...status, modelResult: { ok, id?, enabled?, disabled } }`. The plugin row is not reloaded and the budget ledger is untouched. Disabled models remain in the catalog (`adapter.listAllModels`, panel list, `resolveModel`) so they can be re-enabled.

## POST `/qwen-token-plan-allin/credentials`

Body: `{ "id": "primary|bailian-mcp|aliyun-ak|aliyun-sk", "action": "set|remove", "value": "..." }` (value only for set). Writes through `ctx.credentials.set(ref, value)` / `unset(ref)`; persists nothing in plugin config. Validation: primary must start with `sk-sp-` (reject `sk-`/`sk-ws-` with code `WRONG_KEY_TYPE` and hint); bailian-mcp accepts `sk-ws-` or legacy `sk-`; aliyun-ak/aliyun-sk non-empty. Returns `{ ...status, credentialResult: { ok, id, message } }`. On profiles without the credentials service returns HTTP 400 `{ ok:false, error:{ code:"NO_CREDENTIAL_SERVICE", message:"..." } }`.

## POST `/qwen-token-plan-allin/login` / `login/cancel` / `logout`

Console (Bailian CLI gateway, read-only quota query) OAuth PKCE helpers. `login` starts the browser flow and returns `{ ...status, login: { ok, url? , error? } }`; `login/cancel` cancels; `logout` clears console auth & remote snapshot. If console auth is unavailable, return `{ ok:true, auth:{ mode:"none", login:{ pending:false, error:"not-available" } } }` with HTTP 200 so the panel can show “unsupported” instead of crashing.

## POST `/qwen-token-plan-allin/config`

Body: `{ "patch": { "key": value, ... } }` — patch of user-changeable config keys. The allow-list is `EDITABLE_CONFIG_KEYS` in `lib/config.js`: `plan`, `harness`, `harnessPolicy`, `allowOverage`, `mcpEquity`, `mcpToolLoading`, `mediaTools`, `decisionTool`, `registerProvider`, `catalogRefreshMinutes`, `quotaRefreshMinutes`, `billingDay`, `budgets`, `pauseCredits`, `pauseHarness`, `recordPrompts`, `legacyAliases`, `proxy`, `defaultImageModel`, `defaultVideoModel`, `defaultTtsModel`, `defaultAsrModel`, `consoleAuth`, `mcpHost`, `endpoint`, `requestTimeoutMs`. Keys outside the allow-list (including `extraMcpServers`) are silently ignored: edit those in the profile config file. Saved via `ctx.get('configEditor').edit(ctx.fiber.entry, current => ({ ...current, ...patch }))`. Response `{ ok: true, saved: true, reloading: true }` (ordinary fields restart the plugin row); errors `{ ok:false, error:{code:"CONFIG_UNAVAILABLE"|"CONFIG_REJECTED", message} }`.

## POST `/qwen-token-plan-allin/voice/start` | `voice/stop`

Realtime voice companion (local host only). `start` body optional `{ "voice": "longanqian", "instructions": "..." }`; spawns bundled Python helper with the `sk-sp-` key passed through env only; returns `{ ok, realtime: { supported, running, python, deps, pid, startedAt, lastError, hint? } }`. `stop` terminates the child. If Python or deps are missing: HTTP 200 with `ok:false, realtime.supported:false, realtime.lastError:"...", realtime.hint:"pip install ..."`.

## Panel-only local hints

- Credentials are read/written by the Host; the client never calls DSH credential Remotes directly (keeps one code path and validation).
- Slot registrations: `plugins.bundle.config` keyed by `@dsh-gis/dsh-qwen-token-plan-allin` (full panel), `conversation.input.right` id `qwen-token-plan-allin` (lightweight badge; fall back to `conversation.input.left`/`conversation.input.dock`).
- Client module shape: `window.__ModuleLoader__.load({ id: '@dsh-gis/dsh-qwen-token-plan-allin', factory(require) { const React = require('react'); ... return { inject: ['slots'], apply(ctx) {...} }; } })`.
- Use only `--dsw-alias-*` CSS tokens (e.g. `var(--dsw-alias-bg-base)`, `var(--dsw-alias-text-primary)`, `var(--dsw-alias-border-primary)`) with safe fallbacks; no imports from `@deepseek-ai/*`; all UI strings via local zh/en dictionaries (locale files + client dictionary).
- Poll `/status` on mount and after every action; optional refresh interval 20 s while panel visible; abort on unmount.
