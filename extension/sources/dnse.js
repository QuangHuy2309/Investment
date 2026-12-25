import { SourceError, fetchJson, isSymbol, toBars } from './common.js';

export const id = 'dnse';

async function history(symbol, resolution, from, to) {
  if (!isSymbol(symbol)) throw new SourceError('unknown-symbol');
  return toBars(await fetchJson(
    `https://services.entrade.com.vn/chart-api/v2/ohlcs/stock?symbol=${symbol}&resolution=${resolution}&from=${from}&to=${to}`));
}

export const daily = (symbol, from, to) => history(symbol, '1D', from, to);
export const intraday = (symbol, from, to) => history(symbol, '1', from, to);
