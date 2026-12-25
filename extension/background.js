import { SourceError } from './sources/common.js';
import { ENABLED } from './lib/edition.js';
import { MARKETS, marketOf, tickerOf, keyOf } from './lib/markets.js';
import { findAdjustment, mergeBars } from './lib/merge.js';
import { rank, suggest } from './lib/season.js';
import * as store from './lib/store.js';

const DAY = 86400;
const MAX_TICKERS = 50;

// Every read-modify-write of storage goes through one queue so updates cannot overwrite each other.
let queue = Promise.resolve();
const locked = (task) => (queue = queue.catch(() => {}).then(task));
// History has its own queue: a long backfill must not block the price list.
let historyQueue = Promise.resolve();
const historyLocked = (task) => (historyQueue = historyQueue.catch(() => {}).then(task));

const monthOf = (symbol, bars) => {
  const recent = bars.slice(-marketOf(symbol).monthBars);
  return { month: recent.map((d) => d.close), monthDates: recent.map((d) => d.date) };
};

// `symbol` is the instrument key; sources see only the ticker.
async function quoteFrom(source, symbol) {
  const ticker = tickerOf(symbol);
  const now = Math.floor(Date.now() / 1000);
  const days = await source.daily(ticker, now - 45 * DAY, now);
  const minutes = await source.intraday(ticker, now - 4 * DAY, now).catch(() => []);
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
    ...monthOf(symbol, [...days.filter((d) => d.date < last.date), last]),
  };
}

async function noteSource(id, error) {
  const sources = await store.get('sources');
  sources[id] = { ...sources[id], ...(error ? { lastError: error.message } : { lastOk: Date.now() }) };
  await store.set('sources', sources);
}

