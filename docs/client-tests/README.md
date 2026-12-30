# Client self-tests (DOM-free)

These tests load `client.js` in a Node sandbox with a tiny React-hooks runtime and a mocked
`fetch`/`document`/`navigator`/timers. They need no browser, no network and no dependencies.

Run from the package root:

```powershell
node --check client.js
node docs/client-tests/run.mjs   # runs all 15 suites below
```

Suites:

- `apply.test.mjs` — module id/shape, `inject`, `plugins.bundle.config` key, seat handover
  (`conversation.input.right` → `left` → `dock`, one live seat at a time, disposer release),
  style injection/cleanup via `ctx.effect`, failure isolation, language detection.
- `render_basic.test.mjs` — loading/error/retry/stale states, 20 s polling and hidden pause,
  all eight tabs, masked-key display, diagnostics redaction, English + live language switch.
- `actions_cred.test.mjs` — key prefix validation (`sk-sp-` vs `sk-ws-`/`sk-`), set/remove,
  inline remove confirmation, console OAuth login/cancel/logout, not-available state,
  AK/SK pair save/clear, `NO_CREDENTIAL_SERVICE` error display.
- `actions_misc.test.mjs` — models refresh, policy form (budgets validation, switches,
  `harnessPolicy`/`allowOverage` consistency), `reloading` status polling, config errors,
  Harness loading-mode save, media default-model save.
- `actions_voice_diag_badge.test.mjs` — realtime voice start/stop/failure/missing-deps/no-key,
  short polling after voice actions, diagnostics copy success/failure, badge error/retry,
  popover, Esc/outside-click close, English badge.
- `badge_provider.test.mjs` — composer badge visibility follows the selected model provider
  (`qwen-token-plan-allin` only), including modelDirectories subscription and projection fallback.
- `badge_summary_equities.test.mjs` — summary popover lists all 7 Token Plan benefit equities
  (service free quotas are no longer rendered) and the refresh button calls `POST /refresh`
  and adopts the new snapshot with two-decimal Credits.
- `edge.test.mjs` — reload polling timeout + manual recovery, credential response without
  full status, login error, voice HTTP error, left-seat popover alignment.
- `budget_pause_status.test.mjs` — policy tab per-benefit budget usage/exhausted state,
  overview `budget`/`paused` charge labels, Harness paused reason + English budget copy.
- `credits_precision.test.mjs` — overview, badge and popover render Credits with two decimals.
- `quota_percentage.test.mjs` — console-style remaining percentage (remaining ÷ total, one decimal) and progress bar on the overview, badge and popover, low/exhausted quota tone thresholds, and graceful degradation when Credits data is missing/invalid.
- `models_visibility.test.mjs` — per-model switches, reset / bulk disable, error handling,
  English copy and overview visible/total counts.
- `i18n_parity.test.mjs` — static audit: `COPY` in `client.js` exactly matches
  `locale/zh.json` + `locale/en.json` (keys, values, `{placeholder}` parity), dynamic key
  families, locale metadata, and no user-facing CJK literals outside the dictionary.
- `a11y_redaction.test.mjs` — diagnostics/custom-MCP redaction (secret-shaped keys and sensitive
  URL query params), tablist/tab/tabpanel semantics + keyboard navigation, labelled form
  controls, switch roles, badge dialog semantics, React escaping / no raw HTML sinks.
- `robustness_state.test.mjs` — same-tick stop/start status refetch and late aborted response
  ignore, double-click dedupe, media dirty-marker revert, `consoleAuth` status handling,
  login URL scheme guard, real Host `mcp.reason` localization, legacy `dev.liveVerified` /
  `dev.testedLive` / `usage.serviceQuotas` payloads silently ignored (only `dev.noKey`
  renders), badge notice reset, localized partial-refresh notices (plan/equities/models only).

Each suite is self-contained (`node docs/client-tests/<suite>` from the package root);
`run.mjs` auto-discovers every `*.test.mjs` suite in this directory (sorted) and exits non-zero if any fails. CI runs
`npm run test:client` on ubuntu/windows/macos.

Notes: this is a DOM-free approximation of React, not a browser test. Real slot mounting,
CSS rendering, popover clipping, focus management in a live DOM and the Host routes still
require an on-device DSH check.
