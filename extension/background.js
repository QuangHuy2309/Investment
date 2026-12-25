import * as ssi from './sources/ssi.js';
import * as dnse from './sources/dnse.js';
import { SourceError, isSymbol } from './sources/common.js';
import { isMarketOpen } from './lib/market-hours.js';
import * as store from './lib/store.js';

const DAY = 86400;
const MAX_TICKERS = 50;

// Every read-modify-write of storage goes through one queue so updates cannot overwrite each other.
let queue = Promise.resolve();
const locked = (task) => (queue = queue.catch(() => {}).then(task));

async function quoteFrom(source, symbol) {
  const now = Math.floor(Date.now() / 1000);
  const days = await source.daily(symbol, now - 45 * DAY, now);
  const minutes = await source.intraday(symbol, now - 4 * DAY, now).catch(() => []);
  const last = minutes.at(-1) ?? days.at(-1);
  if (!last) throw new SourceError('bad-payload');
  const previous = days.filter((d) => d.date < last.date).at(-1);
  const change = previous ? last.close - previous.close : null;
  return {
    symbol,
    price: last.close,
    change,
    changePct: previous ? (change / previous.close) * 100 : null,
    // A daily bar has no trade time, only a date.
    barTime: minutes.length ? last.time * 1000 : null,
    barDate: last.date,
    fetchedAt: Date.now(),
    source: source.id,
  };
}

async function noteSource(id, error) {
  const sources = await store.get('sources');
  sources[id] = { ...sources[id], ...(error ? { lastError: error.message } : { lastOk: Date.now() }) };
  await store.set('sources', sources);
}

async function fetchQuote(symbol) {
  let failure;
  for (const source of [ssi, dnse]) {
    try {
      const quote = await quoteFrom(source, symbol);
      await noteSource(source.id);
      return quote;
    } catch (e) {
      failure = e;
      await noteSource(source.id, e);
    }
  }
  throw failure;
}

// Refreshes listed tickers only. A failed ticker keeps its old quote and is marked stale.
async function refresh(symbols) {
  const quotes = await store.get('quotes');
  const watchlist = await store.get('watchlist');
  let failed = 0;
  for (const item of watchlist.filter((w) => symbols.includes(w.symbol))) {
    try {
      quotes[item.symbol] = await fetchQuote(item.symbol);
      item.status = 'active';
    } catch {
      item.status = 'stale';
      failed++;
    }
  }
  await store.set('quotes', quotes);
  await store.set('watchlist', watchlist);
  return failed;
}

async function scheduledRefresh() {
  if (!isMarketOpen()) return;
  const settings = await store.get('settings');
  const { backoff = { failures: 0, until: 0 } } = await chrome.storage.local.get('backoff');
  if (Date.now() < backoff.until) return;
  const watchlist = await store.get('watchlist');
  if (!watchlist.length) return;
  const failed = await refresh(watchlist.map((w) => w.symbol));
  const failures = failed === watchlist.length ? backoff.failures + 1 : 0;
  const until = failures ? Date.now() + Math.min(2 ** failures, 32) * settings.refreshMinutes * 60_000 : 0;
  await chrome.storage.local.set({ backoff: { failures, until } });
}

const handlers = {
  async add({ symbol }) {
    symbol = String(symbol).trim().toUpperCase();
    if (!isSymbol(symbol)) throw new SourceError('invalid-symbol');
    const watchlist = await store.get('watchlist');
    if (watchlist.some((w) => w.symbol === symbol)) throw new SourceError('duplicate');
    if (watchlist.length >= MAX_TICKERS) throw new SourceError('full');
    const quote = await fetchQuote(symbol); // rejects unknown tickers: nothing is stored
    const { exchange } = await ssi.info(symbol).catch(() => ({ exchange: 'unknown' }));
    const item = { symbol, exchange, addedAt: Date.now(), status: 'active' };
    const quotes = await store.get('quotes');
    await store.set('watchlist', [...watchlist, item]);
    await store.set('quotes', { ...quotes, [symbol]: quote });
    return item;
  },

  async remove({ symbol, keepHistory }) {
    const watchlist = await store.get('watchlist');
    const quotes = await store.get('quotes');
    delete quotes[symbol];
    await store.set('watchlist', watchlist.filter((w) => w.symbol !== symbol));
    await store.set('quotes', quotes);
    if (!keepHistory) await store.deleteHistory(symbol);
  },

  async list() {
    const { refreshMinutes } = await store.get('settings');
    const quotes = await store.get('quotes');
    const maxAge = refreshMinutes * 60_000;
    const due = (await store.get('watchlist'))
      .filter((w) => !quotes[w.symbol] || (isMarketOpen() && Date.now() - quotes[w.symbol].fetchedAt > maxAge))
      .map((w) => w.symbol);
    if (due.length) await refresh(due);
    const fresh = await store.get('quotes');
    return (await store.get('watchlist')).map((w) => ({
      ...w,
      quote: fresh[w.symbol] ?? null,
      stale: w.status !== 'active' ||
        (isMarketOpen() && Date.now() - (fresh[w.symbol]?.fetchedAt ?? 0) > 3 * maxAge),
    }));
  },
};

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (sender.id !== chrome.runtime.id || !Object.hasOwn(handlers, message?.type)) return false;
  locked(() => handlers[message.type](message)).then(
    (data) => sendResponse({ ok: true, data }),
    (error) => sendResponse({ ok: false, error: error.kind ?? 'unknown' }),
  );
  return true;
});

async function schedule() {
  const { refreshMinutes } = await store.get('settings');
  await chrome.alarms.create('refresh', { periodInMinutes: Math.max(1, refreshMinutes) });
}

chrome.runtime.onInstalled.addListener(schedule);
chrome.runtime.onStartup.addListener(schedule);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'refresh') locked(scheduledRefresh);
});
