# Contract: UI ↔ service worker messages

`chrome.runtime.sendMessage({type, ...})` → `{ok: true, data}` or `{ok: false, error}`. Messages from other extensions or web pages are not accepted.

| type | input | data |
|---|---|---|
| `add` | symbol | WatchlistItem |
| `remove` | symbol, keepHistory | - |
| `list` | - | items with latest Quote |
| `history` | symbol | {rows: PriceRecord[], events, error} |
| `suggest` | symbol | Suggestion or refusal reason |
| `export` | - | JSON of watchlist, settings, history |
| `eraseAll` | - | - |

UI rules: every price shows source and time; every suggestion shows the not-financial-advice notice; fetched strings are written with `textContent` only.

`overview` → every watchlist ticker's suggestion plus `edge` (back-test hit rate minus baseline, or null), sorted descending.
