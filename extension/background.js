import { SourceError } from './sources/common.js';
import { ENABLED } from './lib/edition.js';
import { MARKETS, marketOf, tickerOf, keyOf } from './lib/markets.js';
import { shownSections } from './lib/sections.js';
import { findAdjustment, mergeBars, olderRows } from './lib/merge.js';
import { rank, suggest } from './lib/season.js';
import * as store from './lib/store.js';
import { seal } from './lib/secret.js';
import { evaluate, parseRange } from './lib/alerts.js';
import { parseHolding, parseTrade, position, tradesOf } from './lib/holdings.js';
import { defaultUnit, scale } from './lib/units.js';
import * as fxrates from './sources/fxrates.js';
import vi from './_locales/vi/messages.json' with { type: 'json' };
import en from './_locales/en/messages.json' with { type: 'json' };

const DAY = 86400;
const MAX_TICKERS = 50;
const MAX_TRADES = 500;

// Every read-modify-write of storage goes through one queue so updates cannot overwrite each other.
let queue = Promise.resolve();
const locked = (task) => (queue = queue.catch(() => {}).then(task));
// History has its own queue: a long backfill must not block the price list.
let historyQueue = Promise.resolve();
const historyLocked = (task) => (historyQueue = historyQueue.catch(() => {}).then(task));

// A key of a shipped market, spelled the way this extension writes it.
const validKey = (symbol) => {
  const market = marketOf(symbol);
  const ticker = tickerOf(symbol);
  return ENABLED.includes(market.id) && market.symbol.test(ticker) && keyOf(market.id, ticker) === symbol;
};
// The latest date a trade may carry: today, wherever the user is.
const lastTradeDate = () => new Date(Date.now() + 14 * 3600_000).toISOString().slice(0, 10);
const newTrade = (trade) => ({ id: crypto.randomUUID(), ...trade });

async function readTrades(symbol) {
  const [trades, holdings] = [await store.get('trades'), await store.get('holdings')];
  return tradesOf(trades[symbol], holdings[symbol]);
}

// Also retires the symbol's old-style holding, which the ledger replaces.
async function writeTrades(symbol, list) {
  const [trades, holdings] = [await store.get('trades'), await store.get('holdings')];
  if (list.length) trades[symbol] = list;
  else delete trades[symbol];
  delete holdings[symbol];
  await store.set('trades', trades);
  await store.set('holdings', holdings);
}

const monthOf = (symbol, bars) => {
  const recent = bars.slice(-marketOf(symbol).monthBars);
  return { month: recent.map((d) => d.close), monthDates: recent.map((d) => d.date) };
};

// `symbol` is the instrument key; sources see only the ticker.
async function quoteFrom(source, symbol) {
  const ticker = tickerOf(symbol);
  const now = Math.floor(Date.now() / 1000);
  const days = await source.daily(ticker, now - (marketOf(symbol).quoteDays ?? 45) * DAY, now);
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
    barTime: minutes.length && !marketOf(symbol).daily ? last.time * 1000 : null,
    barDate: last.date,
    ...(last.bid && { bid: last.bid }),
    ...(last.unit && { unit: last.unit }),
    fetchedAt: Date.now(),
    source: source.id,
    // About one month of closes for the popup's mini chart.
    ...monthOf(symbol, [...days.filter((d) => d.date < last.date), last]),
  };
}

const noteSource = (id, error) => locked(async () => {
  const sources = await store.get('sources');
  sources[id] = { ...sources[id], ...(error ? { lastError: error.message } : { lastOk: Date.now() }) };
  await store.set('sources', sources);
});

async function fetchQuote(symbol) {
  let failure;
  for (const source of marketOf(symbol).sources) {
    try {
      const quote = await quoteFrom(source, symbol);
      await noteSource(source.id);
      return quote;
    } catch (e) {
      // "Not my symbol" from one source must not hide why the other failed.
      if (!failure || e.kind !== 'unknown-symbol') failure = e;
      await noteSource(source.id, e);
    }
  }
  throw failure;
}

