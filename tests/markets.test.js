import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MARKETS, marketOf, tickerOf, keyOf } from '../extension/lib/markets.js';
import { sameClose } from '../extension/lib/merge.js';

test('keys: Vietnam stays bare, others are prefixed and cannot collide', () => {
  assert.equal(keyOf('vn', 'FPT'), 'FPT');
  assert.equal(keyOf('crypto', 'BCH'), 'CRYPTO:BCH');
  assert.equal(marketOf('BCH').id, 'vn');
  assert.equal(marketOf('CRYPTO:BCH').id, 'crypto');
  assert.equal(marketOf('US:BRK-B').id, 'us');
  assert.equal(tickerOf('US:BRK-B'), 'BRK-B');
});

test('symbol formats and ready lists', () => {
  assert.ok(MARKETS.us.symbol.test('BRK-B'));
  assert.ok(!MARKETS.us.symbol.test('A/../B'));
  assert.ok(!MARKETS.crypto.symbol.test('BTC&x=1'));
  for (const market of Object.values(MARKETS)) {
    assert.ok(market.popular.every((s) => market.symbol.test(s)), market.id);
    assert.ok(market.largest.length >= 10, market.id);
  }
});

test('US hours follow New York, including daylight saving', () => {
  const us = MARKETS.us;
  assert.equal(us.isOpen(new Date('2026-07-06T13:31:00Z')), true); // 09:31 EDT
  assert.equal(us.isOpen(new Date('2026-12-21T14:00:00Z')), false); // 09:00 EST
  assert.equal(us.isOpen(new Date('2026-12-21T14:31:00Z')), true);
  assert.equal(us.isOpen(new Date('2026-12-26T15:00:00Z')), false); // Saturday
  assert.equal(us.lastComplete(new Date('2026-12-22T23:30:00Z')), '2026-12-22'); // 18:30 in New York
  assert.equal(us.lastComplete(new Date('2026-12-22T20:00:00Z')), '2026-12-21');
  assert.equal(us.noRecentTrade('2026-12-24', new Date('2026-12-28T15:00:00Z')), false); // one holiday
  assert.equal(us.noRecentTrade('2026-12-21', new Date('2026-12-28T15:00:00Z')), true);
});

test('crypto never closes; yesterday is the last complete day', () => {
  const coin = MARKETS.crypto;
  const sunday = new Date('2026-12-27T03:00:00Z');
  assert.equal(coin.isOpen(sunday), true);
  assert.equal(coin.lastComplete(sunday), '2026-12-26');
  assert.equal(coin.noRecentTrade('2026-12-27', sunday), false);
  assert.equal(coin.noRecentTrade('2026-12-20', sunday), true);
});

test('price comparison is relative below 1 unit', () => {
  assert.equal(sameClose(0.05, 0.055), false);
  assert.equal(sameClose(0.05, 0.05001), true);
  assert.equal(sameClose(10, 10.01), true);
});
