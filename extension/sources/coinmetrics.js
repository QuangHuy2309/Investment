// Coin Metrics community data, CC BY-NC 4.0 (free, non-commercial, attribution required).
import { SourceError, fetchJson } from './common.js';

export const id = 'coinmetrics';
const BASE = 'https://community-api.coinmetrics.io/v4/timeseries/asset-metrics';

async function metric(symbol, name, query) {
  if (!/^[A-Z0-9]{2,10}$/.test(symbol)) throw new SourceError('unknown-symbol');
  const body = await fetchJson(`${BASE}?assets=${symbol.toLowerCase()}&metrics=${name}&${query}`);
  if (!Array.isArray(body?.data)) throw new SourceError('bad-payload');
  return body.data.filter((row) => row[name] !== undefined).map((row) => {
    const close = Number(row[name]);
    const time = Math.floor(Date.parse(row.time) / 1000);
    if (!(close > 0) || !Number.isFinite(close) || !Number.isFinite(time)) throw new SourceError('bad-payload');
    // One reference price per period: there is no open, high, low or exchange volume.
    return { time, date: row.time.slice(0, 10), open: close, high: close, low: close, close, volume: 0 };
  });
}

export async function daily(symbol, from, to) {
  const iso = (sec) => new Date(sec * 1000).toISOString().slice(0, 10);
  const bars = await metric(symbol, 'PriceUSD', `frequency=1d&page_size=10000&paging_from=start&start_time=${iso(from)}&end_time=${iso(to)}`);
  if (!bars.length) throw new SourceError('unknown-symbol');
  return bars;
}

export const intraday = (symbol) => metric(symbol, 'ReferenceRateUSD', 'frequency=1m&page_size=1&paging_from=end');

export async function info() {
  return { exchange: 'unknown' };
}