// Refreshes listed tickers only. A failed ticker keeps its old quote and is marked stale.
// Prices are downloaded first; the lock is taken only to write them.
async function refresh(symbols) {
  const wanted = (await store.get('watchlist'))
    .filter((w) => symbols.includes(w.symbol) && w.status !== 'unavailable').map((w) => w.symbol);
  const results = new Map();
  for (const symbol of wanted) results.set(symbol, await fetchQuote(symbol).catch(() => null));
  await locked(async () => {
    const quotes = await store.get('quotes');
    const watchlist = await store.get('watchlist');
    // A ticker removed while downloading is no longer in the list and is left alone.
    for (const item of watchlist) {
      if (!results.has(item.symbol)) continue;
      const quote = results.get(item.symbol);
      if (quote) quotes[item.symbol] = quote;
      item.status = quote ? 'active' : 'stale';
    }
    await store.set('quotes', quotes);
    await store.set('watchlist', watchlist);
  });
  return [...results.values()].filter((q) => !q).length;
}

// Stores only finished days. A symbol keeps the source its history started from.
async function updateHistory(symbol) {
  if (!(await store.get('watchlist')).some((w) => w.symbol === symbol)) return;
  const market = marketOf(symbol);
  if (market.noHistory || !(await shown()).includes(market.id)) return;
  const ticker = tickerOf(symbol);
  const [primary, secondary] = market.sources;
  const meta = (await store.get('history'))[symbol];
  const complete = market.lastComplete();
  if (meta?.complete === complete) return;
  const existing = await store.getPrices(symbol);
  const now = Math.floor(Date.now() / 1000);
  // A monthly file holds every month, so all of it is compared: the publisher revises past figures.
  const from = existing.length && !market.monthly ? Date.parse(existing.at(-1).date) / 1000 - 10 * DAY : market.epoch;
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
  let older = [];
  if (adjustment) {
    fetched = await finished(source, market.epoch);
    // The stored series is about to be replaced: an empty or broken download must not wipe it,
    // and days the source no longer serves are kept.
    older = olderRows(existing, fetched, adjustment.firstChangedDate);
    if (!older) throw new SourceError('bad-payload');
  }
  const other = source === primary ? secondary : primary;
  // A cross-check that failed earlier is retried from where it failed, not only for the newest days.
  const crossFrom = adjustment ? market.epoch : Math.min(from, meta?.crossFrom ?? from);
  // With a single source there is nothing to compare: rows stay unchecked and nothing is retried.
  const second = other ? await finished(other, crossFrom).catch(() => null) : [];
  const rows = [...older, ...mergeBars(adjustment ? [] : existing, fetched, second ?? [], { symbol, source: source.id, fetchedAt: Date.now() })];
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
    const dead = Date.now() - Date.parse(lastDate) > (market.deadDays ?? 30) * DAY * 1000;
    item.status = dead ? 'unavailable' : item.status === 'unavailable' ? 'active' : item.status;
    await store.set('watchlist', watchlist);
  });
}

async function updateAllHistory() {
  for (const { symbol } of await store.get('watchlist')) {
    await historyLocked(() => updateHistory(symbol)).catch(() => {});
  }
}

// A hidden section is left alone: no downloads, alerts or badge. Its stored data stays.
const shown = async () => shownSections(ENABLED, await store.get('hiddenSections'));
const enabled = async (id) => ((await shown()).includes(id) ? MARKETS[id] : null);
const listOf = async (market) => (await store.get('watchlist')).filter((w) => marketOf(w.symbol) === market);
// Some sources allow few requests, so a market can set a slower pace than the user's setting.
const refreshMs = (market) => Math.max(store.REFRESH_MINUTES, market.minRefresh) * 60_000;

