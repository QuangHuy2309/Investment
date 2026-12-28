// Message handlers end to end: real background.js and store.js, fake browser storage and network.
import { test, mock } from 'node:test';
import assert from 'node:assert/strict';

const DAY = 86_400_000;
// Wednesday 10:00 in Vietnam.
let now = Date.parse('2026-12-23T10:00:00+07:00');
mock.timers.enable({ apis: ['Date'], now });
const nextDay = () => mock.timers.setTime((now += DAY));

// Just enough IndexedDB for lib/store.js. A key range matches on the symbol.
const db = { prices: new Map(), events: new Map(), keys: new Map() };
let eventKey = 0;
const later = (request) => { setTimeout(() => request.onsuccess?.()); return request; };
const keys = (name, range) => [...db[name].keys()].filter((k) => !range || db[name].get(k).symbol === range.symbol);
const objectStore = (name) => ({
  getAll: (range) => ({ result: structuredClone(keys(name, range).map((k) => db[name].get(k)).sort((a, b) => String(a.date).localeCompare(String(b.date)))) }),
  get: (key) => ({ result: db[name].get(key) }),
  put: (row, key) => db[name].set(key ?? `${row.symbol}|${row.date}`, structuredClone(row)),
  add: (value) => db[name].set(++eventKey, structuredClone(value)),
  delete: (range) => keys(name, range).forEach((k) => db[name].delete(k)),
  clear: () => db[name].clear(),
  openCursor: () => {
    const rest = keys(name);
    const request = {};
    const step = () => setTimeout(() => {
      const key = rest.shift();
      request.result = key === undefined ? null
        : { value: db[name].get(key), delete: () => db[name].delete(key), continue: step };
      request.onsuccess?.();
    });
    step();
    return request;
  },
});
globalThis.IDBKeyRange = { bound: ([symbol]) => ({ symbol }) };
globalThis.indexedDB = {
  open: () => later({ result: {
    close: () => {},
    transaction: () => {
      const tx = { objectStore };
      setTimeout(() => setTimeout(() => tx.oncomplete()), 1);
      return tx;
    },
  } }),
};

const data = {};
const listeners = {};
const notes = [];
const tabs = [];
const event = (name) => ({ addListener: (f) => { listeners[name] = f; } });
globalThis.chrome = {
  storage: { local: {
    get: async (key) => structuredClone({ [key]: data[key] }),
    set: async (values) => Object.assign(data, structuredClone(values)),
    remove: async (key) => { delete data[key]; },
    clear: async () => { for (const key of Object.keys(data)) delete data[key]; },
  } },
  runtime: { id: 'x', getURL: (p) => `chrome-extension://x/${p}`, onMessage: event('message'), onInstalled: event('installed'), onStartup: event('startup') },
  alarms: { get: async () => undefined, create: async () => {}, clear: async () => {}, onAlarm: event('alarm') },
  action: { setBadgeText: async () => {} },
  notifications: { clear: async () => {}, create: async (id, note) => notes.push(note), onClicked: event('click') },
  tabs: { create: async (tab) => tabs.push(tab) },
  i18n: { getUILanguage: () => 'en' },
};

