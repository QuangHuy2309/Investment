# Research: data sources and technical choices

Measured 2026-12-25 from this machine. 20 tickers: FPT VNM VCB HPG VIC VHM MWG TCB GAS MBB (HOSE), SHS PVS CEO IDC MBS (HNX), BSR ACV VGI VEA MCH (UPCOM list at time of choosing; exchange membership not re-verified).

## 1. History depth (daily)

| Source | Endpoint | Earliest seen | Notes |
|---|---|---|---|
| SSI iBoard | `GET https://iboard-api.ssi.com.vn/statistics/charts/history?symbol=&resolution=1D&from=&to=` | 2006-01 (VNM) | IDC only from 2019-12 (others 2017-11) |
| DNSE Entrade | `GET https://services.entrade.com.vn/chart-api/v2/ohlcs/stock?symbol=&resolution=1D&from=&to=` | 2012-03 | |
| Vietcap | `POST https://trading.vietcap.com.vn/api/chart/OHLCChart/gap-chart` | 2006-01 | VHM shows data from 2011 although it listed in 2018: suspect |
| VNDirect dchart | `GET https://dchart-api.vndirect.com.vn/dchart/history?symbol=&resolution=D&from=&to=` | 2013-01 | |

Every sampled ticker has well over 12 months (shortest: since 2018).

## 2. Agreement of daily closes (tolerance 0.1% or 0.011 thousand VND)

| Pair | Last 12 months | All common days |
|---|---|---|
| SSI vs DNSE | 100% (4935/4935) | 70% |
| SSI vs Vietcap | 100% (4950/4950) | 96% |
| DNSE vs Vietcap | 100% (4935/4935) | 70% |
| VNDirect vs any of the three | 89-90% | 66-83% |

Caveats
- Agreement does not prove independence: the three may share one upstream feed. SC-003 (99.9% vs reference) is **not yet proven**: no official exchange data was compared.
- Older history differs between sources, most likely because of different corporate-action adjustment. Not verified.
- Series look adjusted (FPT close 2021-01-04 = 22.81). Raw prices not available from these endpoints.

## 3. Intraday

SSI and DNSE return 1-minute bars (`resolution=1`). Latest bar lag at 10:04 ICT: under 2 minutes (one sample). Labelled as "delayed" in UI; the true delay is not guaranteed.

## 4. Terms of use (blocking risk)

- SSI iBoard disclaimer: website content may not be taken or multiplied beyond downloading/printing ordered information for personal use ("it is not permitted to be taken, to be multiplied..."). Market data and APIs are not named. [Page](https://www.ssi.com.vn/en/individual-customer/disclaimer-and-privacy-policy-of-iboard)
- DNSE: no reuse clause on [the terms index page](https://www.dnse.com.vn/dieu-khoan-dich-vu); linked PDFs not read.
- Vietcap, VNDirect: no market-data clause found by search; not read.
- All four are undocumented internal endpoints: no permission, no SLA, may change or block at any time. No `robots.txt` on the SSI and DNSE API hosts (404).

**No source explicitly permits this use.** FR-005 is met only for private personal use at the user's own risk. Do not publish to the Chrome Web Store or redistribute data without written permission.

User decision 2026-12-25: accepts these sources for **private, unpublished use only**.

## 5. Decisions

| Topic | Decision | Rationale | Alternatives |
|---|---|---|---|
| Primary source | SSI iBoard | deepest history, matches two others | Vietcap (POST, VHM anomaly) |
| Cross-check | DNSE | 100% match over 12 months | VNDirect (10% mismatch) |
| Pluggability | one adapter file per source | endpoints can break | hard-coding |
| Stack | Manifest V3, plain JavaScript (ES modules), no build step | smallest thing that works, nothing remote | TypeScript + bundler, React |
| Storage | IndexedDB (history), `chrome.storage.local` (watchlist, settings) | years of rows per ticker | storage.local only |
| Adjustment drift | if an already stored day changes, refetch the whole series, keep a log entry, tell the user | satisfies FR-007 and FR-009 | overwrite silently (forbidden) |
| Unknown ticker | SSI returns empty arrays, DNSE returns HTTP 400: both mean reject | observed | static ticker list |
| Exchange of a ticker | `GET https://iboard-query.ssi.com.vn/stock/{symbol}` → `data.exchange` (`data: null` when unknown) | found during implementation; third host | static list |
| SSI bot filter | a `HeadlessChrome` user agent gets HTTP 403; normal browser UA and `chrome-extension://` origin get 200 | affects automated tests only | |
| Tests | `node --test` on pure modules | built in, no dependency | Jest |
