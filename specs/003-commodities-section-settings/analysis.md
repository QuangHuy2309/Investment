# Cross-artifact analysis

| Finding | Severity | Resolution |
|---|---|---|
| FR-005/SC-002 conflict with unit conversion, which reads a currency source even when Currencies is hidden | Medium | SC-002 excludes the exchange rate |
| SC-005 needs a live comparison, no task named it | Low | Part of T011 |
| Source is monthly; season text speaks of sessions and 200 days | Medium | T010 adds monthly window sizes and texts |
| Existing 30-day "unavailable" rule would mark every good unavailable | High | T007 sets the limit per market |
| Alert loop runs every 30 s and could re-download the workbook | High | T007 sets an alert interval per market |

FR-001 to FR-012 each have a task (FR-011 needs none: no sign-in code exists).
