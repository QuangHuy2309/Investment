# Lessons learned (this project)

Format: what happened | lesson | how to apply

- 2026-12-25 | SSI returned 403 in headless tests | it blocks the `HeadlessChrome` user agent only | set a normal `--user-agent` before judging an API blocked.
- 2026-12-25 | `--load-extension` ignored by headless Edge | branded browsers ignore the flag | use `--remote-debugging-pipe --enable-unsafe-extension-debugging` and CDP `Extensions.loadUnpacked`.
- 2026-12-25 | VNDirect closes disagreed with three other feeds on 10% of days | a well-known source can still be wrong for this use | measure sources against each other before choosing.
- 2026-12-25 | SHS looked fresh although its last trade was 2 days old | fetch time is not trade time | judge freshness by the bar date too.
- 2026-12-25 | a single failed cross-check call left 4,980 of 4,989 days "unchecked" forever | a swallowed error plus incremental update means the gap is never revisited; unit tests passed, only the live run showed it | record what failed and retry from there; assert data-quality numbers in end-to-end tests.
- 2026-12-25 | monthly average return made one extreme year decide a month (FPT August 2008: +80%) | mean is not robust on short samples; seen only when the real heatmap was on screen | use the median, and show the back-test next to a "buy any month" baseline so the hit rate cannot mislead.
- 2026-12-25 | SC-003 (99.9% match with exchange closes) cannot be met: the free sources serve adjusted prices only | the criterion was written before checking what kind of prices the sources return | check a source's price adjustment before writing accuracy targets; compare only after the last corporate action, or add a raw source.
- 2026-12-25 | curl to api.hsx.vn gets "Request Rejected"; the same data loads on the hsx.vn page | the exchange blocks non-browser clients | for audits read HOSE's end-of-day statistics page in a browser; do not depend on its API in the extension.
- 2026-12-25 | restating a failed target as "after the last adjustment" is circular if the cut-off comes from where mismatches stop | the window would be chosen by the result | take the cut-off from independent data: HOSE's ceiling/floor midpoint differs from the previous close on ex-rights dates.

## 2026-12-25 Adding markets

- Generalising one market exposed hidden unit assumptions: an absolute price tolerance (0.011) hid 20% moves in coins below 1; "22 bars = 1 month" is false for 7-day markets; unit and period names were inside translated strings. Grep for literals and units before adding a market.
- Check data licences before designing: the existing Vietnam sources may not be published.

## 2026-12-25 Slow remove

- The storage lock covered network downloads, so every remove waited for them. Download outside the lock, lock only to write, and test a user action while requests are slow.
