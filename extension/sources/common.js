export class SourceError extends Error {
  constructor(kind, message = kind) {
    super(message);
    this.kind = kind; // "unknown-symbol" | "network" | "bad-payload" | "no-key" | "bad-key" | "rate-limit"
  }
}

export const isSymbol = (s) => /^[A-Z0-9]{3}$/.test(s);

export async function request(url, { headers } = {}) {
  let res;
  try {
    res = await fetch(url, { headers, credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new SourceError('network', e.message);
  }
  const KINDS = { 400: 'unknown-symbol', 401: 'bad-key', 403: headers ? 'bad-key' : 'network', 404: 'unknown-symbol', 429: 'rate-limit' };
  if (!res.ok) throw new SourceError(KINDS[res.status] ?? 'network', `HTTP ${res.status}`);
  return res;
}

export async function fetchJson(url, options) {
  const res = await request(url, options);
  try {
    return await res.json();
  } catch {
    throw new SourceError('bad-payload');
  }
}

export const vnDate = (sec) => new Date((sec + 7 * 3600) * 1000).toISOString().slice(0, 10);

// {t,o,h,l,c,v} arrays -> bars. Invalid bars are dropped and counted in `.dropped`.
export function toBars(data) {
  const keys = ['t', 'o', 'h', 'l', 'c', 'v'];
  if (!keys.every((k) => Array.isArray(data?.[k]) && data[k].length === data.t.length)) {
    throw new SourceError('bad-payload');
  }
  const limit = Date.now() / 1000 + 86400;
  const bars = [];
  bars.dropped = 0;
  data.t.forEach((_, i) => {
    const [time, open, high, low, close, volume] = keys.map((k) => Number(data[k][i]));
    if (![time, open, high, low, close, volume].every(Number.isFinite)) throw new SourceError('bad-payload');
    const ok = open > 0 && low > 0 && close > 0 && low <= Math.min(open, close) &&
      high >= Math.max(open, close) && volume >= 0 && time <= limit;
    if (ok) bars.push({ time, date: vnDate(time), open, high, low, close, volume });
    else bars.dropped++;
  });
  return bars.sort((a, b) => a.time - b.time);
}
