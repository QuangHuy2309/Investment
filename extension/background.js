import * as ssi from './sources/ssi.js';
import * as dnse from './sources/dnse.js';
import { SourceError, isSymbol } from './sources/common.js';
import { isMarketOpen, lastCompleteDate, noRecentTrade } from './lib/market-hours.js';
import { findAdjustment, mergeBars } from './lib/merge.js';
import { rank, suggest } from './lib/season.js';
import * as store from './lib/store.js';

const DAY = 86400;
const MAX_TICKERS = 50;
const EPOCH = 946684800; // 2000-01-01, before the first Vietnamese exchange opened
const SOURCES = { ssi, dnse };

// Every read-modify-write of storage goes through one queue so updates cannot overwrite each other.
let queue = Promise.resolve();
const locked = (task) => (queue = queue.catch(() => {}).then(task));
// History has its own queue: a long backfill must not block the price list.
let historyQueue = Promise.resolve();
const historyLocked = (task) => (historyQueue = historyQueue.catch(() => {}).then(task));

const monthOf = (bars) => {
  const recent = bars.slice(-22);
  return { month: recent.map((d) => d.close), monthDates: recent.map((d) => d.date) };
};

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
    // About one month of closes for the popup's mini chart.
    ...monthOf([...days.filter((d) => d.date < last.date), last]),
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
  for (const item of watchlist.filter((w) => symbols.includes(w.symbol) && w.status !== 'unavailable')) {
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

// Stores only finished days. A symbol keeps the source its history started from.
async function updateHistory(symbol) {
  if (!(await store.get('watchlist')).some((w) => w.symbol === symbol)) return;
  const meta = (await store.get('history'))[symbol];
  const complete = lastCompleteDate();
  if (meta?.complete === complete) return;
  const existing = await store.getPrices(symbol);
  const now = Math.floor(Date.now() / 1000);
  const from = existing.length ? Date.parse(existing.at(-1).date) / 1000 - 10 * DAY : EPOCH;
  const finished = async (source, since) => (await source.daily(symbol, since, now)).filter((b) => b.date <= complete);

  let source = SOURCES[existing.at(-1)?.source] ?? ssi;
  let fetched;
  try {
    fetched = await finished(source, from);
  } catch (e) {
    if (existing.length) throw e;
    source = dnse;
    fetched = await finished(source, from);
  }
  const adjustment = findAdjustment(existing, fetched);
  if (adjustment) fetched = await finished(source, EPOCH);
  const other = source === ssi ? dnse : ssi;
  // A cross-check that failed earlier is retried from where it failed, not only for the newest days.
  const crossFrom = adjustment ? EPOCH : Math.min(from, meta?.crossFrom ?? from);
  const second = await finished(other, crossFrom).catch(() => null);
  const rows = mergeBars(adjustment ? [] : existing, fetched, second ?? [], { symbol, source: source.id, fetchedAt: Date.now() });
  await store.putPrices(symbol, rows, {
    replace: Boolean(adjustment),
    event: adjustment && { symbol, detectedAt: Date.now(), ...adjustment },
  });

  const lastDate = fetched.at(-1)?.date ?? existing.at(-1)?.date;
  // Retry later if the cross-check failed, so rows do not stay unchecked.
  const state = second ? { complete, lastDate } : { complete: null, lastDate, crossFrom };
  await store.set('history', { ...(await store.get('history')), [symbol]: state });
  await locked(async () => {
    const watchlist = await store.get('watchlist');
    const item = watchlist.find((w) => w.symbol === symbol);
    if (!item || !lastDate) return;
    const dead = Date.now() - Date.parse(lastDate) > 30 * DAY * 1000;
    item.status = dead ? 'unavailable' : item.status === 'unavailable' ? 'active' : item.status;
    await store.set('watchlist', watchlist);
  });
}

async function updateAllHistory() {
  for (const { symbol } of await store.get('watchlist')) {
    await historyLocked(() => updateHistory(symbol)).catch(() => {});
  }
}

async function scheduledRefresh() {
  if (!isMarketOpen()) {
    updateAllHistory(); // not awaited: it takes the history queue, and locks the watchlist itself
    return;
  }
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
    historyLocked(() => updateHistory(symbol)).catch(() => {}); // backfill in the background
    return item;
  },

  async remove({ symbol, keepHistory }) {
    const watchlist = await store.get('watchlist');
    const quotes = await store.get('quotes');
    delete quotes[symbol];
    await store.set('watchlist', watchlist.filter((w) => w.symbol !== symbol));
    await store.set('quotes', quotes);
    if (!keepHistory) {
      historyLocked(async () => {
        await store.deleteHistory(symbol);
        const history = await store.get('history');
        delete history[symbol];
        await store.set('history', history);
      });
    }
  },

  async list() {
    const { refreshMinutes } = await store.get('settings');
    const quotes = await store.get('quotes');
    const maxAge = refreshMinutes * 60_000;
    const due = (await store.get('watchlist'))
      .filter((w) => !quotes[w.symbol]?.monthDates || (isMarketOpen() && Date.now() - quotes[w.symbol].fetchedAt > maxAge))
      .map((w) => w.symbol);
    if (due.length) await refresh(due);
    const fresh = await store.get('quotes');
    return (await store.get('watchlist')).map((w) => ({
      ...w,
      quote: fresh[w.symbol] ?? null,
      noRecentTrade: Boolean(fresh[w.symbol]) && noRecentTrade(fresh[w.symbol].barDate),
      stale: w.status !== 'active' ||
        (isMarketOpen() && Date.now() - (fresh[w.symbol]?.fetchedAt ?? 0) > 3 * maxAge),
    }));
  },
};

// Handlers that wait on history must not hold the watchlist queue, or they would deadlock with updateHistory.
const historyHandlers = {
  async history({ symbol }) {
    let error = null;
    await historyLocked(() => updateHistory(symbol)).catch((e) => { error = errorKind(e); });
    const rows = await store.getPrices(String(symbol));
    const events = (await store.allEvents()).filter((e) => e.symbol === symbol);
    return { rows, events, error };
  },

  async suggest({ symbol }) {
    const rows = await store.getPrices(String(symbol));
    if (!rows.length) return { refusal: 'short-history', months: 0, needed: 12 };
    return suggest(rows, lastCompleteDate());
  },

  // Suggestions for every ticker on the watchlist, strongest evidence first.
  async overview() {
    const items = [];
    for (const { symbol } of await store.get('watchlist')) {
      await historyLocked(() => updateHistory(symbol)).catch(() => {}); // stored history is still usable
      const recent = monthOf(await store.getPrices(symbol));
      items.push({ symbol, ...recent, ...(await historyHandlers.suggest({ symbol })) });
    }
    return rank(items);
  },

  async export() {
    return historyLocked(async () => ({
      exportedAt: new Date().toISOString(),
      watchlist: await store.get('watchlist'),
      settings: await store.get('settings'),
      prices: await store.allPrices(),
      events: await store.allEvents(),
    }));
  },

  async eraseAll() {
    await historyLocked(() => locked(() => store.eraseAll()));
  },
};

const errorKind = (e) => e.kind ?? (e.name === 'QuotaExceededError' ? 'storage-full' : 'unknown');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  const slow = Object.hasOwn(historyHandlers, type);
  if (sender.id !== chrome.runtime.id || (!slow && !Object.hasOwn(handlers, type))) return false;
  const run = slow ? historyHandlers[type](message) : locked(() => handlers[type](message));
  run.then(
    (data) => sendResponse({ ok: true, data }),
    (error) => sendResponse({ ok: false, error: errorKind(error) }),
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
