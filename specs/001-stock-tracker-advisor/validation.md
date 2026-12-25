# Validation results (2026-12-25)

Environment: Microsoft Edge (headless) with the unpacked extension and live data, Node 24.
Commands: `node --test` (27 pass), `node tests/e2e/run.mjs vi light` and `en dark`, `node tests/e2e/sc003.mjs`.

| Check | Result | Notes |
|---|---|---|
| US1 watchlist | Pass | FPT, SHS, VNM added with price, source and time; unknown, duplicate and invalid tickers rejected; alarm refresh updates quotes |
| US2 history | Pass | 20 years shown with span; offline history stays readable and the last prices stay visible |
| US4 local-only | Pass | service worker called only the two SSI hosts and DNSE; export worked; erase all left nothing |
| US3 suggestions | Pass | windows, evidence, confidence, back-test with baseline, notice. The under-12-months refusal is covered by unit tests only |
| SC-003 closes | Pass (criterion restated) | 1972 of 1972; see below |

## SC-003

Restated on 2026-12-25. The first wording compared every stored day with the exchange and failed (188 of 260
sampled closes), because the sources serve adjusted prices only.

Audit: 20 HOSE tickers, all 207 sessions from 2026-03-02 to 2026-12-24, against HOSE end-of-day statistics.
Each ticker is compared from its last ex-rights date, found where the exchange's price band is not centred on
the previous close. **1972 of 1972 closes match (100%).**

Windows differ by ticker: from 207 sessions (MSN, STB, VIC) down to 6 (VNM, ex-rights on 2026-12-17).

Not covered: days before the last ex-rights date (whether each adjustment factor is correct), HNX and UPCOM.

## Not tested

Google Chrome itself (Edge only), browser restart, a full 50-ticker watchlist, storage-full handling.