// Vietnam: what each source answers, as [date, close] pairs or a function of `from`. null: the source is down.
const vn = { ssi: null, dnse: null };
const bars = (list) => {
  const column = (f) => list.map(f);
  const close = column(([, c]) => c);
  return { t: column(([d]) => Date.parse(d) / 1000), o: close, h: close, l: close, c: close, v: column(() => 1) };
};
const json = (body) => ({ ok: true, status: 200, json: async () => body });
globalThis.fetch = async (url) => {
  const { hostname, searchParams } = new URL(url);
  if (hostname === 'community-api.coinmetrics.io') {
    const metric = searchParams.get('metrics');
    if (searchParams.get('assets') === 'nope') return { ok: false, status: 400 };
    const day = (back) => new Date(now - back * DAY).toISOString();
    return json({ data: metric === 'PriceUSD'
      ? [3, 2, 1].map((back) => ({ time: day(back), PriceUSD: String(100 - back) }))
      : [{ time: day(0), ReferenceRateUSD: '101' }] });
  }
  if (hostname === 'iboard-api.ssi.com.vn' && vn.ssi) {
    const from = Number(searchParams.get('from'));
    return json({ code: 'SUCCESS', data: bars(typeof vn.ssi === 'function' ? vn.ssi(from) : vn.ssi) });
  }
  if (hostname === 'services.entrade.com.vn' && vn.dnse) {
    return json(bars(typeof vn.dnse === 'function' ? vn.dnse(Number(searchParams.get('from'))) : vn.dnse));
  }
  throw new Error('down');
};
await import('../extension/background.js');
const { open: openSecret } = await import('../extension/lib/secret.js');

const send = (message, sender = { id: 'x' }) => new Promise((resolve) => listeners.message(message, sender, resolve));
const settle = () => new Promise((resolve) => setTimeout(resolve, 100));
const closes = (rows) => rows.map((r) => r.close);

test('messages from another sender or of an unknown type are ignored', () => {
  assert.equal(listeners.message({ type: 'export' }, { id: 'other' }, assert.fail), false);
  assert.equal(listeners.message({ type: 'constructor' }, { id: 'x' }, assert.fail), false);
  assert.equal(listeners.message(null, { id: 'x' }, assert.fail), false);
});

test('add: stores the quote and backfills history; bad input stores nothing', async () => {
  assert.equal((await send({ type: 'add', market: 'crypto', symbol: ' btc ' })).data.symbol, 'CRYPTO:BTC');
  await settle();
  assert.equal(data.quotes['CRYPTO:BTC'].price, 101);
  const { rows, error } = (await send({ type: 'history', symbol: 'CRYPTO:BTC' })).data;
  assert.equal(error, null);
  assert.deepEqual(closes(rows), [97, 98, 99]);
  assert.equal((await send({ type: 'add', market: 'crypto', symbol: 'BTC' })).error, 'duplicate');
  assert.equal((await send({ type: 'add', market: 'crypto', symbol: 'A&B' })).error, 'invalid-symbol');
  assert.equal((await send({ type: 'add', market: 'nope', symbol: 'BTC' })).error, 'invalid-symbol');
  assert.equal((await send({ type: 'add', market: 'crypto', symbol: 'NOPE' })).error, 'unknown-symbol');
  assert.equal(data.watchlist.length, 1);
});

test('list, suggest and overview answer from stored data', async () => {
  const [item] = (await send({ type: 'list', market: 'crypto', cached: true })).data;
  assert.deepEqual([item.symbol, item.stale, item.alert, item.trades], ['CRYPTO:BTC', false, null, []]);
  assert.equal((await send({ type: 'suggest', symbol: 'CRYPTO:BTC' })).data.refusal, 'short-history');
  assert.equal((await send({ type: 'suggest', symbol: 'CRYPTO:ETH' })).data.months, 0);
  assert.deepEqual((await send({ type: 'overview', market: 'crypto' })).data.map((s) => s.symbol), ['CRYPTO:BTC']);
});

