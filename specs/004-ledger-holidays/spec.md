# Trade ledger and Vietnam holidays

Requested 2026-12-28.

## Trade ledger
- The user records buys, sells, bonus shares and cash dividends per followed symbol.
- Average-cost method. No fees or tax. A sale larger than the holding on its date is refused.
- The row shows quantity, average cost, unrealized gain, realized gain and dividends.
- Removing a symbol keeps its trades. "Erase all" deletes them. Export and import include them.
- A holding saved by an earlier version is read as an opening buy.

## Holidays
- On confirmed HOSE/HNX holidays prices are not polled, alerts are not checked, and no day counts as missed.
- Dates the exchange has not announced only silence "no recent trade"; they never stop a download.
- `extension/lib/market-hours.js` needs the next year added when the exchange publishes its notice.
