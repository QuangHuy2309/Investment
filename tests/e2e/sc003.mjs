// SC-003 audit: stored closes against HOSE's official end-of-day statistics
// (hsx.vn, column "Giá đóng cửa", thousand VND, read on 2026-12-25). Usage: node tests/e2e/sc003.mjs
import { daily } from '../../extension/sources/ssi.js';

const T = 'FPT HPG MWG VCB VNM ACB BID CTG GAS GVR MBB MSN PLX SAB SSI STB TCB VHM VIC VJC'.split(' ');
const HOSE = {
  '2026-12-24': [45.5, 18.3, 64.2, 44.05, 53.9, 18.35, 23.05, 27.8, 68, 25.15, 17.2, 60.5, 25.7, 44.3, 17, 66, 18.75, 50, 236, 139.5],
  '2026-12-23': [47.35, 18.9, 67.5, 45, 54.5, 18.9, 23.15, 28.5, 71.7, 26.5, 17.6, 63.1, 27.1, 45.3, 17.8, 66.8, 19.15, 51.7, 240.2, 136.6],
  '2026-12-21': [47.05, 19.35, 67.3, 45.3, 53.7, 19.25, 24.1, 28.8, 69.6, 27.35, 17.35, 63, 28.2, 43.4, 17.9, 67.5, 19.45, 53.4, 243.5, 137.5],
  '2026-12-15': [48.7, 20.05, 70.4, 47.5, 54.7, 19.9, 24.8, 29.75, 70.6, 28.1, 18.35, 66.5, 29.25, 43.55, 18.5, 69.7, 21, 58, 241, 140],
  '2026-12-08': [47.85, 19.7, 69.1, 47.7, 54.9, 20, 24.5, 29.75, 72.9, 29.2, 18.45, 67, 29.9, 44.1, 18.05, 70.5, 20.85, 52, 238.5, 132.3],
  '2026-12-01': [45.6, 20.3, 69.3, 50.3, 54, 19.8, 30.2, 30.3, 72, 29.1, 18.7, 69.5, 30.4, 44.5, 19.25, 71.4, 21.6, 59, 237, 135],
  '2026-11-16': [49.4, 21.05, 72.8, 53.2, 53.6, 20.45, 31.65, 31.2, 72.7, 28.8, 19, 71.5, 32.75, 42.6, 19.85, 71.2, 21.3, 62.5, 248, 138.5],
  '2026-11-02': [50.2, 20.4, 72.4, 53.6, 56, 20.3, 32, 29.75, 77, 29.1, 18.75, 69.4, 33, 41.7, 18.85, 65.1, 21.4, 62, 242, 132.3],
  '2026-10-15': [58, 20.75, 72.8, 56.5, 57.2, 20.6, 33.2, 29.8, 76.2, 30.9, 19.9, 70.4, 35.55, 43, 19.25, 62.8, 32.9, 58.9, 218, 127.3],
  '2026-09-15': [72.7, 21.2, 71.2, 60, 59.7, 22.1, 36.8, 30.55, 91.4, 30.95, 20, 67.4, 37.35, 44.55, 20.65, 76, 32.2, 71.4, 241.3, 124.4],
  '2026-06-15': [73.6, 24.35, 79.4, 61.6, 59.7, 22.75, 41.6, 33.7, 82.6, 35.3, 25.2, 72.2, 38.5, 48.5, 27.05, 71.8, 31.7, 136.1, 192.6, 183.7],
  '2026-03-16': [78.2, 26.75, 80.6, 58.8, 61.8, 23.45, 40.3, 34.15, 87.9, 33.05, 26.1, 73.5, 46.7, 44.5, 28.4, 66.6, 30.2, 100, 144.7, 154],
  '2025-12-15': [93.8, 26.25, 77.7, 56.8, 62, 23.55, 37, 49.7, 62.1, 25.6, 23.75, 73.5, 33.9, 50.5, 28.4, 46.8, 32, 92.5, 142.9, 186],
};

const now = Math.floor(Date.now() / 1000);
let total = 0;
let matched = 0;
let unexplained = 0;
for (const [i, symbol] of T.entries()) {
  const bars = new Map((await daily(symbol, Date.UTC(2025, 11, 1) / 1000, now)).map((b) => [b.date, b.close]));
  const result = Object.keys(HOSE).sort().map((date) => {
    const got = bars.get(date);
    return { date, official: HOSE[date][i], got, ok: got !== undefined && Math.abs(got - HOSE[date][i]) <= 0.011 };
  });
  total += result.length;
  matched += result.filter((r) => r.ok).length;
  // An adjustment only changes days before the event, so every match must come after every difference.
  const lastBad = result.findLastIndex((r) => !r.ok);
  const firstGood = result.findIndex((r) => r.ok);
  const contiguous = firstGood === -1 || lastBad < firstGood;
  if (!contiguous) unexplained++;
  if (lastBad >= 0) console.log(symbol, `${result.filter((r) => !r.ok).length} differ, last on ${result[lastBad].date}`, contiguous ? '(all older than every match)' : 'NOT CONTIGUOUS');
}
console.log(`${matched}/${total} match; tickers with differences not explained by adjustment: ${unexplained}`);
