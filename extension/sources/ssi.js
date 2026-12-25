import { SourceError, fetchJson, isSymbol, toBars } from './common.js';

export const id = 'ssi';

function check(symbol) {
  if (!isSymbol(symbol)) throw new SourceError('unknown-symbol');
}

async function history(symbol, resolution, from, to) {
  check(symbol);
  const body = await fetchJson(
    `https://iboard-api.ssi.com.vn/statistics/charts/history?symbol=${symbol}&resolution=${resolution}&from=${from}&to=${to}`);
  if (body?.code !== 'SUCCESS') throw new SourceError('bad-payload');
  return toBars(body.data);
}

export async function daily(symbol, from, to) {
  const bars = await history(symbol, '1D', from, to);
  if (!bars.length && !bars.dropped) throw new SourceError('unknown-symbol');
  return bars;
}

export const intraday = (symbol, from, to) => history(symbol, '1', from, to);

export async function info(symbol) {
  check(symbol);
  const body = await fetchJson(`https://iboard-query.ssi.com.vn/stock/${symbol}`);
  if (body?.code !== 'SUCCESS') throw new SourceError('bad-payload');
  if (!body.data) throw new SourceError('unknown-symbol');
  const exchange = String(body.data.exchange).toUpperCase();
  return { exchange: ['HOSE', 'HNX', 'UPCOM'].includes(exchange) ? exchange : 'unknown' };
}
