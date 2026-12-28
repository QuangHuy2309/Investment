# Feature Specification: Commodities Section and Section Visibility Settings

**Feature Branch**: `003-commodities-section-settings`

**Created**: 2026-12-28

**Status**: Ready (option A chosen 2026-12-28)

**Input**: User description: "Also, I want to add new section, for user track goods, you can refer to https://trading.hct.vn/ to check and find other resource if it not support. And I want to a setting that user can tick to show each section like "VietNam Share, International, crypto,..." you should name it again for specific correct name (because i dont know)."

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Choose which sections are shown (Priority: P1)

A user opens settings and ticks the sections they care about. Only ticked sections appear. Each section has a name that says exactly what it holds.

| Today | New English name | New Vietnamese name |
|---|---|---|
| Vietnam | Vietnam Stocks | Cổ phiếu Việt Nam |
| International | US Stocks | Cổ phiếu Mỹ |
| Crypto | Cryptocurrencies | Tiền mã hóa |
| Currencies | Currencies & Gold | Ngoại tệ & Vàng |
| (new) | Commodities | Hàng hóa |

"International" is renamed because the section holds US-listed companies only.

**Why this priority**: Useful on its own with the sections that already exist, and needed before a fifth section crowds the view.

**Independent Test**: Untick two sections, close and reopen the extension, and confirm only the ticked sections appear; tick them again and confirm their lists are unchanged.

**Acceptance Scenarios**:

1. **Given** all sections are shown, **When** the user unticks one, **Then** it disappears at once and stays hidden after a restart.
2. **Given** a hidden section with followed items, **When** the user ticks it again, **Then** its list, history and price alerts are as before.
3. **Given** only one section is ticked, **When** the user tries to untick it, **Then** it stays ticked and the reason is shown.
4. **Given** a section has price alerts, **When** the user unticks it, **Then** the user is told that those alerts pause while the section is hidden.

---

### User Story 2 - Follow commodities (Priority: P2)

A user follows goods such as coffee, rice, crude oil, soybeans or copper, and sees each price with its unit, currency, date and source.

**Why this priority**: The new content the user asked for.

**Independent Test**: Open the Commodities section, add coffee and crude oil, and compare the shown values with the source's own publication.

**Acceptance Scenarios**:

1. **Given** the Commodities section, **When** the user opens the ready-made list, **Then** goods are grouped as Agriculture, Energy, Metals and Industrial materials.
2. **Given** a followed good, **When** the user views it, **Then** price, unit (for example per kg, per tonne, per barrel), currency, price date and source are shown.
3. **Given** the source cannot be reached, **When** the user opens the section, **Then** the last stored price is shown and marked stale.

---

### User Story 3 - History and timing statistics for commodities (Priority: P3)

A user opens a followed good and sees its price history and the months in which it has tended to rise or fall.

**Why this priority**: Matches the other sections but depends on story 2.

**Independent Test**: Open a good with at least 3 years of history and check that the monthly statistics, the back-test and the advice notice appear.

**Acceptance Scenarios**:

1. **Given** a good with enough history, **When** the user opens it, **Then** the monthly statistics and back-test appear with the "not financial advice" notice.
2. **Given** a good with too little history, **When** the user opens it, **Then** statistics are refused with the reason.

---

### Edge Cases

- A link or remembered choice points to a hidden section: the first ticked section opens instead.
- A newly added section after an update: it is shown, and earlier ticks are unchanged.
- A build that does not include a section (no permitted source): that section has no tick box.
- A source renames or drops a good: the entry is marked unavailable and is not removed silently.
- Exchange names and units differ between goods: prices of different units are never compared or summed.

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: Users MUST be able to show or hide each section with a tick box in settings.
- **FR-002**: At least one section MUST remain shown.
- **FR-003**: All sections MUST be shown by default, including after an update.
- **FR-004**: The choice MUST persist on the device and apply to every screen of the extension.
- **FR-005**: A hidden section MUST NOT contact its data sources or raise alerts, and MUST keep its stored data.
- **FR-006**: Sections MUST use the names in the table of user story 1, in Vietnamese and English.
- **FR-007**: A Commodities section MUST offer a ready-made list grouped as Agriculture, Energy, Metals and Industrial materials, with coffee, rice, rubber, soybeans, maize, wheat, sugar, cotton, crude oil, natural gas and copper where the source covers them.
- **FR-008**: Each commodity price MUST show its unit, currency, date, source and how often the source updates.
- **FR-009**: Commodity price data MUST be the monthly international average prices published by the World Bank (open licence CC BY 4.0, credited), so that the section may ship in the public release. Daily or intraday futures prices are out of scope.
- **FR-010**: Every data source MUST be free, need no account, and have its terms recorded; the public release MUST include only sources whose terms allow distribution.
- **FR-011**: The system MUST NOT sign in to, or use accounts of, any trading platform, and MUST place no trades.
- **FR-012**: Commodities MUST support export and erase like the other sections.

### Key Entities

- **Section**: a group the user can show or hide; name in two languages, shown or hidden.
- **Commodity**: a good the user follows; name, group, unit, currency, source.
- **Commodity Price**: value, date, source, update frequency.

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A user can hide or show a section in 3 clicks or fewer.
- **SC-002**: No price, history or alert request is made for a hidden section. The exchange rate used to show prices in VND or USD is still fetched.
- **SC-003**: Hiding and showing a section loses none of its stored items.
- **SC-004**: A user can add a commodity from the ready-made list in under 30 seconds.
- **SC-005**: Shown commodity prices equal the source's published values for a sample of 10 goods.
- **SC-006**: 100% of shown commodity prices carry unit, date and source.

## Assumptions

- "Goods" means exchange-traded raw commodities (hàng hóa), as listed on trading.hct.vn, not shop retail prices.
- Gold and silver stay in "Currencies & Gold".
- trading.hct.vn is a reference for the list and grouping only. On 2026-12-28 it showed exchange futures delayed 10 minutes without login, with live prices behind a login; no licence to reuse them was found (its terms were not reviewed in full).
- Chosen source: World Bank commodity price data, monthly since 1960, [licensed CC BY 4.0](https://datacatalog.worldbank.org/search/dataset/0038238/commodity-prices-history-and-projections).
- Price alerts for commodities follow the existing behaviour and are only as current as the source (one new value a month).
- Industrial materials follow the MXV grouping: coffee, cocoa, sugar, cotton, rubber, palm oil.
