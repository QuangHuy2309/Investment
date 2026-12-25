# Validation (2026-12-25)

| Check | Result |
|---|---|
| `node --test` | 38 pass |
| `node tests/e2e/run.mjs` (en light, en dark, vi light) | all steps pass; US replies stubbed |
| SC-001 existing Vietnam data | Keys unchanged, no migration |
| SC-003 ready-list history | Coins checked start between 2010 and 2021. US not checked (no key) |
| SC-004 crypto, 10 coins, 35 days, against CoinGecko | 348 of 350 days within 1%. Outliers: BTC 1.08%, XRP 1.47% (different reference-price methods), so the "within 1%" criterion is **not strictly met** |
| SC-004 US | **Open**: needs a Tiingo key |
| SC-005 network | Only the listed source hosts were contacted |
| Live Tiingo | **Open**: adapter built from Tiingo's documentation, never run against the service |

## Security review

- No new permission; host list and CSP `connect-src` name only the five sources (one in the public build).
- Tiingo key: password field, `chrome.storage.local` (not encrypted at rest by the browser), header only, not exported, not returned to pages, removed by "Erase all". Test-covered.
- Symbols are validated per market before they reach a URL. Messages from other extensions or pages are ignored. No `innerHTML`, `eval` or remote code.
- External links are user-clicked credit links with `rel="noreferrer"`.
