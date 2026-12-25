import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as ssi from '../extension/sources/ssi.js';
import * as dnse from '../extension/sources/dnse.js';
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
