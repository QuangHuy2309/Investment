// Exchange rates and world gold/silver from fawazahmed0/exchange-api (CC0, no key). One reference rate a day.
import { SourceError, fetchJson } from './common.js';

export const id = 'fxrates';
const url = (date) => `https://cdn.jsdelivr.net/npm/@fawazahmed0/currency-api@${date}/v1/currencies/vnd.min.json`;
// Vietnam quotes metals per luong (37.5 g), the file per troy ounce.
const UNITS = { XAU: 37.5 / 31.1034768, XAG: 37.5 / 31.1034768 };
const HOUR = 3_600_000;

// One file holds every currency against VND. A past day never changes; "latest" is kept for an hour.
const files = new Map();
function file(date) {
  const cached = files.get(date);
  if (cached && (date !== 'latest' || Date.now() - cached.at < HOUR)) return cached.body;
  const body = fetchJson(url(date));
  files.set(date, { at: Date.now(), body });
  body.catch(() => files.delete(date));
  return body;
}

function bar(symbol, body) {
  if (!body?.vnd || !/^\d{4}-\d{2}-\d{2}$/.test(body.date)) throw new SourceError('bad-payload');
  const rate = body.vnd[symbol.toLowerCase()];
  if (rate === undefined) throw new SourceError('unknown-symbol');
  const close = (UNITS[symbol] ?? 1) / rate;
  if (!(close > 0) || !Number.isFinite(close)) throw new SourceError('bad-payload');
  return { time: Date.parse(body.date) / 1000, date: body.date, open: close, high: close, low: close, close, volume: 0 };
}

const check = (symbol) => {
  if (!/^[A-Z]{3}$/.test(symbol) || symbol === 'VND') throw new SourceError('unknown-symbol');
};

// At most the last month: every day is a separate file.
export async function daily(symbol, from, to) {
  check(symbol);
  const dates = [];
  for (let t = Math.max(from, to - 30 * 86400); t <= to; t += 86400) dates.push(new Date(t * 1000).toISOString().slice(0, 10));
  // A day not yet published is simply absent.
  const found = await Promise.allSettled([...dates.map(file), file('latest')]);
  const bodies = found.filter((r) => r.status === 'fulfilled').map((r) => r.value);
  if (!bodies.length) throw found.at(-1).reason;
  const byDate = new Map(bodies.map((body) => [body.date, bar(symbol, body)]));
  return [...byDate.values()].sort((a, b) => a.time - b.time);
}

// The newest rate, stamped now so that price alerts treat it as current.
export async function intraday(symbol) {
  check(symbol);
  return [{ ...bar(symbol, await file('latest')), time: Math.floor(Date.now() / 1000) }];
}

export async function info() {
  return { exchange: 'unknown' };
}