test('alerts and trades: validated, only for followed symbols', async () => {
  const symbol = 'CRYPTO:BTC';
  assert.equal((await send({ type: 'setAlert', symbol, low: 5, high: 1 })).error, 'invalid-range');
  assert.equal((await send({ type: 'setAlert', symbol: 'CRYPTO:ETH', low: 1 })).error, 'unknown-symbol');
  const trade = (values, key = symbol) => send({ type: 'addTrade', symbol: key, trade: { type: 'buy', date: '2026-12-01', ...values } });
  assert.equal((await trade({ qty: -1, price: 5 })).error, 'invalid-trade');
  assert.equal((await trade({ qty: 1, price: 5 }, 'CRYPTO:ETH')).error, 'unknown-symbol');
  assert.equal((await trade({ type: 'sell', qty: 1, price: 5 })).error, 'oversell');
  assert.equal((await trade({ qty: 2, price: 50 })).ok, true);
  assert.equal((await trade({ type: 'sell', date: '2026-12-02', qty: 1, price: 70 })).ok, true);
  const [bought, sold] = data.trades[symbol];
  // The buy cannot go while the sale depends on it.
  assert.equal((await send({ type: 'removeTrade', symbol, id: bought.id })).error, 'oversell');
  assert.equal((await send({ type: 'removeTrade', symbol, id: sold.id })).ok, true);
  assert.equal(data.trades[symbol].length, 1);
  assert.equal((await send({ type: 'list', market: 'crypto', cached: true })).data[0].trades[0].qty, 2);
  assert.equal((await send({ type: 'setAlert', symbol, low: 90 })).ok, true);
  await settle();
  assert.equal(data.alerts[symbol].inside, true);
  assert.equal(notes.at(-1).title.startsWith('BTC:'), true);
  listeners.click(`alert:${symbol}`);
  assert.equal(tabs.at(-1).url, 'chrome-extension://x/ui/detail.html?s=CRYPTO%3ABTC');
});

test('the key is encrypted at rest and never returned or exported', async () => {
  assert.equal((await send({ type: 'setKey', key: 'short' })).error, 'invalid-key');
  const key = 'a1'.repeat(20);
  assert.deepEqual((await send({ type: 'setKey', key })).data, { saved: true });
  assert.deepEqual((await send({ type: 'keyStatus' })).data, { saved: true });
  assert.equal(JSON.stringify(data).includes(key), false);
  assert.equal(await openSecret(data.tiingoKey), key);
  assert.equal(db.keys.get('main').extractable, false);
  const exported = (await send({ type: 'export' })).data;
  assert.equal(JSON.stringify(exported).includes(key), false);
  assert.equal(exported.prices.length, 3);
  assert.equal(exported.trades['CRYPTO:BTC'][0].price, 50);
  assert.deepEqual((await send({ type: 'setKey', key: '' })).data, { saved: false });
});

test('remove deletes history and alert but keeps what the user recorded', async () => {
  await send({ type: 'remove', symbol: 'CRYPTO:BTC' });
  await settle();
  assert.deepEqual([data.watchlist, data.quotes, data.alerts, data.history], [[], {}, {}, {}]);
  assert.equal(data.trades['CRYPTO:BTC'].length, 1);
  assert.equal(db.prices.size, 0);
});

test('history: second source when the first is down; a rewritten series is replaced and recorded', async () => {
  data.watchlist = [{ symbol: 'FPT', status: 'active' }];
  vn.dnse = [['2026-12-18', 20], ['2026-12-21', 20], ['2026-12-22', 20]];
  let reply = (await send({ type: 'history', symbol: 'FPT' })).data;
  assert.deepEqual(closes(reply.rows), [20, 20, 20]);
  assert.equal(reply.rows[0].source, 'dnse');

  nextDay();
  vn.dnse = [['2026-12-18', 10], ['2026-12-21', 10], ['2026-12-22', 10], ['2026-12-23', 10]];
  reply = (await send({ type: 'history', symbol: 'FPT' })).data;
  assert.deepEqual(closes(reply.rows), [10, 10, 10, 10]);
  assert.deepEqual(reply.events.map((e) => [e.firstChangedDate, e.oldClose, e.newClose]), [['2026-12-18', 20, 10]]);
});

test('history: an incomplete re-download never wipes the stored series', async () => {
  nextDay();
  const changed = [['2026-12-18', 5], ['2026-12-21', 5]];
  // The recent window shows an adjustment, then the full download comes back empty.
  vn.dnse = (from) => (from > Date.UTC(2001, 0, 1) / 1000 ? changed : []);
  const reply = (await send({ type: 'history', symbol: 'FPT' })).data;
  assert.equal(reply.error, 'bad-payload');
  assert.deepEqual(closes(reply.rows), [10, 10, 10, 10]);
});

