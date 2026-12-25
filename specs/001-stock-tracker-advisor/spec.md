# Feature Specification: Stock Watchlist Tracker with Buy/Sell Timing Suggestions

**Feature Branch**: `001-stock-tracker-advisor` (no git branch created)

**Created**: 2026-12-25

**Status**: Draft

**Input**: User description (Vietnamese, summarized): Build an extension that tracks stock-market status. Research how far back data can be pulled from stock exchanges (at least 1 year preferred); sources must be standard, reputable and correct. The user follows a watchlist of tickers and only those tickers are fetched, not the whole market. Add investment suggestions: for promising tickers, find the phases in which price tends to rise or fall (within a year and across multiple years) and suggest when to buy and when to sell. History must be stored. All data stays local; no user information is stored; security is ensured. Ask about anything unclear.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Follow a watchlist with trustworthy price data (Priority: P1)

A user adds the tickers they care about to a personal watchlist. The extension shows the latest price and change for each ticker and tells the user where each number came from and when it was last updated. Only watchlist tickers are retrieved.

**Why this priority**: Without correct, sourced data for chosen tickers there is nothing to analyze. This alone is a usable MVP (a private price tracker).

**Independent Test**: Add 3 valid tickers, confirm each shows price, change, source name and update time; confirm no other tickers were requested; remove one and confirm it disappears and stops being fetched.

**Acceptance Scenarios**:

1. **Given** an empty watchlist, **When** the user adds a valid ticker, **Then** its latest price, daily change, source and last-updated time are shown.
2. **Given** a watchlist with tickers, **When** the data source is unreachable, **Then** the last stored values are shown clearly marked as stale with their timestamp, plus a readable error.
3. **Given** the user types an unknown ticker, **When** they try to add it, **Then** it is rejected with a clear message and nothing is stored.
4. **Given** a ticker was added, **When** the user removes it, **Then** it is no longer fetched and its stored history is deleted or kept only if the user chooses to keep it.

---

### User Story 2 - Build and keep local price history (Priority: P2)

For each watchlist ticker, the extension retrieves at least 12 months of daily price history (more years when the source allows), stores it on the user's device, and keeps it up to date incrementally. The user can view the history and see how many years are available per ticker.

**Why this priority**: History is the input for every suggestion and for seasonal views; it must exist before US3.

**Independent Test**: Add a ticker, confirm at least 12 months of daily records appear, go offline, confirm history is still viewable; reopen next day, confirm only the new days were fetched.

**Acceptance Scenarios**:

1. **Given** a newly added ticker, **When** history loads, **Then** at least 12 months of daily open/high/low/close/volume are stored and the available span is displayed.
2. **Given** stored history, **When** the extension next updates, **Then** only missing days are fetched and no existing record is altered silently.
3. **Given** a source returns fewer years than the target, **When** history loads, **Then** the user sees the actual span and a note that it is shorter than wanted.
4. **Given** a record from two independent sources disagrees beyond a tolerance, **When** loading, **Then** the discrepancy is flagged to the user instead of being hidden.

---

### User Story 3 - Seasonal phase view and buy/sell timing suggestions (Priority: P3)

For each watchlist ticker, the user sees the phases of the year in which the ticker has historically tended to rise or fall (per year and across multiple years when available), together with suggested buy and sell windows. Each suggestion shows the evidence behind it (period, number of years observed, how often the pattern held) and a confidence level, and always carries a notice that it is informational, not financial advice and not a guarantee.

**Why this priority**: This is the headline value, but it depends on US1 and US2.

**Independent Test**: With at least 12 months stored for a ticker, open its suggestion view and confirm it lists rising/falling phases, a buy window and a sell window, the evidence for each, and the disclaimer; with too little history confirm it refuses to suggest and says why.

**Acceptance Scenarios**:

1. **Given** a ticker with enough history, **When** the user opens its suggestions, **Then** rising and falling phases, a suggested buy window and a suggested sell window are shown with supporting evidence and confidence.
2. **Given** a ticker with less than the minimum history, **When** the user opens suggestions, **Then** no buy/sell timing is given and the reason and the needed history length are shown.
3. **Given** a pattern seen in only one year, **When** suggestions are produced, **Then** it is labelled low confidence.
4. **Given** the user views any suggestion, **When** it is displayed, **Then** the not-financial-advice notice is visible with it.

---

### User Story 4 - Private, local-only operation (Priority: P2)

The user can trust that watchlist, history and settings never leave their device except for the minimal requests needed to fetch public market data, that no account or personal information is collected, and that they can export or erase everything.

**Why this priority**: Stated as a hard requirement; affects every other story.

**Independent Test**: Inspect outgoing requests while using the extension: only market-data requests appear and carry no personal identifiers; erase all data and confirm nothing remains.

**Acceptance Scenarios**:

1. **Given** normal use, **When** network traffic is inspected, **Then** requests contain only what is needed to fetch the requested tickers' public data.
2. **Given** stored data, **When** the user chooses "erase all", **Then** watchlist, history and settings are removed.
3. **Given** the user chooses export, **When** they confirm, **Then** their watchlist and history are saved to a file they control.

### Edge Cases

- Ticker delisted, suspended, or renamed: show status, stop fetching, keep history readable.
- Market closed, holiday, or weekend: show last close and the market status, no false "no data" error.
- Stock splits, dividends, rights issues: price series must be adjusted or clearly flagged so patterns are not distorted.
- Trading halts or price-limit days (floor/ceiling): handled as normal days but visible in history.
- Source rate-limits or changes format: degrade to stale data with a message, never show wrong numbers as if fresh.
- Browser storage full or cleared by the user: warn, re-fetch history on demand.
- Very large watchlist: allow a maximum and say so.
- Two sources disagree: flag, do not average silently.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to add, view and remove tickers in a personal watchlist.
- **FR-002**: System MUST retrieve data only for watchlist tickers, never the whole market.
- **FR-003**: System MUST validate a ticker against the supported market before accepting it.
- **FR-004**: System MUST show, for every price shown, its source name and last-updated time.
- **FR-005**: System MUST use only data sources that are official or from recognized reputable providers; each source and its terms of use MUST be documented, and the extension MUST respect those terms.
- **FR-006**: System MUST retrieve and store at least 12 months of daily history per watchlist ticker, and more years when the source provides them, and MUST display the actual span available.
- **FR-007**: System MUST update stored history incrementally and MUST NOT silently overwrite existing records.
- **FR-008**: System MUST work from stored data when offline, marking it as stale.
- **FR-009**: System MUST detect and flag corporate-action effects (splits, dividends, rights) and discrepancies between sources.
- **FR-010**: System MUST identify, per ticker, phases of the year with historical tendency to rise and to fall, within one year and across multiple years when available.
- **FR-011**: System MUST present suggested buy and sell windows with evidence (period, years observed, frequency the pattern held) and a confidence level.
- **FR-012**: System MUST refuse timing suggestions when history is below a documented minimum and explain why.
- **FR-013**: System MUST show a visible notice that suggestions are informational, not financial advice, and not guaranteed.
- **FR-014**: System MUST keep all watchlist, history and settings data on the user's device only.
- **FR-015**: System MUST NOT collect or store personal information, account identifiers, or usage analytics.
- **FR-016**: System MUST NOT send watchlist contents or stored history to any server other than the minimal public-data requests required to fetch the requested tickers.
- **FR-017**: Users MUST be able to export and to erase all stored data.
- **FR-018**: System MUST NOT require or store any credentials, keys or accounts for data sources (see FR-020).
- **FR-019**: Markets in scope for v1 are Vietnam only (HOSE, HNX, UPCOM). Other markets are out of scope.
- **FR-020**: System MUST rely only on free public data sources that need no payment, no user account and no user-supplied key. Because free sources vary in accuracy, every stored price MUST be cross-checked against a second free source wherever that source has the same day, and otherwise marked as unchecked (see FR-009), and the terms of use of each source MUST be recorded.
- **FR-021**: System MUST provide end-of-day history and delayed intraday prices for watchlist tickers while the market is open, MUST label intraday prices with their delay, and MUST refresh them no faster than the source's terms allow. Real-time prices are out of scope.

