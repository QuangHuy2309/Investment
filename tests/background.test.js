import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

// Wednesday 10:00 in Vietnam, so that market is open.
const NOW = Date.parse('2026-12-23T10:00:00+07:00');
mock.timers.enable({ apis: ['Date'], now: NOW });

const data = {};
const listeners = {};
const notes = [];
const urls = [];
const event = (name) => ({ addListener: (f) => { listeners[name] = f; } });
globalThis.chrome = {
  storage: { local: {
    get: async (keys) => structuredClone(Object.fromEntries([keys].flat().map((key) => [key, data[key]]))),
    set: async (values) => Object.assign(data, structuredClone(values)),
    remove: async (key) => { delete data[key]; },
  } },
  runtime: { id: 'x', onMessage: event('message'), onInstalled: event('installed'), onStartup: event('startup') },
  alarms: { get: async () => undefined, create: async () => {}, clear: async () => {}, onAlarm: event('alarm') },
  action: { setBadgeText: async () => {} },
  notifications: { clear: async () => {}, create: async (id, note) => notes.push(note), onClicked: event('click') },
  i18n: { getUILanguage: () => 'en' },
};
// SSI is down; DNSE answers with one fresh minute bar.
globalThis.fetch = async (url) => {
  urls.push(url);
  if (!url.includes('entrade')) throw new Error('down');
  const t = NOW / 1000 - 60;
  return { ok: true, json: async () => ({ t: [t], o: [20], h: [21], l: [19], c: [20], v: [1] }) };
};
await import('../extension/background.js');

const send = (message) => new Promise((resolve) => listeners.message(message, { id: 'x' }, resolve));
const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

test('import adds only valid symbols and keeps what is already there', async () => {
  const backup = {
    watchlist: [{ symbol: 'FPT', exchange: 'HOSE' }, { symbol: 'US:AAPL', exchange: '<b>' }, { symbol: 'bad' }, { symbol: 'XX:ABC' }, null],
    alerts: { FPT: { low: 10, high: null }, 'US:AAPL': { low: -1, high: null } },
    holdings: { FPT: { qty: 10, cost: 15 }, 'US:AAPL': { qty: 'x', cost: 1 } },
  };
  assert.deepEqual((await send({ type: 'import', backup })).data, { added: 2, skipped: 3 });
  assert.deepEqual(data.watchlist.map((w) => [w.symbol, w.exchange]), [['FPT', 'HOSE'], ['US:AAPL', 'unknown']]);
  assert.deepEqual(Object.keys(data.alerts), ['FPT']);
  assert.deepEqual(Object.keys(data.trades), ['FPT']);
  assert.deepEqual([data.trades.FPT[0].qty, data.trades.FPT[0].price], [10, 15]);
  assert.equal((await send({ type: 'import', backup })).data.added, 0);
  assert.equal((await send({ type: 'import', backup: {} })).error, 'invalid-backup');
});

test('a Vietnam alert falls back to the second source', async () => {
  listeners.alarm({ name: 'alerts' });
  await settle();
  assert.equal(data.alerts.FPT.inside, true);
  assert.equal(notes.length, 1);
});

test('a US alert waits 3 minutes per US alert', async () => {
  // 22:00 in Vietnam is 10:00 in New York.
  mock.timers.setTime(Date.parse('2026-12-23T10:00:00-05:00'));
  data.tiingoKey = 'k'.repeat(40);
  data.hiddenSections = []; // US stocks were turned on
  data.alerts = { 'US:AAPL': { low: 1, high: null, checkedAt: Date.now() - 100_000 } };
  urls.length = 0;
  listeners.alarm({ name: 'alerts' });
  await settle();
  assert.deepEqual(urls, []);
  data.alerts['US:AAPL'].checkedAt -= 100_000;
  listeners.alarm({ name: 'alerts' });
  await settle();
  assert.equal(urls.length, 1);
});

test('US starts hidden, but stays shown for someone who already saved a key', async () => {
  delete data.hiddenSections;
  data.tiingoKey = 'k'.repeat(40);
  await listeners.installed(); // the migration is the last listener registered
  assert.deepEqual(data.hiddenSections, []);
  delete data.hiddenSections;
  delete data.tiingoKey;
  await listeners.installed();
  assert.equal(data.hiddenSections, undefined);
});

test('a hidden section is not contacted and raises no badge; at least one stays', async () => {
  data.watchlist = [{ symbol: 'FPT', status: 'active' }];
  data.alerts = { FPT: { low: 10, high: null, inside: true } };
  const all = ['vn', 'us', 'crypto', 'fx', 'commodity'];
  assert.equal((await send({ type: 'setSections', hidden: all })).ok, false);
  assert.equal((await send({ type: 'setSections', hidden: ['vn', 'nope'] })).ok, true);
  assert.deepEqual(data.hiddenSections, ['vn']);
  urls.length = 0;
  listeners.alarm({ name: 'alerts' });
  listeners.alarm({ name: 'refresh' });
  await settle();
  assert.deepEqual((await send({ type: 'list', market: 'vn' })).data, []);
  assert.deepEqual(urls, []);
  assert.equal(data.watchlist.length, 1);
  assert.equal((await send({ type: 'setSections', hidden: [] })).ok, true);
});
