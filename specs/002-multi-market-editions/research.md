# Research: data sources and terms (checked 2026-12-25)

Readings of published pages, not legal advice.

| Market | Source | Terms finding | Ships in public build |
|---|---|---|---|
| Crypto | Coin Metrics Community API (no key) | [CC BY-NC 4.0](https://kb.talostrading.com/coinmetrics/packages/coin-metrics-community-data): free, non-commercial, attribution | Yes |
| US | Tiingo, the user's own free key | Free plan is "Internal Use Only"; display or sharing with others needs a licence. The terms page returned HTTP 403, so per-user-key use in a distributed app is **unconfirmed** | No, until Tiingo confirms in writing |
| Vietnam | SSI, DNSE (as today) | [SSI terms](https://ssi.com.vn/dieu-khoan-dich-vu) forbid republishing to third parties without written consent; automated access not addressed. DNSE: no clause found | No, until written consent |

## Decisions

- **Decision**: Coin Metrics for crypto. **Rationale**: explicit licence, full history (BTC from 2010, DOGE from 2014), 1-minute reference rate, open CORS. **Rejected**: CoinGecko (1 year history, attribution plus cache rules), Kraken (terms forbid third-party apps), Binance and Coinbase (research or personal use only).
- **Decision**: Tiingo for US with a user-supplied key sent in the `Authorization` header. **Rationale**: 30+ years of adjusted daily data on the free plan, 50 requests/hour. **Rejected**: Twelve Data (apps shown to users need a business plan), Alpha Vantage (full history is paid), Yahoo and Stooq (no permission).
- **Decision**: one codebase, two builds. The full build (private use) has all three tabs; `node scripts/package.mjs` writes a public build holding only permitted markets. This satisfies FR-010 and FR-014.
- **Decision**: instrument keys `FPT` (Vietnam, unchanged), `US:AAPL`, `CRYPTO:BTC`. **Rationale**: no data migration and no symbol collisions.
- US and crypto have one source, so their rows are stored as `unchecked`.
