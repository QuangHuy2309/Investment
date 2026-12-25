# Contract: source adapter

Each file in `extension/sources/` exports:

```js
export const id;                                   // "ssi" | "dnse"
export async function daily(symbol, fromSec, toSec)    // Bar[] sorted by date
export async function intraday(symbol, fromSec, toSec) // Bar[] with time
export async function info(symbol)                     // ssi only: { exchange }
// Bar = { date | time, open, high, low, close, volume }
// throws SourceError { kind: "unknown-symbol" | "network" | "bad-payload" }
```

| Source | Daily | Intraday | Unknown symbol |
|---|---|---|---|
| ssi | `resolution=1D`, body `{code:"SUCCESS", data:{t,o,h,l,c,v}}`, numbers may be strings | `resolution=1` | empty arrays |
| dnse | `resolution=1D`, body `{t,o,h,l,c,v}` | `resolution=1` | HTTP 400 |

URLs are in [research.md](../research.md). `symbol` MUST match `^[A-Z0-9]{3}$` before it is put in a URL.
Unequal array lengths or non-numeric values: `bad-payload`, nothing stored.
