# Client self-tests (DOM-free)

These tests load `client.js` in a Node sandbox with a tiny React-hooks runtime and a mocked
`fetch`/`document`/`navigator`/timers. They need no browser, no network and no dependencies.

Run from the package root:

```powershell
node --check client.js
node docs/client-tests/run.mjs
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
- `edge.test.mjs` — reload polling timeout + manual recovery, credential response without
  full status, login error, voice HTTP error, left-seat popover alignment.

Notes: this is a DOM-free approximation of React, not a browser test. Real slot mounting,
CSS rendering, popover clipping and the Host routes still require an on-device DSH check.