### Key Entities

- **Watchlist Item**: A ticker the user follows; market, date added, status (active, suspended, delisted).
- **Price Record**: One trading day for one ticker: open, high, low, close, volume, adjustment flag, source, retrieval time.
- **Data Source**: Name, provider type (official or reputable third party), terms of use, coverage span, last successful retrieval.
- **Seasonal Phase**: A period of the year for a ticker with its rise/fall tendency, years observed, frequency the pattern held, confidence.
- **Suggestion**: A buy or sell window derived from phases, with evidence, confidence, generated date, and the advice notice.
- **Settings**: User preferences stored locally (no personal identity).

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-010**: The user can add the 10 largest HOSE companies in one action and see suggestions for all watchlist tickers ranked by back-test edge over buying in any month, with the advice notice.
- **SC-001**: A user can add a ticker and see its latest price with source and update time in under 10 seconds on a normal connection.
- **SC-002**: For 100% of watchlist tickers, at least 12 months of daily history is available, or the shortfall is explicitly shown to the user.
- **SC-003**: In an audit of 20 tickers, stored closing prices match the exchange's closes for at least 99.9% of sampled trading days on or after each ticker's last ex-rights date. Earlier days are excluded because stored history is adjusted for dividends and splits and the exchange shows prices as traded. The ex-rights date comes from the exchange's own data, not from the stored prices.
- **SC-004**: Only watchlist tickers are requested: in a test with a 10-ticker watchlist, 0 requests are made for other tickers.
- **SC-005**: With no connection, 100% of previously stored tickers and history remain viewable, marked as stale.
- **SC-006**: Every suggestion shown includes evidence, confidence and the advice notice (100% of sampled suggestions).
- **SC-007**: A traffic inspection of a full session finds 0 requests carrying personal identifiers, and "erase all" leaves 0 stored records.
- **SC-009**: 100% of intraday prices shown are labelled with their delay and retrieval time.
- **SC-008**: In a back-test over the stored history, the share of past years in which the price rose from the suggested buy window to the suggested sell window, using only data from before each year, is reported to the user (the extension reports its own historical hit rate rather than promising results).

## Assumptions

- "Extension" means a browser extension used by individual investors; mobile apps are out of scope for v1.
- The deliverable of this spec is the capability set for that extension; research on data sources is recorded for the planning phase, not decided here.
- Language for the interface: Vietnamese and English, defaulting to the user's browser language.
- Decisions confirmed by the user on 2026-12-25: Vietnam only; free public sources only; end-of-day plus delayed intraday; browser extension.
- Suggestions are explainable and based on the ticker's own historical patterns (trend and seasonality), not opaque predictions; they never place trades.
- The extension does not create accounts, sync to a cloud, or share data; any backup is a manual export by the user.
- Minimum history for suggestions defaults to 12 months for a yearly view and 3 years for a multi-year view; below that, only the data view is offered.
- Preliminary research (to be verified in planning): Vietnamese exchange history goes back to 2000 (HOSE) and 2005 (HNX); broker feeds such as SSI FastConnect Data expose daily OHLC for HOSE/HNX/UPCOM but their access and fee terms were not confirmed; HOSE's own data products target licensed information vendors and their current fees and redistribution rules were not found; open-source aggregators exist but their upstream sources and history depth vary by provider and must be checked individually. Data-source terms and redistribution rights are a dependency for planning.
