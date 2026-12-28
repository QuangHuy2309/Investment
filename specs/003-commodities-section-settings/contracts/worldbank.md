# Source contract: `sources/worldbank.js`

- `daily(code, from, to)`: monthly bars in range, oldest first. Unknown code: `unknown-symbol`. Changed layout or link: `bad-payload`.
- `intraday(code)`: latest month stamped now, so a price alert can act on it.
- `info()`: `{ exchange: 'unknown' }`.
- `GOODS`: `{ CODE: [group, column name] }`.
