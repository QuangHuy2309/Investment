import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseTrade, position, tradesOf, gain } from '../extension/lib/holdings.js';

const buy = (date, qty, price) => ({ type: 'buy', date, qty, price });
const sell = (date, qty, price) => ({ type: 'sell', date, qty, price });

test('average cost over several buys and sells, taken in date order', () => {
  const trades = [sell('2026-03-01', 50, 30), buy('2026-01-01', 100, 10), buy('2026-02-01', 100, 20)];
  assert.deepEqual(position(trades), { qty: 150, cost: 15, realized: 750, dividends: 0 });
});

test('dividends: cash is income, bonus shares lower the average', () => {
  const trades = [buy('2026-01-01', 100, 22), { type: 'bonus', date: '2026-02-01', qty: 10 }, { type: 'dividend', date: '2026-03-01', price: 150 }];
  assert.deepEqual(position(trades), { qty: 110, cost: 20, realized: 0, dividends: 150 });
});

test('selling everything resets the average; selling more than held is impossible', () => {
  assert.deepEqual(position([buy('2026-01-01', 0.1, 10), buy('2026-01-02', 0.2, 10), sell('2026-01-03', 0.3, 12)]).qty, 0);
  assert.equal(position([buy('2026-01-01', 1, 10), sell('2026-01-02', 2, 10)]), null);
  assert.equal(position([sell('2026-01-01', 1, 10), buy('2026-01-02', 1, 10)]), null);
});

test('a trade is checked before it is kept', () => {
  const today = '2026-12-28';
  assert.deepEqual(parseTrade({ type: 'buy', date: '2026-12-01', qty: '2', price: '5', extra: 1 }, today), buy('2026-12-01', 2, 5));
  assert.deepEqual(parseTrade({ type: 'dividend', date: today, qty: 9, price: 5 }, today), { type: 'dividend', date: today, price: 5 });
  assert.deepEqual(parseTrade({ type: 'bonus', date: today, qty: 3, price: 5 }, today), { type: 'bonus', date: today, qty: 3 });
  for (const bad of [{ type: 'gift' }, { type: 'constructor' }, { date: '2026-02-30' }, { date: '2027-01-01' }, { date: 'x' }, { qty: 0 }, { qty: '1e999' }, { price: -1 }]) {
    assert.equal(parseTrade({ type: 'buy', date: today, qty: 1, price: 1, ...bad }, today), undefined, JSON.stringify(bad));
  }
  assert.equal(parseTrade(null, today), undefined);
});

test('a holding saved by an earlier version becomes the opening buy', () => {
  assert.deepEqual(tradesOf(undefined, { qty: 2, cost: 5 }), [{ id: 'opening', type: 'buy', date: null, qty: 2, price: 5 }]);
  assert.deepEqual(tradesOf(undefined, undefined), []);
  assert.equal(gain({ qty: 1, cost: 0 }, 5).ratio, null);
});
