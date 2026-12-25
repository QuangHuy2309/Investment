# Implementation Plan: Stock Watchlist Tracker with Buy/Sell Timing Suggestions

**Branch**: `001-stock-tracker-advisor` | **Date**: 2026-12-25 | **Spec**: [spec.md](./spec.md)

## Summary

Manifest V3 browser extension for Vietnamese tickers. Fetches only watchlist tickers from two free sources (SSI primary, DNSE cross-check), stores adjusted daily history locally, shows delayed intraday prices, and gives rule-based seasonal buy/sell windows with evidence. See [research.md](./research.md).

## Technical Context

**Language/Version**: JavaScript (ES2022 modules), no build step
**Primary Dependencies**: none (browser APIs only)
**Storage**: IndexedDB (price history), `chrome.storage.local` (watchlist, settings)
**Testing**: `node --test` (Node 24) for pure modules; manual run of the unpacked extension in Chrome
**Target Platform**: Chrome / Chromium, Manifest V3
**Project Type**: browser extension
**Performance Goals**: price for a new ticker in < 10 s (SC-001)
**Constraints**: no backend, no analytics, no remote code; host permissions for the two source hosts only; offline-readable
**Scale/Scope**: one user; watchlist capped at 50 tickers; up to ~5,000 rows per ticker

## Constitution Check

`.specify/memory/constitution.md` is still the unfilled template: no gates defined.

Spec gates:
- FR-005 (respect source terms): **CONDITIONAL**. No source explicitly permits this use; SSI's disclaimer restricts taking site content. Personal, unpublished use only. Accepted by the user 2026-12-25: private use only, not published, data not shared.
- SC-003 (99.9% match to reference): **UNPROVEN**. Only cross-source agreement measured.

Post-design re-check: unchanged.

## Project Structure

```text
specs/001-stock-tracker-advisor/
├── plan.md, research.md, data-model.md, quickstart.md
└── contracts/        # source-adapter.md, messages.md

extension/
├── manifest.json
├── background.js     # service worker: alarms, fetch, messages
├── sources/          # ssi.js, dnse.js
├── lib/              # store.js, merge.js, season.js, market-hours.js
├── ui/               # popup.html/.js, detail.html/.js, style.css
└── _locales/         # vi, en
tests/                # merge, season, sources, market-hours (+ fixtures)
```

**Structure Decision**: single extension folder; pure logic in `lib/` and `sources/` so Node can test it without a browser.

## Delivery order

US1 watchlist + prices → US2 history → US4 privacy/export/erase → US3 suggestions.

## Complexity Tracking

None.