async function scheduledRefresh() {
  const { backoff = {} } = await chrome.storage.local.get('backoff');
  let closed = false;
  for (const market of (await shown()).map((id) => MARKETS[id])) {
    const watchlist = await listOf(market);
    if (!watchlist.length) continue;
    if (!market.isOpen()) {
      closed = true;
      continue;
    }
    const state = backoff[market.id] ?? { failures: 0, until: 0 };
    if (Date.now() < state.until) continue;
    const maxAge = refreshMs(market);
    const quotes = await store.get('quotes');
    // Only a rate-limited market skips recent quotes (with slack, so an early alarm still counts).
    const due = watchlist.map((w) => w.symbol)
      .filter((k) => !market.minRefresh || Date.now() - (quotes[k]?.fetchedAt ?? 0) > maxAge - 30_000);
    if (!due.length) continue;
    const failures = (await refresh(due)) === due.length ? state.failures + 1 : 0;
    // Never wait longer than a day, even for a market refreshed daily.
    const wait = Math.min(Math.min(2 ** failures, 32) * maxAge, Math.max(maxAge, DAY * 1000));
    backoff[market.id] = { failures, until: failures ? Date.now() + wait : 0 };
    // A market that never closes still needs its daily history.
    if (market.alwaysOpen) closed = true;
  }
  await chrome.storage.local.set({ backoff });
  if (closed) updateAllHistory(); // not awaited: it takes the history queue, and locks the watchlist itself
}

// Alerts are checked every 30 seconds (the shortest the browser allows) while any exist.
async function syncAlerts() {
  const alerts = await store.get('alerts');
  if (!Object.keys(alerts).length) await chrome.alarms.clear('alerts');
  else if (!(await chrome.alarms.get('alerts'))) await chrome.alarms.create('alerts', { periodInMinutes: 0.5 });
  const ids = await shown();
  const count = Object.entries(alerts).filter(([k, a]) => a.inside && ids.includes(marketOf(k).id)).length;
  await chrome.action.setBadgeText({ text: count ? String(count) : '' });
}

async function notify(symbol, alert) {
  const { lang } = await chrome.storage.local.get('lang');
  const language = lang ?? (chrome.i18n.getUILanguage().startsWith('vi') ? 'vi' : 'en');
  const text = (key) => (language === 'vi' ? vi : en)[key].message;
  const { unit } = await chrome.storage.local.get('unit');
  const { k, label } = scale(marketOf(symbol).id, defaultUnit(unit, language), await store.get('usdvnd'));
  const number = (n) => new Intl.NumberFormat(language, { maximumSignificantDigits: 8 }).format(n);
  const money = (n) => number(n * k);
  const range = [
    alert.low === null ? alert.high !== null && `≤ ${money(alert.high)}` : alert.high === null ? `≥ ${money(alert.low)}`
      : `${money(alert.low)} – ${money(alert.high)}`,
    alert.move && `±${number(alert.move)}%`,
  ].filter(Boolean).join(' · ');
  const id = `alert:${symbol}`;
  await chrome.notifications.clear(id); // otherwise a repeat only updates silently
  await chrome.notifications.create(id, {
    type: 'basic', iconUrl: 'icons/icon128.png', priority: 2, requireInteraction: true,
    title: `${marketOf(symbol).id === 'commodity' ? text(`good_${tickerOf(symbol)}`) : tickerOf(symbol)}: ${money(alert.price)} ${text(label)}`,
    message: `${text('alertHit')} ${range} (${new Date(alert.priceAt).toLocaleTimeString(language)})`,
  });
}

let checking = false;
async function checkAlerts() {
  if (checking) return;
  checking = true;
  try {
    const alerts = Object.entries(await store.get('alerts'));
    // The US source allows 50 requests an hour, shared with quotes, so its alerts take turns: 3 minutes per alert.
    const usGap = alerts.filter(([k]) => marketOf(k).id === 'us').length * 180_000;
    const ids = await shown();
    for (const [symbol, before] of alerts) {
      const market = marketOf(symbol);
      if (!ids.includes(market.id) || !market.isOpen()) continue;
      if (market.alertEveryMs && Date.now() - (before.checkedAt ?? 0) < market.alertEveryMs) continue;
      if (market.id === 'us' && Date.now() - (before.checkedAt ?? 0) < usGap - 5000) continue;
      const now = Math.floor(Date.now() / 1000);
      let bar = null;
      for (const source of market.sources) {
        bar = await source.intraday(tickerOf(symbol), now - 86400, now).then((b) => b.at(-1), () => null);
        if (bar) break;
      }
      await locked(async () => {
        const current = await store.get('alerts');
        const alert = current[symbol];
        if (!alert || alert.low !== before.low || alert.high !== before.high || alert.move !== before.move) return; // changed meanwhile
        // A percent move is measured only against a quote of the same day, so the close before it is final.
        const quote = (await store.get('quotes'))[symbol];
        const previous = bar && quote?.barDate === bar.date ? quote.month[quote.monthDates.findLastIndex((d) => d < bar.date)] : undefined;
        const next = bar ? evaluate(alert, bar.close, bar.time * 1000, Date.now(), previous)
          : { alert: { ...alert, checkedAt: Date.now(), live: false }, fire: false };
        current[symbol] = next.alert;
        await store.set('alerts', current);
        if (next.fire) await notify(symbol, next.alert);
      });
    }
    await syncAlerts();
  } finally {
    checking = false;
  }
}

