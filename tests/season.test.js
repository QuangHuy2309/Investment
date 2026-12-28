import { test } from 'node:test';
import assert from 'node:assert/strict';
import { monthlyReturns, phases, windows, suggest, rank } from '../extension/lib/season.js';

// One bar per month (the 28th). `step(month, year)` is that month's return.
function series(fromYear, months, step) {
  let close = 100;
  return Array.from({ length: months }, (_, i) => {
    const year = fromYear + Math.floor(i / 12), month = (i % 12) + 1;
    if (i) close *= 1 + step(month, year);
    return { date: `${year}-${String(month).padStart(2, '0')}-28`, close };
  });
}
// Rises March-May every year, falls otherwise.
const spring = (m) => (m >= 3 && m <= 5 ? 0.05 : -0.01);

test('monthly returns skip the unfinished month and gaps', () => {
  const rows = [
    { date: '2026-01-30', close: 10 }, { date: '2026-02-27', close: 11 },
    { date: '2026-04-30', close: 12 }, { date: '2026-05-29', close: 13 }, { date: '2026-06-02', close: 99 },
  ];
  assert.deepEqual(monthlyReturns(rows, '2026-06-15').map((r) => [r.month, +r.ret.toFixed(3)]), [[2, 0.1], [5, 0.083]]);
});

test('direction and confidence thresholds', () => {
  const p = phases(monthlyReturns(series(2018, 96, spring), '2026-06-01'));
  assert.equal(p[2].direction, 'up');
  assert.equal(p[2].confidence, 'high');
  assert.equal(p[0].direction, 'down');
  assert.equal(p[0].hitRate, 1);
  const short = phases(monthlyReturns(series(2024, 24, spring), '2026-06-01'));
  assert.equal(short[2].confidence, 'low');
});

test('one extreme year does not make a month rise or fall', () => {
  const step = (m, y) => (m === 8 ? (y === 2020 ? 0.8 : -0.02) : 0);
  const p = phases(monthlyReturns(series(2018, 96, step), '2026-06-01'));
  assert.equal(p[7].direction, 'down');
  assert.ok(Math.abs(p[7].typical + 0.02) < 1e-9);
});

test('back-test is compared with buying at any month', () => {
  const { backtest } = suggest(series(2018, 101, spring), '2026-06-15');
  assert.ok(backtest.baseline > 0 && backtest.baseline < backtest.hitRate);
});

test('buy before the longest up run, sell at its end, wrapping the year', () => {
  const make = (ups) => Array.from({ length: 12 }, (_, i) => ({ month: i + 1, direction: ups.includes(i + 1) ? 'up' : 'flat', typical: 0.01 }));
  assert.deepEqual(windows(make([3, 4, 5, 9])), { buy: 2, sell: 5, months: [3, 4, 5] });
  assert.deepEqual(windows(make([11, 12, 1])), { buy: 10, sell: 1, months: [11, 12, 1] });
  assert.equal(windows(make([])), null);
  assert.equal(windows(make([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12])), null);
});

test('rank puts the biggest edge over buying any month first, unscored last', () => {
  const item = (symbol, hitRate, baseline) => ({ symbol, window: { buy: 1, sell: 3 }, backtest: { hitRate, baseline, tests: 5 } });
  const ranked = rank([{ symbol: 'NEW', refusal: 'short-history' }, item('LOW', 0.6, 0.7), item('TOP', 0.8, 0.5)]);
  assert.deepEqual(ranked.map((r) => [r.symbol, r.edge === null ? null : Math.round(r.edge * 100)]), [['TOP', 30], ['LOW', -10], ['NEW', null]]);
});

test('price zones: buy low in the recent range, sell by how past windows moved', () => {
  const { zones } = suggest(series(2018, 101, spring), '2026-06-15');
  const gain = 1.05 ** 3 - 1; // every past window is the three rising months
  assert.ok(Math.abs(zones.move.low - gain) < 1e-9 && Math.abs(zones.move.high - gain) < 1e-9);
  assert.ok(zones.buy.low < zones.buy.high);
  const mid = (zones.buy.low + zones.buy.high) / 2;
  assert.ok(Math.abs(zones.sell.low - mid * (1 + gain)) < 1e-9);
  assert.equal(suggest(series(2025, 14, spring), '2026-03-15').zones, null); // under 3 past windows
});

test('refuses under 12 months, year view under 3 years', () => {
  assert.equal(suggest(series(2026, 8, spring), '2026-09-01').refusal, 'short-history');
  const year = suggest(series(2025, 18, spring), '2026-07-01');
  assert.equal(year.view, 'year');
  assert.equal(year.confidence, 'low');
  assert.equal(year.backtest, null);
});

test('multi-year suggestion with back-test', () => {
  const result = suggest(series(2018, 101, spring), '2026-06-15');
  assert.equal(result.view, 'multi-year');
  assert.deepEqual([result.window.buy, result.window.sell], [2, 5]);
  assert.equal(result.backtest.hitRate, 1);
  assert.ok(result.backtest.tests >= 3);
});

test('back-test uses earlier years only', () => {
  // The pattern reverses from 2024: windows learned earlier must lose there.
  const flip = (m, y) => (y < 2024 ? spring(m) : -spring(m));
  assert.ok(suggest(series(2018, 101, flip), '2026-06-15').backtest.hitRate < 1);
});

test('no rising month gives a reason instead of windows', () => {
  const result = suggest(series(2020, 60, () => -0.02), '2026-01-01');
  assert.equal(result.window, null);
});

test('every month rising is told apart from no rising month', () => {
  const rows = Array.from({ length: 60 }, (_, i) =>
    ({ date: new Date(Date.UTC(2021, i, 28)).toISOString().slice(0, 10), close: 100 * 1.02 ** i }));
  const all = suggest(rows, '2026-12-28');
  assert.deepEqual([all.window, all.allUp], [null, true]);
  assert.equal(suggest(rows.map((r, i) => ({ ...r, close: 100 * 0.98 ** i })), '2026-12-28').allUp, false);
});
