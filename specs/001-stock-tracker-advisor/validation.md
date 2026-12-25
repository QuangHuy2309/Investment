# Validation results (2026-12-25)

Environment: Microsoft Edge (headless) with the unpacked extension and live data, Node 24.
Commands: `node --test` (27 pass), `node tests/e2e/run.mjs vi light` and `en dark`, `node tests/e2e/sc003.mjs`.

| Check | Result | Notes |
|---|---|---|
| US1 watchlist | Pass | FPT, SHS, VNM added with price, source and time; unknown, duplicate and invalid tickers rejected; alarm refresh updates quotes |
| US2 history | Pass | 20 years shown with span; offline history stays readable and the last prices stay visible |
| US4 local-only | Pass | service worker called only the two SSI hosts and DNSE; export worked; erase all left nothing |
| US3 suggestions | Pass | windows, evidence, confidence, back-test with baseline, notice. The under-12-months refusal is covered by unit tests only |
| SC-003 closes | **Fail as written** | see below |

## SC-003

20 HOSE tickers, 13 sessions from 2025-12-15 to 2026-12-24, against HOSE end-of-day statistics:
188 of 260 closes match (72%), below the 99.9% target.

Every difference is older than every match for the same ticker, which is what backward adjustment for
dividends and splits produces. The sources serve adjusted prices only, so stored history cannot match the
exchange's unadjusted closes before a corporate action. The detail page labels the series "adjusted".
Recent closes matched for every ticker sampled.

Not covered: HNX and UPCOM closes, and whether each adjustment factor is itself correct.
To pass, SC-003 has to be restated for adjusted data or an unadjusted source has to be added.

## Not tested

Google Chrome itself (Edge only), browser restart, a full 50-ticker watchlist, storage-full handling.
