import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ssi from '../extension/sources/ssi.js';
import * as dnse from '../extension/sources/dnse.js';
import * as coinmetrics from '../extension/sources/coinmetrics.js';
import * as tiingo from '../extension/sources/tiingo.js';
import { toBars } from '../extension/sources/common.js';

const fixture = (name) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url)));
const reply = (body, status = 200) => {
  globalThis.fetch = async () => ({ ok: status < 400, status, json: async () => body });
};
const kind = (k) => (e) => e.kind === k;

test('ssi and dnse daily agree on the captured days', async () => {
  reply(fixture('ssi-daily'));
  const a = await ssi.daily('FPT', 0, 1);
  reply(fixture('dnse-daily'));
  const b = await dnse.daily('FPT', 0, 1);
  assert.ok(a.length > 5 && b.length > 5);
  assert.match(a[0].date, /^\d{4}-\d{2}-\d{2}$/);
  const byDate = new Map(b.map((x) => [x.date, x.close]));
  for (const bar of a) if (byDate.has(bar.date)) assert.equal(bar.close, byDate.get(bar.date));
});

test('unknown symbol, malformed payload, network failure', async () => {
  reply(fixture('ssi-unknown'));
  await assert.rejects(ssi.daily('ZZZ', 0, 1), kind('unknown-symbol'));
  reply({}, 400);
  await assert.rejects(dnse.daily('ZZZ', 0, 1), kind('unknown-symbol'));
  reply(fixture('malformed'));
  await assert.rejects(dnse.daily('FPT', 0, 1), kind('bad-payload'));
  reply({}, 500);
  await assert.rejects(ssi.daily('FPT', 0, 1), kind('network'));
});

test('symbol is validated before any request', async () => {
  globalThis.fetch = async () => assert.fail('must not fetch');
  await assert.rejects(ssi.daily('F&x=1', 0, 1), kind('unknown-symbol'));
});

test('info returns the exchange, null data is unknown', async () => {
  reply(fixture('ssi-stock'));
  assert.equal((await ssi.info('FPT')).exchange, 'HOSE');
  reply({ code: 'SUCCESS', data: null });
  await assert.rejects(ssi.info('ZZZ'), kind('unknown-symbol'));
});

test('invalid bars are dropped, numeric strings accepted', () => {
  const day = 86400;
  const bars = toBars({
    t: [day, 2 * day, 3 * day, 4 * day, 4e9],
    o: ['10', 10, 10, 10, 10],
    h: ['11', 9, 11, 11, 11],
    l: ['9', 8, 9, 9, 9],
    c: ['10', 10, 0, 10, 10],
    v: ['5', 5, 5, -1, 5],
  });
  assert.equal(bars.length, 1);
  assert.equal(bars.dropped, 4);
});

test('non-numeric value is a bad payload', () => {
  assert.throws(() => toBars({ t: [1], o: ['x'], h: [1], l: [1], c: [1], v: [1] }), kind('bad-payload'));
});

test('coin metrics: daily closes, live price, unknown coin', async () => {
  reply({ data: [{ asset: 'doge', time: '2026-12-23T00:00:00.000000000Z', PriceUSD: '0.0496897821967107' }] });
  const [bar] = await coinmetrics.daily('DOGE', 0, 86400);
  assert.equal(bar.date, '2026-12-23');
  assert.equal(bar.close, 0.0496897821967107);
  assert.equal(bar.high, bar.low);
  reply({ data: [{ asset: 'btc', time: '2026-12-25T06:52:00.000000000Z', ReferenceRateUSD: '49650.51' }] });
  assert.equal((await coinmetrics.intraday('BTC'))[0].close, 49650.51);
  reply({ error: {} }, 400);
  await assert.rejects(coinmetrics.daily('TON', 0, 1), kind('unknown-symbol'));
  reply({ data: [{ time: '2026-12-23T00:00:00Z', PriceUSD: 'x' }] });
  await assert.rejects(coinmetrics.daily('BTC', 0, 1), kind('bad-payload'));
  globalThis.fetch = async () => assert.fail('must not fetch');
  await assert.rejects(coinmetrics.daily('BTC&x', 0, 1), kind('unknown-symbol'));
});

const stored = (value) => { globalThis.chrome = { storage: { local: { get: async () => value } } }; };

