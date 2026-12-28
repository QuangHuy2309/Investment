# Research (checked 2026-12-28)

- **Decision**: World Bank "Pink Sheet" monthly workbook. **Rationale**: [CC BY 4.0](https://datacatalog.worldbank.org/search/dataset/0038238/commodity-prices-history-and-projections), monthly from 1960, one file holds every good, no key. **Rejected**: trading.hct.vn / MXV (live data behind login, no reuse licence found); free futures APIs (keys, no redistribution right); IMF/FRED (no clearer licence, one request per good).
- **File**: sheet `Monthly Prices`: names in row 5, units in row 6, `YYYYMmm` in column A from row 7; a missing value is text. Observed: 588,632 bytes, last row 2026M11, updated 2026-12-02.
- **Link**: the folder in the file URL changes over time, so read it from `https://www.worldbank.org/en/research/commodity-markets`; accept only `https://thedocs.worldbank.org/...CMO-Historical-Data-Monthly.xlsx`.
- **Parsing**: ZIP central directory plus `DecompressionStream('deflate-raw')`. No dependency, no DOMParser (absent in service workers).
- **CORS**: no allow-origin header seen; the extension's host permission covers it.
