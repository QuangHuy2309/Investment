import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sameClose, findAdjustment, mergeBars } from '../extension/lib/merge.js';

const bar = (date, close) => ({ date, open: close, high: close, low: close, close, volume: 1 });
const meta = { symbol: 'FPT', source: 'ssi', fetchedAt: 1 };

test('tolerance is 0.1% or 0.011', () => {
  assert.equal(sameClose(100, 100.1), true);
  assert.equal(sameClose(100, 100.2), false);
  assert.equal(sameClose(5, 5.01), true);
  assert.equal(sameClose(5, 5.02), false);
});

test('only new days are written, with cross-check result', () => {
  const existing = [{ ...bar('2026-01-02', 10), symbol: 'FPT', check: 'matched' }];
  const rows = mergeBars(existing, [bar('2026-01-02', 10), bar('2026-01-05', 11), bar('2026-01-06', 12), bar('2026-01-07', 13)],
    [bar('2026-01-05', 11), bar('2026-01-06', 20)], meta);
  assert.deepEqual(rows.map((r) => [r.date, r.check]),
    [['2026-01-05', 'matched'], ['2026-01-06', 'mismatch'], ['2026-01-07', 'unchecked']]);
  assert.equal(rows[0].symbol, 'FPT');
  assert.equal(rows[0].source, 'ssi');
});

test('an unchecked row is upgraded without touching its prices', () => {
  const existing = [{ ...bar('2026-01-02', 10), symbol: 'FPT', source: 'ssi', check: 'unchecked' }];
  const [row] = mergeBars(existing, [bar('2026-01-02', 10)], [bar('2026-01-02', 10)], meta);
  assert.equal(row.check, 'matched');
  assert.equal(row.close, 10);
});

test('a failed cross-check is repaired for rows outside the newly fetched range', () => {
  const existing = [{ ...bar('2020-01-02', 10), symbol: 'FPT', check: 'unchecked' }];
  const rows = mergeBars(existing, [bar('2026-01-02', 12)], [bar('2020-01-02', 10)], meta);
  assert.deepEqual(rows.map((r) => [r.date, r.check]), [['2020-01-02', 'matched'], ['2026-01-02', 'unchecked']]);
});

test('a changed stored close is reported as an adjustment', () => {
  const existing = [bar('2026-01-02', 10), bar('2026-01-05', 11)];
  assert.equal(findAdjustment(existing, [bar('2026-01-02', 10), bar('2026-01-05', 11)]), null);
  assert.deepEqual(findAdjustment(existing, [bar('2026-01-02', 8), bar('2026-01-05', 9)]),
    { firstChangedDate: '2026-01-02', oldClose: 10, newClose: 8 });
});
