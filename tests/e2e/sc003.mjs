// SC-003 audit: stored closes against HOSE's end-of-day statistics, on sessions from each ticker's last
// ex-rights date. hose-closes.json holds [ceiling, floor, close] per ticker (thousand VND), read from
// hsx.vn on 2026-12-25. Usage: node tests/e2e/sc003.mjs
import { readFileSync } from 'node:fs';
import { daily } from '../../extension/sources/ssi.js';

const { tickers, days } = JSON.parse(readFileSync(new URL('./hose-closes.json', import.meta.url), 'utf8'));
const dates = Object.keys(days).sort();
const now = Math.floor(Date.now() / 1000);
let total = 0;
let matched = 0;
const gaps = new Set();

for (const [i, symbol] of tickers.entries()) {
  const bars = new Map((await daily(symbol, Date.parse(dates[0]) / 1000, now)).map((b) => [b.date, b.close]));
  for (const date of bars.keys()) if (date >= dates[0] && date <= dates.at(-1) && !days[date]) gaps.add(date);
  // The exchange marks an ex-rights date itself: the day's price band is centred on a reference price
  // that is not the previous close. Stored prices play no part in choosing the window.
  let start = 0;
  for (let d = 1; d < dates.length; d++) {
    const [ceiling, floor] = days[dates[d]][i];
    const previous = days[dates[d - 1]][i][2];
    if (Math.abs((ceiling + floor) / 2 - previous) > Math.max(0.06, previous * 0.002)) start = d;
  }
  const window = dates.slice(start);
  const bad = window.filter((date) => !(Math.abs(bars.get(date) - days[date][i][2]) <= 0.011));
  total += window.length;
  matched += window.length - bad.length;
  console.log(symbol, `from ${window[0]}: ${window.length - bad.length}/${window.length}`,
    bad.slice(0, 3).map((date) => `${date} official ${days[date][i][2]} stored ${bars.get(date)}`).join('; '));
}
const share = matched / total;
console.log(`sessions missing from the exchange file: ${[...gaps].sort().join(' ') || 'none'}`);
console.log(`${matched}/${total} = ${(share * 100).toFixed(2)}% -> ${share >= 0.999 && !gaps.size ? 'PASS' : 'FAIL'}`);
