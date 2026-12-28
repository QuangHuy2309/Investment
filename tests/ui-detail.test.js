import { test } from 'node:test';
import assert from 'node:assert/strict';
import { page, settle } from './dom.js';
import { suggest } from '../extension/lib/season.js';

const rows = Array.from({ length: 1500 }, (_, i) => {
  const date = new Date(Date.UTC(2022, 0, 1) + i * 86_400_000).toISOString().slice(0, 10);
  const close = 100 * 1.001 ** i; // every month rises
  return { symbol: 'FPT', date, open: close, high: close, low: close, close, volume: 1, source: 'ssi', check: 'matched', fetchedAt: Date.now() };
});
const reply = (message) => ({ ok: true, data: {
  list: [{ symbol: 'FPT', exchange: 'HOSE', status: 'active', quote: null, trades: [] }],
  history: { rows, events: [], error: null },
  suggest: suggest(rows, '2026-12-28'),
  import: { added: 1, skipped: 0 },
  usdvnd: 25000,
}[message.type] });

const ui = page('detail.html', { url: 'chrome-extension://x/ui/detail.html?s=FPT', storage: { usdvnd: 25000, unit: 'VND' }, reply });
await import('../extension/ui/detail.js');
await settle();

test('stock page: chart, recent prices and an honest answer when every month rises', () => {
  assert.equal(ui.$('title').textContent, 'FPT');
  assert.equal(ui.$('stock').hidden, false);
  assert.equal(ui.$('settings').hidden, true);
  assert.ok(ui.$('chart').querySelector('path.line'));
  assert.equal(ui.$('recent').querySelectorAll('tr').length, 31);
  assert.match(ui.$('suggestion').textContent, /All 12 months usually rose/);
  assert.equal(ui.$('phases').querySelectorAll('tr').length, 13);
});

test('data page: import sends lists and trades only, erase asks first', async () => {
  const data = page('detail.html', { url: 'chrome-extension://x/ui/detail.html#data', storage: { usdvnd: 25000 }, reply });
  await import('../extension/ui/detail.js?data');
  await settle();
  assert.equal(data.$('data').hidden, false);
  const file = data.$('importFile');
  const choose = async (text) => { file.files = [{ text: async () => text }]; await file.fire('change'); };
  await choose(JSON.stringify({ watchlist: [], alerts: {}, holdings: {}, trades: { FPT: [] }, prices: [1], tiingoKey: 'x' }));
  assert.deepEqual(data.sent.find((m) => m.type === 'import').backup, { watchlist: [], alerts: {}, holdings: {}, trades: { FPT: [] } });
  await choose('not json');
  assert.match(data.$('dataStatus').textContent, /./);
  assert.equal(data.sent.filter((m) => m.type === 'import').length, 1);
  await data.$('erase').click();
  assert.equal(data.$('eraseConfirm').hidden, false);
  assert.equal(data.sent.some((m) => m.type === 'eraseAll'), false);
  await data.$('eraseNo').click();
  assert.equal(data.$('eraseConfirm').hidden, true);
});

test('suggestions page: ranks followed tickers and says why one has no window', async () => {
  const overview = { ok: true, data: [{ symbol: 'FPT', month: [1, 2], monthDates: ['2026-12-01', '2026-12-02'], edge: null, ...suggest(rows, '2026-12-28') }] };
  const picks = page('detail.html', { url: 'chrome-extension://x/ui/detail.html?m=vn#picks', storage: { usdvnd: 25000 },
    reply: (message) => (message.type === 'overview' ? overview : reply(message)) });
  await import('../extension/ui/detail.js?picks');
  await settle();
  assert.equal(picks.$('picks').hidden, false);
  assert.equal(picks.$('ranking').querySelectorAll('tr').length, 2);
  assert.match(picks.$('ranking').textContent, /Rose all 12 months/);
});
