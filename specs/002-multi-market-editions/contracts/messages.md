# Message changes

| Type | Request | Reply |
|---|---|---|
| list | `{market}` | instruments of that market with quote, stale, noRecentTrade |
| add | `{market, symbol}` | instrument; errors add `no-key`, `bad-key`, `rate-limit` |
| overview | `{market}` | ranked suggestions for that market |
| remove, history, suggest | `{symbol: key}` | unchanged |
| setAlert | `{symbol, low, high}`; both empty deletes | `invalid-range` when not positive and ordered |
| remove | `{symbol}` | deletes quote, alert and history |
| setKey | `{key}` (empty removes) | `{saved}`; `invalid-key` when malformed |
| keyStatus | none | `{saved}`; the key itself is never returned |
| export, eraseAll | unchanged | export never contains the key |
