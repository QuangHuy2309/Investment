# Tasks: Stock Watchlist Tracker with Buy/Sell Timing Suggestions

**Input**: [spec.md](./spec.md), [plan.md](./plan.md), [research.md](./research.md), [data-model.md](./data-model.md), [contracts/](./contracts/), [quickstart.md](./quickstart.md)

**Tests**: included (plan and project skill require `node --test` on pure modules). Paths are relative to the repo root. **Private, unpublished use only.**

## Phase 1: Setup

- [X] T001 Create `extension/manifest.json` (MV3, module service worker, permissions `storage` and `alarms`, `host_permissions` for the two hosts in `specs/001-stock-tracker-advisor/research.md` only, strict CSP, `default_locale` `vi`, popup)
- [X] T002 [P] Create root `package.json` with `"type": "module"` and `"test": "node --test"`, no dependencies
- [X] T003 [P] Create `extension/_locales/vi/messages.json` and `extension/_locales/en/messages.json` (start with app name and stale, delay and advice notices)
- [X] T004 [P] Add fixtures captured from real responses in `tests/fixtures/` (SSI daily, DNSE daily, unknown symbol, malformed payload)

## Phase 2: Foundational (blocks all stories)

- [X] T005 [P] Write `tests/sources.test.js` for `contracts/source-adapter.md` (parsing, string numbers, unequal arrays, unknown symbol, symbol regex, `data-model.md` PriceRecord.open/high/low/close/volume/date rules)
- [X] T006 Implement `extension/sources/common.js` and `extension/sources/ssi.js` per `contracts/source-adapter.md` (bar validation: PriceRecord.open, .high, .low, .close, .volume, .date; SourceError kinds)
- [X] T007 [P] Implement `extension/sources/dnse.js` per `contracts/source-adapter.md`
- [X] T008 Implement `extension/lib/store.js` (IndexedDB `prices` and `events`, `chrome.storage.local` `watchlist`, `sources`, `settings`; SourceStatus.lastOk/lastError; Settings.language and .refreshMinutes per `data-model.md`)
- [X] T009 Implement message router in `extension/background.js` per `contracts/messages.md` (reject senders other than this extension, `{ok,data|error}` envelope)

## Phase 3: US1 - Watchlist with trustworthy prices (P1, MVP)

**Goal**: add and remove tickers, see price, change, source and time.
**Independent test**: quickstart.md row US1.

- [X] T010 [P] [US1] Write `tests/market-hours.test.js` (09:00-11:30, 13:00-15:00 Asia/Ho_Chi_Minh, weekend)
- [X] T011 [P] [US1] Implement `extension/lib/market-hours.js` (holidays: treat "no new bars" as closed, no hard-coded calendar)
- [X] T012 [US1] Find and record in `specs/001-stock-tracker-advisor/research.md` a free endpoint returning a symbol's exchange (HOSE/HNX/UPCOM); if usable, add it to `extension/sources/ssi.js` and `extension/manifest.json`, else set WatchlistItem.exchange `unknown` and report to the user
- [X] T013 [US1] Implement `add`, `remove`, `list` in `extension/background.js` (WatchlistItem.symbol, .exchange, .addedAt, .status per `data-model.md`; fetch only listed symbols)
- [X] T014 [US1] Add intraday quote refresh with `chrome.alarms` in `extension/background.js` (Quote fields per `data-model.md`, poll only in market hours, Settings.refreshMinutes, back off on errors, mark stale)
- [X] T015 [US1] Build `extension/ui/popup.html`, `extension/ui/popup.js`, `extension/ui/style.css` (add/remove, price, change, source, time, delay and stale labels, errors, `textContent` only)

## Phase 4: US2 - Local price history (P2)

**Goal**: at least 12 months stored, incremental, offline readable, mismatches flagged.
**Independent test**: quickstart.md row US2.

