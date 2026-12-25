# Check it

1. `node --test`
2. `node tests/e2e/run.mjs vi light` and `node tests/e2e/run.mjs en dark`
3. Load `extension/` unpacked. Vietnam tab: existing tickers are still there. Crypto tab: add BTC and DOGE. International tab: paste your own Tiingo key, then add AAPL.
4. `node scripts/package.mjs`, load `dist/public/` unpacked: only the Crypto tab.
