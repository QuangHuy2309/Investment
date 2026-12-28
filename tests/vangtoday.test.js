// Its own file: the source caches one download for five minutes.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as gold from '../extension/sources/vangtoday.js';

test('SJC gold: an infinite price or a malformed date is a bad payload', async () => {
  for (const [date, sell] of [['2026-12-24', '1e999'], ['24/12/2026', 134], ['12/24/2026', 134]]) {
    globalThis.fetch = async () => ({ ok: true, json: async () => ({ history: [{ date, prices: { SJL1L10: { buy: 130, sell } } }] }) });
    // Each round needs a fresh cache.
    const fresh = await import(`../extension/sources/vangtoday.js?${date}${sell}`);
    await assert.rejects(fresh.intraday('SJC'), { kind: 'bad-payload' }, `${date} ${sell}`);
  }
  assert.ok(gold.CODES.includes('SJC'));
});
