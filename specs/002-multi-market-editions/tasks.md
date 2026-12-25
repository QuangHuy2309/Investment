# Tasks: Vietnam, International and Crypto

## Phase 1: Foundation

- [X] T001 Market definitions, key helpers, hours per market in `extension/lib/markets.js`, `extension/lib/edition.js`, with `tests/markets.test.js` (FR-001, FR-008; data-model.md Instrument key, Symbol formats); crypto stale after 3 refresh periods, US refresh at most hourly
- [X] T002 Price comparison correct below 1 unit in `extension/lib/merge.js` with test (FR-007)
- [X] T003 [P] Coin Metrics source `extension/sources/coinmetrics.js` with fixture tests (FR-004, FR-010)
- [X] T004 [P] Tiingo source `extension/sources/tiingo.js` with fixture tests; key in header only (FR-003, FR-010; data-model.md `tiingoKey`)
- [X] T005 Background per market: add, list, refresh, history, overview, key handlers, limit 50 per market, `backoff` in `extension/background.js` (FR-002, FR-005, FR-009; data-model.md Market limit)
- [X] T006 Manifest hosts, CSP, app name in `extension/manifest.json`; privacy test allow-list (FR-009, FR-011, SC-005)

## Phase 2: US1 - Vietnam unchanged (P1)

- [X] T007 [US1] Existing Vietnam data shows under the Vietnam tab with no migration; e2e checks an old-style watchlist (FR-002, SC-001)

## Phase 3: US2 - International (P2)

- [X] T008 [US2] Market tabs, ready-list chips, key setup card in `extension/ui/common.js`, `popup.*`, `detail.*`, `tickers.js` (FR-001, FR-003, SC-002)
- [X] T009 [US2] Currency label and precision per market in `extension/ui/common.js` and locales (FR-007, FR-012); price unit and trend wording per market

## Phase 4: US3 - Crypto (P3)

- [X] T010 [US3] Crypto tab: no market-closed state, close-only table, attribution (FR-004, FR-006, FR-008)

## Phase 5: Publish and verify

- [X] T011 `scripts/package.mjs` public build with only permitted markets, with test (FR-010, FR-014)
- [X] T012 Privacy statement `docs/privacy.md`, in-app sources and not-advice notice (FR-011, FR-013)
- [X] T013 Extend `tests/e2e/run.mjs` to the three tabs; US uses stubbed replies; review screenshots light and dark
- [X] T014 Sample check of crypto closes against a second source; record in `validation.md` (SC-003, SC-004)
- [X] T015 Security review of the diff; fix findings

## Phase 6: Follow-up

- [X] T016 Removing is not held up by downloads and deletes history without asking (`extension/background.js`, `extension/ui/popup.js`)
- [X] T017 Price-range alerts with system notification (`extension/lib/alerts.js`, `tests/alerts.test.js`)