- [X] T016 [P] [US2] Write `tests/merge.test.js` (incremental append, never silent overwrite, AdjustmentEvent on changed overlap, PriceRecord.check tolerance 0.1% or 0.011)
- [X] T017 [US2] Implement `extension/lib/merge.js` (AdjustmentEvent.symbol/detectedAt/firstChangedDate/oldClose/newClose and PriceRecord.check/source/fetchedAt per `data-model.md`; full-series replace on adjustment)
- [X] T018 [US2] (also: report a readable error when browser storage is full) Add backfill and daily update to `extension/background.js` (all years from SSI on add, then only missing days plus a short overlap, DNSE cross-check, `history` message with span)
- [X] T019 [US2] Handle delisted or suspended tickers in `extension/background.js` (WatchlistItem.status `unavailable` after 30 days without bars, "no recent trade" mark per `data-model.md` Quote.barDate, history stays readable)
- [X] T020 [US2] Build `extension/ui/detail.html` and `extension/ui/detail.js` (history table and simple canvas line chart, span, shortfall note, mismatch and adjustment warnings)

## Phase 5: US4 - Private, local-only operation (P2)

**Goal**: nothing leaves the device except public-data requests; export and erase.
**Independent test**: quickstart.md row US4.

- [X] T021 [US4] Implement `export` and `eraseAll` in `extension/lib/store.js` and `extension/background.js`
- [X] T022 [US4] Add keep-or-delete-history choice on remove, export and erase-all (with confirm) controls and the private-use note to `extension/ui/popup.html` and `extension/ui/popup.js` (built: remove choice in the popup; export, erase and note on the detail page, linked from the popup)
- [X] T023 [US4] Write `tests/privacy.test.js` (manifest hosts and permissions match the allow-list; no other URL, `eval` or `innerHTML` in `extension/`)

## Phase 6: US3 - Seasonal buy/sell suggestions (P3, needs US2)

**Goal**: rising and falling phases, buy and sell windows with evidence, confidence, notice.
**Independent test**: quickstart.md row US3.

- [X] T024 [P] [US3] Write `tests/season.test.js` (fixed series; SeasonalPhase.direction and .confidence thresholds; refusal under 12 months and 3 years; back-test uses earlier years only)
- [X] T025 [US3] Implement `extension/lib/season.js` (SeasonalPhase.* and Suggestion.* per `data-model.md`, pure functions)
- [X] T026 [US3] Add `suggest` message in `extension/background.js`
- [X] T027 [US3] Show monthly phases, windows, evidence, confidence, back-test hit rate and the always-visible notice in `extension/ui/detail.html` and `extension/ui/detail.js`

## Phase 7: Polish

- [X] T028 [P] Complete `extension/_locales/vi/messages.json` and `extension/_locales/en/messages.json`; keyboard and contrast check of `extension/ui/`
- [X] T029 Run `specs/001-stock-tracker-advisor/quickstart.md` on the unpacked extension; record results in `specs/001-stock-tracker-advisor/validation.md`
- [X] T030 Compare closes of 20 tickers with exchange-published values (SC-003); record the result, pass or fail, in `specs/001-stock-tracker-advisor/validation.md`

## Dependencies

Setup → Foundational → US1 → US2 → US3. US4 needs only US1 (export of history needs US2). Polish last.

## Parallel examples

- Setup: T002, T003, T004
- Foundational: T005 with T007
- US1: T010, T011
- US2: T016 before T017; US3: T024 before T025

## Implementation strategy

MVP = Phases 1-3 (T001-T015): load unpacked and check US1. Then US2, US4, US3, each validated before the next.

## Phase 8: Ranked suggestions (SC-010, requested 2026-12-25)

- [X] T031 [US3] `rank` in `extension/lib/season.js` with test, `overview` message in `extension/background.js`
- [X] T032 [US3] Ranking table and "add 10 largest HOSE" button in `extension/ui/detail.html`/`detail.js`, popup link, locales. Only watchlist tickers are requested; the list of 10 is fixed (as of 2026-12-24)
- [X] T033 [US1] One-month mini chart per popup row (`Quote.month`, no extra requests)
- [X] T034 [US3] Mini price chart with month columns, and 12-month typical-return columns, in the ranking table
- [X] T035 [US3] Ticker selection box for the comparison (hides, never removes), ticker suggestions on the popup field
- [X] T036 Extension icon and visual cleanup of popup and detail page
- [X] T037 [US3] Reference buy and sell price ranges (`Suggestion.zones`), on the stock page and in the ranking table
- [X] T038 Language selector (Vietnamese, English), remembered locally; defaults to the browser language
