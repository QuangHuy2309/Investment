# Implementation Plan: Commodities Section and Section Visibility Settings

**Branch**: `003-commodities-section-settings` | **Date**: 2026-12-28 | **Spec**: [spec.md](spec.md)

## Summary

Add a fifth market, `commodity`, fed by the World Bank monthly price workbook, and a settings card that hides or shows sections.

## Technical Context

**Language/Version**: JavaScript ES modules, Manifest V3, Node 24 for tests
**Primary Dependencies**: none (ZIP inflation by `DecompressionStream`, XML by regular expressions)
**Storage**: `chrome.storage.local` (new key `hiddenSections`), IndexedDB price history
**Testing**: `node --test`; `tests/e2e/run.mjs` with live data
**Target Platform**: Chromium browsers
**Project Type**: browser extension
**Constraints**: no remote code; only listed hosts; workbook about 600 KB, downloaded at most every 6 hours per worker life

## Constitution Check

`.specify/memory/constitution.md` is an unfilled template: no gates. The spec's own rules apply (local data, permitted sources, no accounts). Pass, before and after design.

## Project Structure

```text
extension/sources/worldbank.js   new: discover workbook link, unzip, parse, serve bars
extension/lib/sections.js        new: which sections are shown
extension/lib/markets.js         commodity market, per-market cadence fields
extension/background.js          skip hidden sections; per-market history, staleness, alert cadence
extension/ui/*                   settings card, grouped goods picker, units, month labels
extension/_locales/*             section names, goods names
scripts/package.mjs              commodity ships in the public build
tests/                           commodity.test.js plus updates
```

**Structure Decision**: keep the existing layout; a market stays one entry in `markets.js` plus one source file.

## Complexity Tracking

None.
