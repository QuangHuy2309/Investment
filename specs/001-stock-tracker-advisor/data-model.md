# Data Model

Prices are numbers in thousand VND, as the sources return them. Dates are `YYYY-MM-DD` in Asia/Ho_Chi_Minh.

## WatchlistItem (`storage.local.watchlist`)
`symbol` (3 uppercase letters or digits), `exchange` (HOSE|HNX|UPCOM|unknown), `addedAt`, `status` (active|stale|unavailable).
Rules: unique symbol; max 50; accepted only if a source (primary, else cross-check) returns bars.
State: active → stale (fetch failed) → active; stale → unavailable (no new bars for 30 days) → removed by user.

## PriceRecord (IndexedDB `prices`, key `[symbol, date]`)
`open, high, low, close, volume, source, fetchedAt, check` (matched|mismatch|unchecked).
Rules: all prices > 0; `low <= open, close <= high`; volume >= 0; date not in the future. Invalid bar is dropped and counted.
An existing row is never changed silently (see AdjustmentEvent).

## Quote (`storage.local.quotes`, last value per ticker, kept so it can be shown stale offline)
`symbol, price, change, changePct, barTime, barDate, fetchedAt, source`. UI shows the delay label and `barTime`; a barDate more than 1 weekday old is marked "no recent trade".

## AdjustmentEvent (IndexedDB `events`)
`symbol, detectedAt, firstChangedDate, oldClose, newClose`. Created when refetched overlap differs beyond tolerance; the full series is then replaced and the user is told.

## SourceStatus (`storage.local.sources`)
`id, lastOk, lastError`. Terms notes live in research.md.

## SeasonalPhase (computed, not stored)
`symbol, month (1-12), direction (up|down|flat), typical, hitRate, years, confidence (low|medium|high)`.
- up: typical > 0 and hitRate >= 0.6; down: typical < 0 and up-rate <= 0.4; else flat.
- confidence: low if years < 3; high if years >= 5 and hitRate >= 0.7; else medium.

## Suggestion (computed)
`symbol, buyWindow, sellWindow, evidence (phases), confidence, backtestHitRate, generatedAt, notice`.
- Monthly return: last close of the month against last close of the previous month. The current, unfinished month is excluded.
- typical: median over years (one extreme year must not decide); hitRate: share of years with a positive return (for `down`, hitRate is the share negative); years: number of samples.
- The run of up months may wrap from December to January. buyWindow = the month before the longest run (ties: highest summed typical); sellWindow = last month of the run. No up month, or all 12 up: no windows, with the reason.
- Refused when history < 12 months; multi-year view needs >= 3 years.
- backtestHitRate: for each past year, phases computed from earlier years only; share of those years in which the close rose from the end of the buy month to the end of the sell month. Shown as "not enough data" if under 3 test years. `baseline`: share of all same-length spans in the test years that rose, shown beside it.

## Settings (`storage.local.settings`)
`refreshMinutes (default 5, min 1)`. Language follows the browser.

Quote.month: last ~22 daily closes ending at the current price, for the popup mini chart.

Suggestion.zones (null without a window or with under 3 past windows): buy = 10th-35th percentile of the last 60 closes; move = 25th-75th percentile of past window returns; sell = middle of buy moved by move; years. Reference only, not a forecast.

Language: browser default; the user may choose vi or en (storage key `lang`).
