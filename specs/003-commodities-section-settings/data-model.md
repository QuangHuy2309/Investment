# Data model

- **hiddenSections** (`chrome.storage.local`): array of market ids. Shown = enabled ids minus hidden; if that is empty, all enabled ids. Absent means all shown.
- **Commodity instrument**: key `COMMODITY:<CODE>`; code, group (agriculture, industrial, energy, metals), workbook column name. Name shown from message `good_<CODE>`.
- **Commodity bar**: date `YYYY-MM-01` (the month), open = high = low = close = monthly average in USD, volume 0, unit (`kg`, `mt`, `bbl`, `mmbtu`, `dmtu`, `toz`).
- **Quote**: as other markets plus `unit`; change is against the previous month.
