import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMarketOpen, lastCompleteDate, noRecentTrade } from '../extension/lib/market-hours.js';

const at = (iso) => isMarketOpen(new Date(`${iso}+07:00`));

test('trading sessions on a weekday (2026-12-25, Friday)', () => {
  for (const t of ['09:00', '11:30', '13:00', '15:00']) assert.equal(at(`2026-12-25T${t}:00`), true, t);
  for (const t of ['08:59', '11:31', '12:59', '15:01']) assert.equal(at(`2026-12-25T${t}:00`), false, t);
});

test('weekend is closed', () => {
  assert.equal(at('2026-12-26T10:00:00'), false);
  assert.equal(at('2026-12-27T10:00:00'), false);
});

test('a daily bar is final only after the close', () => {
  assert.equal(lastCompleteDate(new Date('2026-12-25T14:00:00+07:00')), '2026-12-24');
  assert.equal(lastCompleteDate(new Date('2026-12-25T15:15:00+07:00')), '2026-12-25');
});

test('no recent trade ignores weekends', () => {
  const monday = new Date('2026-12-28T10:00:00+07:00');
  assert.equal(noRecentTrade('2026-12-25', monday), false);
  assert.equal(noRecentTrade('2026-12-23', monday), true);
  assert.equal(noRecentTrade('2026-12-23', new Date('2026-12-25T10:00:00+07:00')), true);
});

test('holidays: closed, not counted as missed days; projected ones never stop a download', () => {
  assert.equal(isMarketOpen(new Date('2026-02-17T10:00:00+07:00')), false);
  assert.equal(isMarketOpen(new Date('2026-11-24T10:00:00+07:00')), false);
  assert.equal(isMarketOpen(new Date('2027-01-01T10:00:00+07:00')), false);
  // Tet 2027 is not announced by the exchange yet.
  assert.equal(isMarketOpen(new Date('2027-02-08T10:00:00+07:00')), true);
  assert.equal(noRecentTrade('2026-02-13', new Date('2026-02-23T08:00:00+07:00')), false);
  assert.equal(noRecentTrade('2027-02-03', new Date('2027-02-11T08:00:00+07:00')), false);
  assert.equal(noRecentTrade('2026-02-12', new Date('2026-02-23T08:00:00+07:00')), true);
});
