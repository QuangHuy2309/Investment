# Data model changes

- **Instrument key**: `SYMBOL` (Vietnam), `US:SYMBOL`, `CRYPTO:SYMBOL`. Used as `symbol` in watchlist, quotes, history, prices, events, hidden.
- **Market**: `vn` | `us` | `crypto`. Derived from the key, never stored per row.
- Symbol formats: vn `^[A-Z0-9]{3}$`; us `^[A-Z]{1,5}(-[A-Z])?$`; crypto `^[A-Z0-9]{2,10}$`.
- Limit: 50 instruments per market.
- Storage keys added: `market` (selected tab), `tiingoKey` (`^[A-Za-z0-9]{20,64}$`, never exported). `backoff` becomes `{ [market]: { failures, until } }`.
- Price units: thousand VND (vn), US dollars (us, crypto). Crypto bars carry close only: open = high = low = close, volume 0.
- Existing data needs no migration.
