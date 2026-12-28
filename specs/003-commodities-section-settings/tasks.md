# Tasks

## Phase 1: Sections (US1)
- [x] T001 [US1] `lib/sections.js` with test: shown ids, never empty (FR-002, FR-003)
- [x] T002 [US1] `background.js`: no fetch, alert, badge or list for hidden sections (FR-005)
- [x] T003 [US1] `ui/common.js`, `popup.js`, `detail.js`: tabs and remembered market follow shown sections (FR-004)
- [x] T004 [US1] `detail.html`/`detail.js` settings card, popup link, pause notice (FR-001)
- [x] T005 [US1] Rename sections in both locales; tabs wrap (FR-006)

## Phase 2: Commodities (US2)
- [x] T006 [US2] `sources/worldbank.js` with fixture test (FR-009, FR-010)
- [x] T007 [US2] `lib/markets.js` commodity entry; cadence fields used by `background.js`
- [x] T008 [US2] Popup: grouped picker, names, units, month label, credit (FR-007, FR-008)
- [x] T009 [US2] Manifest hosts, CSP, `package.mjs`, `docs/privacy.md`, privacy and package tests

## Phase 3: History and statistics (US3)
- [x] T010 [US3] `season.js` monthly window sizes; detail page units, month dates, texts (FR-012)

## Phase 4: Verify
- [x] T011 `node --test`, live source check, browser check

Order: T001 to T005, then T006 to T009, then T010, T011. No parallel work.
