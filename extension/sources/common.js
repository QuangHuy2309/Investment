export class SourceError extends Error {
  constructor(kind, message = kind) {
    super(message);
    this.kind = kind; // "unknown-symbol" | "network" | "bad-payload"
  }
}

export const isSymbol = (s) => /^[A-Z0-9]{3}$/.test(s);

export async function fetchJson(url) {
  let res;
  try {
    res = await fetch(url, { credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(15000) });
  } catch (e) {
    throw new SourceError('network', e.message);
  }
  if (!res.ok) throw new SourceError(res.status === 400 ? 'unknown-symbol' : 'network', `HTTP ${res.status}`);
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
