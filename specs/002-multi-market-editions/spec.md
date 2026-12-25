# Feature Specification: Vietnam, International and Crypto Editions

**Feature Branch**: `002-multi-market-editions`

**Created**: 2026-12-25

**Status**: Draft

**Input**: User description: "Now I want 3 version, 1 is for Vietnam internal, 1 is for International. It'll collect Share from big corp, or big company,.. and 3 is for coin like bitcoin, dogde coin,..."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Keep the Vietnam edition as it is (Priority: P1)

A current user keeps their Vietnamese watchlist, stored history and suggestions, and notices no loss of function.

**Why this priority**: It already works and holds the user's data. The other editions must not break it.

**Independent Test**: Upgrade an installation that has a watchlist and history, then check every existing screen and value.

**Acceptance Scenarios**:

1. **Given** an existing watchlist, **When** the new release is installed, **Then** all tickers, history and settings are still there.
2. **Given** the Vietnam edition, **When** the user views any ticker, **Then** only Vietnamese exchanges and thousand-VND prices are shown.

---

### User Story 2 - Follow large international companies (Priority: P2)

A user starts from a ready-made list of large companies, adds or removes names, and gets the same price view, one-month chart, history, and buy/sell timing as in the Vietnam edition.

**Why this priority**: It is the largest new audience and reuses the existing experience.

**Independent Test**: Pick three companies from the ready list and see price, chart, history of at least 12 months and a suggestion for each.

**Acceptance Scenarios**:

1. **Given** an empty international watchlist, **When** the user opens the company list, **Then** large companies are offered for selection.
2. **Given** a followed company, **When** the user opens it, **Then** prices show their currency and the market they come from.
3. **Given** a company outside the ready list, **When** the user enters its symbol, **Then** it is added if the market is covered, or rejected with a reason.

---

### User Story 3 - Follow crypto coins (Priority: P3)

A user follows coins such as Bitcoin and Dogecoin and sees price, chart, history and timing statistics, with markets open all day and every day.

**Why this priority**: Separate audience with different behaviour (no market close, larger swings, shorter history).

**Independent Test**: Follow Bitcoin and Dogecoin and check price updates on a weekend, the history length and the suggestion or its refusal.

**Acceptance Scenarios**:

1. **Given** a followed coin, **When** the user views it on a weekend, **Then** the price is current and not marked stale or market-closed.
2. **Given** a coin with under 12 months of history, **When** the user asks for a suggestion, **Then** it is refused with the reason.

### Edge Cases

- A free data source changes, limits or stops its service: stored data stays readable and is marked stale.
- Two markets use the same symbol: entries stay distinct per edition.
- Stock splits, or coin redenomination, distort old prices.
- Very small prices (fractions of a cent) must not display as zero.
- Very large swings must not produce a suggestion that reads as certain.
- Market holidays and time zones differ per market.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: One extension MUST offer three sections: Vietnam, International and Crypto, switchable at any time, each with its own watchlist.
- **FR-002**: The Vietnam edition MUST keep all current functions and existing user data.
- **FR-003**: The International section MUST cover US-listed companies only, offer a ready-made list of the largest ones, and let users add any other US-listed symbol.
- **FR-004**: The Crypto edition MUST offer a ready-made list of major coins, including Bitcoin and Dogecoin, and let users add others the source covers.
- **FR-005**: Every edition MUST provide watchlist, latest price with its time and source, one-month mini chart, stored history of at least 12 months where it exists, and export and erase.
- **FR-006**: Every edition MUST provide the existing timing suggestion with buy and sell months, reference price ranges, back-test and refusal rules, stating it is not financial advice.
- **FR-007**: Every price MUST show its currency and precision suited to its size.
- **FR-008**: Market-hours and staleness rules MUST follow each market; crypto has no closing time.
- **FR-009**: Each edition MUST fetch only the symbols the user follows.
- **FR-010**: The extension will be published for other people. Every data source MUST be reputable, free, and have published terms that allow use by a distributed extension. A source without such permission MUST NOT ship in the published release.
- **FR-013**: The published release MUST include a privacy statement listing what is stored and which sources are contacted, and MUST show the not-financial-advice notice wherever a suggestion appears.
- **FR-014**: If no permitted source exists for a section, that section MUST be left out of the published release and the reason reported before building it.
- **FR-011**: The product MUST store data only on the user's device, create no accounts and place no trades.
- **FR-012**: Every edition MUST be available in Vietnamese and English.

### Key Entities

- **Edition**: Vietnam, International or Crypto; its markets, currency, trading hours and ready-made list.
- **Instrument**: a share or a coin followed within one edition; symbol, name, market, currency.
- **Price history**: dated closes per instrument, with source and time fetched.
- **Suggestion**: buy and sell periods and price ranges, evidence, confidence, or a refusal.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: After upgrading, 100% of existing Vietnamese watchlist entries and history remain.
- **SC-002**: A new user follows a first international company or coin and sees its price within 1 minute.
- **SC-003**: At least 12 months of history appears for every instrument on the ready-made lists that has existed that long.
- **SC-004**: Stored closes for a sample of 10 instruments per new edition match a second reputable source within 1%.
- **SC-005**: No data leaves the device except requests for the followed symbols.

## Assumptions

- Suggestions use the same method in all editions; only history length and market calendar differ.
- "Big company" means the largest listed companies by market value; the ready-made list is a starting point the user can change.
- Crypto prices are quoted in US dollars.
- If a free source requires a personal key, the user supplies their own, stored only on their device.
- Delayed prices are acceptable, as in the Vietnam edition; no real-time streaming or portfolio tracking.
- Added 2026-12-25 by the user: price-range alerts on live prices (checked every 30 seconds, ignoring trades older than 10 minutes), and removing an instrument deletes its history without asking.
- Decisions confirmed by the user on 2026-12-25: one extension with three sections; US market only for International; published for other people. This replaces the private-use-only decision of the first feature.
- The current Vietnam sources were chosen for private use; whether their terms allow publishing is unverified and is the first planning task.
- Legal limits on showing buy/sell timing to other people differ by country and are not yet checked.
- Source availability, limits and terms are verified during planning.