chrome.notifications.onClicked.addListener((id) => {
  if (!id.startsWith('alert:')) return;
  chrome.tabs.create({ url: chrome.runtime.getURL(`ui/detail.html?s=${encodeURIComponent(id.slice(6))}`) });
  chrome.notifications.clear(id);
});

const handlers = {
  async setSections({ hidden }) {
    const ids = ENABLED.filter((id) => Array.isArray(hidden) && hidden.includes(id));
    if (ids.length === ENABLED.length) throw new SourceError('invalid-symbol');
    await store.set('hiddenSections', ids);
    await syncAlerts();
  },

  // Removing deletes the stored history and any alert. Recorded trades were typed by the user: they stay.
  async remove({ symbol }) {
    const watchlist = await store.get('watchlist');
    const quotes = await store.get('quotes');
    const alerts = await store.get('alerts');
    delete quotes[symbol];
    delete alerts[symbol];
    const trades = await readTrades(symbol);
    if (trades.length) await writeTrades(symbol, trades);
    await store.set('watchlist', watchlist.filter((w) => w.symbol !== symbol));
    await store.set('quotes', quotes);
    await store.set('alerts', alerts);
    await syncAlerts();
    historyLocked(async () => {
      await store.deleteHistory(symbol);
      const history = await store.get('history');
      delete history[symbol];
      await store.set('history', history);
    });
  },

  async addTrade({ symbol, trade }) {
    if (!(await store.get('watchlist')).some((w) => w.symbol === symbol)) throw new SourceError('unknown-symbol');
    const parsed = parseTrade(trade, lastTradeDate());
    if (!parsed) throw new SourceError('invalid-trade');
    const list = [...(await readTrades(symbol)), newTrade(parsed)];
    if (list.length > MAX_TRADES) throw new SourceError('too-many-trades');
    if (!position(list)) throw new SourceError('oversell');
    await writeTrades(symbol, list);
  },

  async removeTrade({ symbol, id }) {
    const list = (await readTrades(symbol)).filter((t) => t.id !== id);
    if (!position(list)) throw new SourceError('oversell');
    await writeTrades(symbol, list);
  },

  // Restores the lists from an exported file, adding what is missing. Prices are downloaded again, never trusted.
  async import({ backup }) {
    if (!Array.isArray(backup?.watchlist)) throw new SourceError('invalid-backup');
    const watchlist = await store.get('watchlist');
    let added = 0;
    for (const item of backup.watchlist) {
      const symbol = String(item?.symbol);
      const market = marketOf(symbol);
      if (!validKey(symbol)) continue;
      if (watchlist.some((w) => w.symbol === symbol) || watchlist.filter((w) => marketOf(w.symbol) === market).length >= MAX_TICKERS) continue;
      const exchange = /^[A-Z ]{1,20}$/.test(item.exchange) ? item.exchange : 'unknown';
      watchlist.push({ symbol, exchange, addedAt: Number(item.addedAt) || Date.now(), status: 'active' });
      added++;
    }
    const alerts = await store.get('alerts');
    for (const { symbol } of watchlist) {
      const alert = backup.alerts?.[symbol];
      const range = alert && parseRange(alert.low, alert.high, alert.move);
      if (range) alerts[symbol] ??= range;
    }
    // Trades are restored for removed symbols too. A symbol that already has some is left as it is,
    // and a list with any bad or impossible entry is skipped whole.
    const holdings = backup.holdings ?? {};
    for (const symbol of new Set([...Object.keys(backup.trades ?? {}), ...Object.keys(holdings)])) {
      if (!validKey(symbol) || (await readTrades(symbol)).length) continue;
      const old = holdings[symbol] && parseHolding(holdings[symbol].qty, holdings[symbol].cost);
      const saved = backup.trades?.[symbol];
      // An opening buy carries no date: check it with a placeholder, then drop it.
      const list = !Array.isArray(saved) ? tradesOf(undefined, old) : saved.slice(0, MAX_TRADES).map((t) => {
        const parsed = parseTrade({ ...t, date: t?.date ?? '1970-01-01' }, lastTradeDate());
        return parsed && { ...parsed, date: t.date ?? null };
      });
      if (!list.length || !list.every(Boolean) || !position(list)) continue;
      await writeTrades(symbol, list.map(({ id, ...trade }) => newTrade(trade)));
    }
    await store.set('watchlist', watchlist);
    await store.set('alerts', alerts);
    await syncAlerts();
    updateAllHistory(); // not awaited, as in scheduledRefresh
    return { added, skipped: backup.watchlist.length - added };
  },

  async setAlert({ symbol, low, high, move }) {
    if (!(await store.get('watchlist')).some((w) => w.symbol === symbol)) throw new SourceError('unknown-symbol');
    const range = parseRange(low, high, move);
    if (range === undefined) throw new SourceError('invalid-range');
    const alerts = await store.get('alerts');
    if (range) alerts[symbol] = range;
    else delete alerts[symbol];
    await store.set('alerts', alerts);
    await syncAlerts();
  },

  // The key is write-only from the pages: it is stored, used for requests, and never sent back.
  async setKey({ key }) {
    const value = String(key ?? '').trim();
    if (!value) await chrome.storage.local.remove('tiingoKey');
    else if (!/^[A-Za-z0-9]{20,64}$/.test(value)) throw new SourceError('invalid-key');
    else await chrome.storage.local.set({ tiingoKey: await seal(value) });
    await chrome.storage.local.remove('backoff');
    return { saved: Boolean(value) };
  },

  async keyStatus() {
    return { saved: Boolean((await chrome.storage.local.get('tiingoKey')).tiingoKey) };
  },
};

