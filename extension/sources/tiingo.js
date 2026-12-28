// US shares through the user's own Tiingo key. The key travels only in the Authorization header.
import { SourceError, fetchJson } from './common.js';
import { open } from '../lib/secret.js';

export const id = 'tiingo';
const BASE = 'https://api.tiingo.com';
const EXCHANGES = ['NYSE', 'NASDAQ', 'NYSE ARCA', 'NYSE MKT', 'NYSE AMERICAN', 'AMEX', 'BATS'];

async function request(symbol, path) {
  if (!/^[A-Z]{1,5}(-[A-Z])?$/.test(symbol)) throw new SourceError('unknown-symbol');
  const tiingoKey = await open((await chrome.storage.local.get('tiingoKey')).tiingoKey);
  if (!tiingoKey) throw new SourceError('no-key');
  return fetchJson(`${BASE}${path}`, { headers: { Authorization: `Token ${tiingoKey}` } });
}

const iso = (sec) => new Date(sec * 1000).toISOString().slice(0, 10);

export async function daily(symbol, from, to) {
  const body = await request(symbol, `/tiingo/daily/${symbol}/prices?startDate=${iso(from)}&endDate=${iso(to)}`);
  if (!Array.isArray(body)) throw new SourceError('bad-payload');
  // Split and dividend adjusted, like the Vietnamese series.
  return body.map((row) => {
    const date = String(row.date).slice(0, 10);
    const [open, high, low, close, volume] = ['adjOpen', 'adjHigh', 'adjLow', 'adjClose', 'adjVolume'].map((k) => Number(row[k]));
    const time = Math.floor(Date.parse(date) / 1000);
    if (![time, open, high, low, close, volume].every(Number.isFinite) || Math.min(open, high, low, close) <= 0 || volume < 0) throw new SourceError('bad-payload');
    return { time, date, open, high, low, close, volume };
  });
}

export async function intraday(symbol) {
  const body = await request(symbol, `/iex/${symbol}`);
  const quote = Array.isArray(body) ? body[0] : null;
  const close = Number(quote?.tngoLast);
  const time = Math.floor(Date.parse(quote?.timestamp) / 1000);
  if (!(close > 0) || !Number.isFinite(close) || !Number.isFinite(time)) return [];
  // The timestamp carries New York time, so its first ten characters are the trading day.
  return [{ time, date: String(quote.timestamp).slice(0, 10), close }];
}

export async function info(symbol) {
  const body = await request(symbol, `/tiingo/daily/${symbol}`);
  const exchange = String(body?.exchangeCode ?? '').toUpperCase();
  if (!EXCHANGES.includes(exchange)) throw new SourceError('unknown-symbol');
  return { exchange };
}