async function fetchQuote(symbol) {
  let failure;
  for (const source of marketOf(symbol).sources) {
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
  const market = marketOf(symbol);
  const ticker = tickerOf(symbol);
  const [primary, secondary] = market.sources;
  const meta = (await store.get('history'))[symbol];
  const complete = market.lastComplete();
  if (meta?.complete === complete) return;
  const existing = await store.getPrices(symbol);
  const now = Math.floor(Date.now() / 1000);
  const from = existing.length ? Date.parse(existing.at(-1).date) / 1000 - 10 * DAY : market.epoch;
  const finished = async (source, since) => (await source.daily(ticker, since, now)).filter((b) => b.date <= complete);

  let source = market.sources.find((x) => x.id === existing.at(-1)?.source) ?? primary;
  let fetched;
  try {
    fetched = await finished(source, from);
  } catch (e) {
    if (existing.length || !secondary) throw e;
    source = secondary;
    fetched = await finished(source, from);
  }
  const adjustment = findAdjustment(existing, fetched);
  if (adjustment) fetched = await finished(source, market.epoch);
  const other = source === primary ? secondary : primary;
  // A cross-check that failed earlier is retried from where it failed, not only for the newest days.
  const crossFrom = adjustment ? market.epoch : Math.min(from, meta?.crossFrom ?? from);
  // With a single source there is nothing to compare: rows stay unchecked and nothing is retried.
  const second = other ? await finished(other, crossFrom).catch(() => null) : [];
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

const enabled = (id) => (ENABLED.includes(id) ? MARKETS[id] : null);
const listOf = async (market) => (await store.get('watchlist')).filter((w) => marketOf(w.symbol) === market);
// Some sources allow few requests, so a market can set a slower pace than the user's setting.
const refreshMs = async (market) => Math.max((await store.get('settings')).refreshMinutes, market.minRefresh) * 60_000;

async function scheduledRefresh() {
  const { backoff = {} } = await chrome.storage.local.get('backoff');
  let closed = false;
  for (const market of ENABLED.map((id) => MARKETS[id])) {
    const watchlist = await listOf(market);
    if (!watchlist.length) continue;
    if (!market.isOpen()) {
      closed = true;
      continue;
    }
    const state = backoff[market.id] ?? { failures: 0, until: 0 };
    if (Date.now() < state.until) continue;
    const maxAge = await refreshMs(market);
    const quotes = await store.get('quotes');
    // Only a rate-limited market skips recent quotes (with slack, so an early alarm still counts).
    const due = watchlist.map((w) => w.symbol)
      .filter((k) => !market.minRefresh || Date.now() - (quotes[k]?.fetchedAt ?? 0) > maxAge - 30_000);
    if (!due.length) continue;
    const failures = (await refresh(due)) === due.length ? state.failures + 1 : 0;
    backoff[market.id] = { failures, until: failures ? Date.now() + Math.min(2 ** failures, 32) * maxAge : 0 };
    // A market that never closes still needs its daily history.
    if (market.id === 'crypto') closed = true;
  }
  await chrome.storage.local.set({ backoff });
  if (closed) updateAllHistory(); // not awaited: it takes the history queue, and locks the watchlist itself
}

const handlers = {
  async add({ market: id, symbol }) {
    const market = enabled(id);
    const ticker = String(symbol).trim().toUpperCase();
    if (!market || !market.symbol.test(ticker)) throw new SourceError('invalid-symbol');
    const key = keyOf(market.id, ticker);
    const watchlist = await store.get('watchlist');
    if (watchlist.some((w) => w.symbol === key)) throw new SourceError('duplicate');
    if (watchlist.filter((w) => marketOf(w.symbol) === market).length >= MAX_TICKERS) throw new SourceError('full');
    const quote = await fetchQuote(key); // rejects unknown tickers: nothing is stored
    const { exchange } = await market.sources[0].info(ticker).catch((e) => {
      if (market.id === 'us') throw e; // rejects listings outside the US
      return { exchange: 'unknown' };
    });
    const item = { symbol: key, exchange, addedAt: Date.now(), status: 'active' };
    const quotes = await store.get('quotes');
    await store.set('watchlist', [...watchlist, item]);
    await store.set('quotes', { ...quotes, [key]: quote });
    historyLocked(() => updateHistory(key)).catch(() => {}); // backfill in the background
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

  async list({ market: id }) {
    const market = enabled(id);
    if (!market) return [];
    const quotes = await store.get('quotes');
    const maxAge = await refreshMs(market);
    const due = (await listOf(market))
      .filter((w) => !quotes[w.symbol]?.monthDates || (market.isOpen() && Date.now() - quotes[w.symbol].fetchedAt > maxAge))
      .map((w) => w.symbol);
    if (due.length) await refresh(due);
    const fresh = await store.get('quotes');
    return (await listOf(market)).map((w) => ({
      ...w,
      quote: fresh[w.symbol] ?? null,
      noRecentTrade: Boolean(fresh[w.symbol]) && market.noRecentTrade(fresh[w.symbol].barDate),
      stale: w.status !== 'active' ||
        (market.isOpen() && Date.now() - (fresh[w.symbol]?.fetchedAt ?? 0) > 3 * maxAge),
    }));
  },

  // The key is write-only from the pages: it is stored, used for requests, and never sent back.
  async setKey({ key }) {
    const value = String(key ?? '').trim();
    if (!value) await chrome.storage.local.remove('tiingoKey');
    else if (!/^[A-Za-z0-9]{20,64}$/.test(value)) throw new SourceError('invalid-key');
    else await chrome.storage.local.set({ tiingoKey: value });
    await chrome.storage.local.remove('backoff');
    return { saved: Boolean(value) };
  },

  async keyStatus() {
    return { saved: Boolean((await chrome.storage.local.get('tiingoKey')).tiingoKey) };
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
    return suggest(rows, marketOf(symbol).lastComplete());
  },

  // Suggestions for every ticker of one market, strongest evidence first.
  async overview({ market: id }) {
    const market = enabled(id);
    if (!market) return [];
    const items = [];
    for (const { symbol } of await listOf(market)) {
      await historyLocked(() => updateHistory(symbol)).catch(() => {}); // stored history is still usable
      const recent = monthOf(symbol, await store.getPrices(symbol));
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
