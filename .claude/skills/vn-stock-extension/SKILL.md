---
name: vn-stock-extension
description: Build or change the Vietnam stock watchlist browser extension (HOSE/HNX/UPCOM) in this project - free public data sources, local-only storage, end-of-day history plus delayed intraday, and seasonal buy/sell timing suggestions. Use for any work on this extension, its data sources, analysis logic, privacy, or tests.
---

# Vietnam Stock Watchlist Extension

Source of truth: `specs/001-stock-tracker-advisor/spec.md`. Read it first. Do not change scope without updating the spec.

## Fixed decisions (confirmed by user 2026-12-25)
- Browser extension, Manifest V3. Vietnam only (HOSE, HNX, UPCOM).
- Free public sources only: no paid feed, no account, no user key. Nothing secret to store.
- End-of-day history (>= 12 months, more if source allows) + delayed intraday, always labelled with delay.
- All data local. No backend, no analytics, no accounts, no remote code.

## Workflow
1. **Vet data sources before coding** (this is the research step; record results in `specs/001-stock-tracker-advisor/research.md`):
   - Candidates to test: public exchange pages (HOSE, HNX), and free endpoints behind reputable broker/aggregator sites or open-source libs such as vnstock (check which upstream it uses).
   - For each: URL pattern, fields, max history depth (query an early start date), rate limits, robots/terms of use, stability, whether CORS lets an extension call it.
   - Keep only sources whose terms allow this use. Need two independent sources per price for cross-checking (FR-009, SC-003).
   - Verify with a sample of 20 tickers over 12 months; report mismatches. Never assert depth or accuracy you did not measure.
2. Run `/speckit-plan`, `/speckit-tasks`, `/speckit-implement` from the spec. Keep each story (US1..US4) independently shippable: US1 watchlist+prices, US2 history, US4 privacy, then US3 suggestions.
3. Update `E:\Claude\SKILLS-CATALOG.md` and `E:\Claude\lesson-learn\lessons.md` when something new is learned.

## Engineering rules
- Minimal permissions: `storage`/IndexedDB, `alarms`; `host_permissions` only for the vetted source domains. No `<all_urls>`, no `tabs`/history.
- Fetch only watchlist tickers. Request only missing days (incremental). Respect source rate limits; back off on errors.
- Fetch in the service worker; parse defensively and validate every field (numeric ranges, date order, no negative prices). A bad payload becomes a stale-data message, never a wrong number shown as fresh.
- Never inject fetched strings as HTML (use text nodes). Strict CSP, no `eval`, no remotely hosted scripts, bundle all code.
- Store per record: source, retrieval time, adjustment flag. Do not overwrite history silently; flag source disagreements.
- Handle splits/dividends/rights: use adjusted series or flag; patterns on unadjusted data are wrong.
- Export and "erase all" must work and be tested. Zero analytics, zero logs containing watchlist or prices sent out.
- Intraday: poll only while market is open (VN trading hours, local time zone Asia/Ho_Chi_Minh, holidays), label delay.

## Suggestion logic (US3)
- Explainable and rule-based on the ticker's own history: per-calendar-month (or ~weekly) average return, hit rate across years, trend filter (e.g. price vs 200-day average), volatility.
- Output buy window, sell window, years observed, share of years the pattern held, confidence (low if < 3 years or hit rate < 60%).
- Refuse with a reason when history < 12 months (year view) or < 3 years (multi-year view).
- Always show the "informational, not financial advice, not guaranteed" notice. Show the extension's own back-test hit rate; never promise returns.
- Pure functions, unit-tested with fixed fixtures (including a series with a split and a series too short).

## Verification before saying done
- Unit tests for parsing, incremental merge, adjustment, seasonal stats, refusal rules.
- Offline test (no network): stored data viewable, marked stale.
- Network inspection of a full session: only vetted market-data requests, no personal identifiers.
- Load the unpacked extension in Chrome and exercise US1-US4 manually (chrome-devtools MCP is available).

## Verified behaviour (2026-12-25)

- SSI and DNSE serve adjusted prices only. They match HOSE closes only from a ticker's last ex-rights date (`tests/e2e/sc003.mjs`, 100% on 2026-12-25); SC-003 is defined on that window.
- The two sources adjust differently, so older days often differ in the cross-check. That is expected.
- Month statistics use the median; show the back-test beside the "buy any month" baseline.
- End-to-end check: `node tests/e2e/run.mjs vi light` (also `en dark`), live data, headless Edge.

## Markets (feature 002)

- Instrument keys: `FPT` (vn), `US:AAPL`, `CRYPTO:BTC`; per-market rules live in `extension/lib/markets.js`.
- Public build (`node scripts/package.mjs`) ships only markets with a permitting data licence: crypto (Coin Metrics, CC BY-NC 4.0, keep it free), currencies (CC0) and commodities (World Bank, CC BY 4.0, credit it). Do not add SSI, DNSE or Tiingo to it without written permission.
