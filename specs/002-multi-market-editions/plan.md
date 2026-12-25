# Implementation Plan: Vietnam, International and Crypto

**Branch**: `master` | **Date**: 2026-12-25 | **Spec**: [spec.md](spec.md) | **Research**: [research.md](research.md)

## Technical Context

Plain JavaScript ES modules, Manifest V3, no build step, no dependencies. IndexedDB and `chrome.storage.local`. Tests: `node --test` and `tests/e2e/run.mjs` in headless Edge.

## Constitution Check

The constitution is an unfilled template: no gates. Project rules kept: local data only, no accounts, no trades, `textContent` only, strict CSP.

## Design

- `extension/lib/markets.js`: per market: sources, symbol format, open hours, last complete day, minimum refresh, ready list.
- `extension/lib/edition.js`: enabled markets; the only file the public build rewrites besides the manifest.
- `extension/sources/tiingo.js`, `extension/sources/coinmetrics.js`: same `daily` / `intraday` / `info` shape as SSI.
- `background.js`: every handler works on instrument keys; refresh, staleness and backoff are per market.
- UI: segmented market tabs in popup and detail page, ready-list chips on an empty tab, key setup card for US, source attribution, prices below 1 shown with 4 significant digits.

## Security

API key: password field, stored only in `chrome.storage.local`, sent only to `api.tiingo.com` in a header, never exported, logged or shown back, removable, cleared by "Erase all". Host permissions and CSP list exactly the sources in use. No new browser permission.

## Structure

Files above plus `scripts/package.mjs` and `docs/privacy.md`.
