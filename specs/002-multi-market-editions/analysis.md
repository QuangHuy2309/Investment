# Analysis of spec, plan and tasks (2026-12-25)

No critical issue. All FR-001..014 and SC-001..005 map to at least one task.

| ID | Severity | Finding | Resolution |
|---|---|---|---|
| U1 | HIGH | FR-006: existing texts say "thousand VND" and "about 10 months", wrong for US and crypto | Added to T009 |
| U2 | HIGH | The merge tolerance (0.011) would hide real changes in coins priced below 1 | T002 |
| U3 | MEDIUM | SC-004 cannot be checked for US without a Tiingo key | Recorded as open in validation.md |
| A1 | MEDIUM | FR-008 does not say when a crypto quote is stale | Stale when older than 3 refresh periods, at any hour; added to T001 |
| U4 | MEDIUM | Tiingo free plan allows 50 requests an hour | US refresh at most once an hour; added to T001 |
| I1 | LOW | Spec says "editions", plan says "markets" | Same thing; code uses "market" |
| C1 | LOW | FR-010: CC BY-NC means the published extension must stay free | Stated in docs/privacy.md (T012) |