// These wait on the network or on history, so they must not hold the watchlist queue; they lock only to write.
const historyHandlers = {
  // VND for one US dollar, for showing prices in the other unit. The last known rate serves when offline.
  async usdvnd() {
    const rate = await fxrates.intraday('USD').then((bars) => bars[0].close, () => null);
    if (rate) await store.set('usdvnd', rate);
    return rate ?? (await store.get('usdvnd')) ?? null;
  },

  async add({ market: id, symbol }) {
    const market = await enabled(id);
    const ticker = String(symbol).trim().toUpperCase();
    if (!market || !market.symbol.test(ticker)) throw new SourceError('invalid-symbol');
    const key = keyOf(market.id, ticker);
    const watchlist = await locked(() => store.get('watchlist')); // after any pending removal
    if (watchlist.some((w) => w.symbol === key)) throw new SourceError('duplicate');
    if (watchlist.filter((w) => marketOf(w.symbol) === market).length >= MAX_TICKERS) throw new SourceError('full');
    const quote = await fetchQuote(key); // rejects unknown tickers: nothing is stored
    const { exchange } = await market.sources[0].info(ticker).catch((e) => {
      if (market.id === 'us') throw e; // rejects listings outside the US
      return { exchange: 'unknown' };
    });
    const item = { symbol: key, exchange, addedAt: Date.now(), status: 'active' };
    await locked(async () => {
      const current = await store.get('watchlist'); // may have changed during the downloads
      if (current.some((w) => w.symbol === key)) throw new SourceError('duplicate');
      if (current.filter((w) => marketOf(w.symbol) === market).length >= MAX_TICKERS) throw new SourceError('full');
      await store.set('watchlist', [...current, item]);
      await store.set('quotes', { ...(await store.get('quotes')), [key]: quote });
    });
    historyLocked(() => updateHistory(key)).catch(() => {}); // backfill in the background
    return item;
  },

  // `cached` answers from storage at once; without it, old quotes are downloaded first.
  async list({ market: id, cached }) {
    const market = await enabled(id);
    if (!market) return [];
    const quotes = await store.get('quotes');
    const maxAge = refreshMs(market);
    const due = (await listOf(market))
      .filter((w) => !quotes[w.symbol]?.monthDates || (market.isOpen() && Date.now() - quotes[w.symbol].fetchedAt > maxAge))
      .map((w) => w.symbol);
    if (due.length && !cached) await refresh(due);
    const fresh = await store.get('quotes');
    const alerts = await store.get('alerts');
    const [trades, holdings] = [await store.get('trades'), await store.get('holdings')];
    const items = await listOf(market);
    // A holiday leaves every ticker on the same date, so only one behind the others is flagged.
    // shortcut: two tickers suspended on the same day hide each other until a third trades; it covers years the holiday calendar lacks.
    const dates = items.map((w) => fresh[w.symbol]?.barDate).filter(Boolean);
    const newest = dates.sort().at(-1);
    const behind = (date) => dates.length < 2 || date < newest;
    return items.map((w) => ({
      ...w,
      alert: alerts[w.symbol] ?? null,
      trades: tradesOf(trades[w.symbol], holdings[w.symbol]),
      quote: fresh[w.symbol] ?? null,
      noRecentTrade: Boolean(fresh[w.symbol]) && behind(fresh[w.symbol].barDate) && market.noRecentTrade(fresh[w.symbol].barDate),
      stale: w.status !== 'active' ||
        (market.isOpen() && Date.now() - (fresh[w.symbol]?.fetchedAt ?? 0) > 3 * maxAge),
    }));
  },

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
    const market = marketOf(symbol);
    return suggest(rows, market.lastComplete(), market.season);
  },

  // Suggestions for every ticker of one market, strongest evidence first.
  async overview({ market: id }) {
    const market = await enabled(id);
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
      alerts: await store.get('alerts'),
      // Old-style holdings are written out as trades, so a backup has one shape.
      trades: {
        ...Object.fromEntries(Object.entries(await store.get('holdings')).map(([k, h]) => [k, tradesOf(undefined, h)])),
        ...(await store.get('trades')),
      },
      prices: await store.allPrices(),
      events: await store.allEvents(),
    }));
  },

  async eraseAll() {
    await historyLocked(() => locked(() => store.eraseAll()));
    await syncAlerts();
  },
};