test('history: a source that dropped its oldest days keeps them, rescaled to the new series', async () => {
  nextDay();
  // The full download now starts on the 21st, and every price is halved.
  vn.dnse = [['2026-12-21', 5], ['2026-12-22', 5], ['2026-12-23', 5]];
  data.history = {};
  const reply = (await send({ type: 'history', symbol: 'FPT' })).data;
  assert.equal(reply.error, null);
  assert.deepEqual(reply.rows.map((r) => [r.date, r.close]).slice(0, 4),
    [['2026-12-18', 5], ['2026-12-21', 5], ['2026-12-22', 5], ['2026-12-23', 5]]);
});

test('import restores trades, also of removed symbols, and turns old holdings into trades', async () => {
  delete data.trades;
  data.watchlist = [];
  const good = { type: 'buy', date: '2026-01-01', qty: 1, price: 2 };
  const backup = {
    watchlist: [{ symbol: 'VNM' }, { symbol: 'FPT' }],
    holdings: { VNM: { qty: 10, cost: 1 } },
    trades: { FPT: [good], HPG: [good], MWG: [{ ...good, type: 'sell' }], 'constructor:X': [good], SSI: 'junk' },
  };
  assert.equal((await send({ type: 'import', backup })).ok, true);
  await settle();
  assert.deepEqual(Object.keys(data.trades).sort(), ['FPT', 'HPG', 'VNM']);
  assert.deepEqual(data.trades.VNM.map((t) => [t.type, t.qty, t.price]), [['buy', 10, 1]]);
  // A second import changes nothing.
  const before = structuredClone(data.trades);
  await send({ type: 'import', backup });
  assert.deepEqual(data.trades, before);
  await settle();
});

test('import cannot be crashed by symbols named after object properties', async () => {
  const watchlist = [{ symbol: 'constructor:ABC' }, { symbol: '__proto__' }, { symbol: 'toString:X' }];
  assert.deepEqual((await send({ type: 'import', backup: { watchlist } })).data, { added: 0, skipped: 3 });
});

test('two adds at once cannot pass the list limit', async () => {
  data.watchlist = Array.from({ length: 49 }, (_, i) => ({ symbol: `CRYPTO:C${i}`, status: 'active' }));
  const replies = await Promise.all(['AAA', 'BBB'].map((symbol) => send({ type: 'add', market: 'crypto', symbol })));
  assert.deepEqual(replies.map((r) => r.error ?? 'ok').sort(), ['full', 'ok']);
  assert.equal(data.watchlist.length, 50);
  await settle();
});

test('erase all leaves nothing behind', async () => {
  data.tiingoKey = 'k'.repeat(40);
  assert.equal((await send({ type: 'eraseAll' })).ok, true);
  assert.deepEqual(data, {});
  assert.equal(db.prices.size + db.events.size + db.keys.size, 0);
});

test('scheduled refresh: updates quotes, marks failures stale and backs off', async () => {
  data.watchlist = [{ symbol: 'CRYPTO:BTC', status: 'active' }];
  listeners.alarm({ name: 'refresh' });
  await settle();
  assert.equal(data.quotes['CRYPTO:BTC'].price, 101);
  assert.equal(data.backoff.crypto.failures, 0);

  data.watchlist = [{ symbol: 'CRYPTO:NOPE', status: 'active' }];
  listeners.alarm({ name: 'refresh' });
  await settle();
  assert.equal(data.watchlist[0].status, 'stale');
  assert.equal(data.backoff.crypto.failures, 1);
  assert.equal(data.backoff.crypto.until, Date.now() + 2 * 5 * 60_000);
  assert.equal(data.sources.coinmetrics.lastError, 'HTTP 400');
});