test('tiingo: key in the header only, adjusted prices, errors by status', async () => {
  stored({});
  globalThis.fetch = async () => assert.fail('must not fetch without a key');
  await assert.rejects(tiingo.daily('AAPL', 0, 1), kind('no-key'));

  stored({ tiingoKey: 'k'.repeat(40) });
  let seen;
  const answer = (body, status = 200) => {
    globalThis.fetch = async (url, options) => { seen = { url, options }; return { ok: status < 400, status, json: async () => body }; };
  };
  answer([{ date: '2026-12-23T00:00:00.000Z', close: 500, adjOpen: 10, adjHigh: 11, adjLow: 9, adjClose: 10.5, adjVolume: 100 }]);
  const [bar] = await tiingo.daily('AAPL', 0, 86400);
  assert.deepEqual([bar.date, bar.close], ['2026-12-23', 10.5]);
  assert.equal(seen.options.headers.Authorization, `Token ${'k'.repeat(40)}`);
  assert.doesNotMatch(seen.url, /kkk|token/);
  assert.equal(seen.options.credentials, 'omit');

  answer([{ tngoLast: 271.5, timestamp: '2026-12-24T16:00:00-05:00' }]);
  assert.deepEqual((await tiingo.intraday('AAPL'))[0].date, '2026-12-24');
  answer({ exchangeCode: 'SHE' });
  await assert.rejects(tiingo.info('AAPL'), kind('unknown-symbol'));
  answer({ exchangeCode: 'NASDAQ' });
  assert.equal((await tiingo.info('AAPL')).exchange, 'NASDAQ');
  answer({}, 401);
  await assert.rejects(tiingo.daily('AAPL', 0, 1), kind('bad-key'));
  answer({}, 429);
  await assert.rejects(tiingo.daily('AAPL', 0, 1), kind('rate-limit'));
});

test('fx rates: price in VND, gold per luong, missing days skipped', async () => {
  const fx = await import('../extension/sources/fxrates.js');
  const original = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const day = url.match(/api@([^/]+)/)[1];
    if (day === '2026-12-23') return { ok: false, status: 404 };
    const date = day === 'latest' ? '2026-12-24' : day;
    return { ok: true, json: async () => ({ date, vnd: { usd: 1 / 26000, xau: 1 / 100_000_000 } }) };
  };
  try {
    const at = (date) => Date.parse(date) / 1000;
    const usd = await fx.daily('USD', at('2026-12-22'), at('2026-12-24'));
    assert.deepEqual(usd.map((b) => [b.date, Math.round(b.close)]), [['2026-12-22', 26000], ['2026-12-24', 26000]]);
    const [gold] = await fx.intraday('XAU');
    assert.ok(Math.abs(gold.close - 120_565_300) < 100, String(gold.close));
    await assert.rejects(fx.intraday('ABC'), { kind: 'unknown-symbol' });
    await assert.rejects(fx.intraday('VND'), { kind: 'unknown-symbol' });
  } finally {
    globalThis.fetch = original;
  }
});

test('SJC gold: sell is the price, buy is the bid, other codes are not its own', async () => {
  const gold = await import('../extension/sources/vangtoday.js');
  const original = globalThis.fetch;
  const day = (date, buy, sell) => ({ date, prices: { SJL1L10: { buy, sell } } });
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ history: [day('2026-12-24', 130, 134), day('2026-12-23', 129, 133)] }) });
  try {
    await assert.rejects(gold.intraday('USD'), { kind: 'unknown-symbol' });
    const bars = await gold.daily('SJC', Date.parse('2026-12-23') / 1000, Date.parse('2026-12-24') / 1000);
    assert.deepEqual(bars.map((b) => [b.date, b.close, b.bid]), [['2026-12-23', 133, 129], ['2026-12-24', 134, 130]]);
  } finally {
    globalThis.fetch = original;
  }
});

test('a price that is infinite, zero or negative is never accepted', async () => {
  stored({ tiingoKey: 'k'.repeat(40) });
  const row = { date: '2026-12-23', adjOpen: 10, adjHigh: 11, adjLow: 9, adjClose: 10, adjVolume: 1 };
  for (const bad of [{ adjLow: -1 }, { adjOpen: 0 }, { adjHigh: '1e999' }, { adjVolume: -1 }]) {
    reply([{ ...row, ...bad }]);
    await assert.rejects(tiingo.daily('AAPL', 0, 1), kind('bad-payload'), JSON.stringify(bad));
  }
  reply([{ tngoLast: '1e999', timestamp: '2026-12-24T16:00:00-05:00' }]);
  assert.deepEqual(await tiingo.intraday('AAPL'), []);
});