const errorKind = (e) => e.kind ?? (e.name === 'QuotaExceededError' ? 'storage-full' : 'unknown');

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  const type = message?.type;
  const slow = Object.hasOwn(historyHandlers, type);
  if (sender.id !== chrome.runtime.id || (!slow && !Object.hasOwn(handlers, type))) return false;
  const run = slow ? historyHandlers[type](message) : locked(() => handlers[type](message));
  run.then(
    (data) => {
      if (type === 'setAlert') checkAlerts(); // answer at once if the price is already in range
      sendResponse({ ok: true, data });
    },
    (error) => sendResponse({ ok: false, error: errorKind(error) }),
  );
  return true;
});

const schedule = () => chrome.alarms.create('refresh', { periodInMinutes: store.REFRESH_MINUTES });

chrome.runtime.onInstalled.addListener(schedule);
// Whoever saved a key before US stocks started hidden keeps seeing them.
chrome.runtime.onInstalled.addListener(async () => {
  const { tiingoKey, hiddenSections } = await chrome.storage.local.get(['tiingoKey', 'hiddenSections']);
  if (tiingoKey && !hiddenSections) await store.set('hiddenSections', []);
});
chrome.runtime.onStartup.addListener(schedule);
chrome.runtime.onStartup.addListener(syncAlerts);
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === 'refresh') scheduledRefresh();
  if (alarm.name === 'alerts') checkAlerts();
});
// A key saved by an earlier version is still plain text.
locked(async () => {
  const { tiingoKey } = await chrome.storage.local.get('tiingoKey');
  if (typeof tiingoKey === 'string') await chrome.storage.local.set({ tiingoKey: await seal(tiingoKey) });
}).catch(() => {});
// Disabling and enabling the extension drops the timers without firing either event above.
chrome.alarms.get('refresh').then((alarm) => alarm || schedule());
syncAlerts();
