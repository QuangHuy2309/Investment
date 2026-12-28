// Vietnam SJC gold bars from vang.today (free, no key, no published terms: private build only). VND per luong.
import { SourceError, fetchJson } from './common.js';

export const id = 'vangtoday';
// Our code -> theirs.
const TYPES = { SJC: 'SJL1L10' };
export const CODES = Object.keys(TYPES);

// The site updates every 5 minutes; alerts ask every 30 seconds.
let cache = { at: 0 };
async function history(symbol) {
  const type = TYPES[symbol];
  if (!type) throw new SourceError('unknown-symbol');
  if (Date.now() - cache.at >= 300_000) {
    cache = { at: Date.now(), body: fetchJson(`https://vang.today/api/prices?type=${type}&days=30`) };
    cache.body.catch(() => { cache = { at: 0 }; });
  }
  const body = await cache.body;
  if (!Array.isArray(body?.history)) throw new SourceError('bad-payload');
  const bars = body.history.map((day) => {
    // `sell` is what a buyer pays; `bid` is what the dealer pays for gold sold back.
    const close = Number(day.prices?.[type]?.sell);
    const bid = Number(day.prices?.[type]?.buy);
    const time = Date.parse(day.date) / 1000;
    if (![close, bid].every((n) => n > 0 && Number.isFinite(n)) || !/^\d{4}-\d{2}-\d{2}$/.test(day.date) || !Number.isFinite(time)) throw new SourceError('bad-payload');
    return { time, date: day.date, open: close, high: close, low: close, close, bid, volume: 0 };
  });
  if (!bars.length) throw new SourceError('bad-payload');
  return bars.sort((a, b) => a.time - b.time);
}

export async function daily(symbol, from, to) {
  return (await history(symbol)).filter((b) => b.time >= from - 86400 && b.time <= to);
}

// Stamped now, like the other daily-rate source, so that price alerts treat it as current.
export async function intraday(symbol) {
  return [{ ...(await history(symbol)).at(-1), time: Math.floor(Date.now() / 1000) }];
}

export async function info() {
  return { exchange: 'unknown' };
}
