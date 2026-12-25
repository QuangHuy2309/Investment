# Quickstart: validation guide

Prerequisites: Chrome, Node 24. Paths exist only after implementation.

```powershell
node --test
```

Load: `chrome://extensions` → Developer mode → Load unpacked → `D:\Code\Investment\extension`.

| Check | Steps | Expected |
|---|---|---|
| US1 | add FPT, SHS, BSR; add ZZZ; remove one | 3 prices with source and time; ZZZ rejected; removed one no longer requested |
| US2 | open FPT history; go offline; reopen | >= 12 months, span shown; readable offline, marked stale |
| US4 | watch service-worker network; export; erase all | only SSI and DNSE hosts; export file opens; storage empty |
| US3 | open suggestion for FPT and for a ticker with < 12 months | windows with evidence, confidence, notice; refusal with reason |
| SC-003 | compare 20 tickers against exchange-published closes (manual sample) | >= 99.9% match |
