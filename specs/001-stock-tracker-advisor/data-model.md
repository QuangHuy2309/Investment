# Data Model

Prices are numbers in thousand VND, as the sources return them. Dates are `YYYY-MM-DD` in Asia/Ho_Chi_Minh.

## WatchlistItem (`storage.local.watchlist`)
`symbol` (3 uppercase letters or digits), `exchange` (HOSE|HNX|UPCOM|unknown), `addedAt`, `status` (active|stale|unavailable).
Rules: unique symbol; max 50; accepted only if the primary source returns bars.
State: active → stale (fetch failed) → active; stale → unavailable (no new bars for 30 days) → removed by user.

## PriceRecord (IndexedDB `prices`, key `[symbol, date]`)
`open, high, low, close, volume, source, fetchedAt, check` (matched|mismatch|unchecked).
Rules: all prices > 0; `low <= open, close <= high`; volume >= 0; date not in the future. Invalid bar is dropped and counted.
An existing row is never changed silently (see AdjustmentEvent).

## Quote (`storage.local.quotes`, last value per ticker, kept so it can be shown stale offline)
`symbol, price, change, changePct, barTime, barDate, fetchedAt, source`. UI shows the delay label and `barTime`.

## AdjustmentEvent (IndexedDB `events`)
`symbol, detectedAt, firstChangedDate, oldClose, newClose`. Created when refetched overlap differs beyond tolerance; the full series is then replaced and the user is told.

## SourceStatus (`storage.local.sources`)
`id, lastOk, lastError`. Terms notes live in research.md.

## SeasonalPhase (computed, not stored)
`symbol, month (1-12), direction (up|down|flat), avgReturn, hitRate, years, confidence (low|medium|high)`.
- up: avgReturn > 0 and hitRate >= 0.6; down: avgReturn < 0 and up-rate <= 0.4; else flat.
- confidence: low if years < 3; high if years >= 5 and hitRate >= 0.7; else medium.

## Suggestion (computed)
`symbol, buyWindow, sellWindow, evidence (phases), confidence, backtestHitRate, generatedAt, notice`.
- buyWindow = month before the longest consecutive run of up months; sellWindow = last month of that run.
- Refused when history < 12 months; multi-year view needs >= 3 years.
- backtestHitRate: for each past year, phases computed from earlier years only; share of years the suggested window closed higher. Shown as "not enough data" if under 3 test years.

## Settings (`storage.local.settings`)
`language (vi|en), refreshMinutes (default 5, min 1)`.
