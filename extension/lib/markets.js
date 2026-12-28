// One entry per market. Instrument keys: "FPT" (Vietnam, as before), "US:AAPL", "CRYPTO:BTC".
import * as ssi from '../sources/ssi.js';
import * as dnse from '../sources/dnse.js';
import * as tiingo from '../sources/tiingo.js';
import * as coinmetrics from '../sources/coinmetrics.js';
import * as fxrates from '../sources/fxrates.js';
import * as vangtoday from '../sources/vangtoday.js';
import * as worldbank from '../sources/worldbank.js';
import { isMarketOpen, lastCompleteDate, noRecentTrade } from './market-hours.js';
import { LARGEST, POPULAR } from '../ui/tickers.js';

const DAY_MS = 86_400_000;
const since = (date, now) => Math.floor(now.getTime() / DAY_MS) - Date.parse(date) / DAY_MS;

// New York wall clock as a UTC date, so daylight saving is handled by the platform.
const newYork = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/New_York', hourCycle: 'h23',
  year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
});
function nyTime(now) {
  const p = Object.fromEntries(newYork.formatToParts(now).map((x) => [x.type, x.value]));
  return new Date(Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute));
}
const minuteOfDay = (d) => d.getUTCHours() * 60 + d.getUTCMinutes();
const isWeekday = (d) => d.getUTCDay() > 0 && d.getUTCDay() < 6;
const isoDay = (d) => d.toISOString().slice(0, 10);

export const MARKETS = {
  vn: {
    id: 'vn', sources: [ssi, dnse], symbol: /^[A-Z0-9]{3}$/, epoch: Date.UTC(2000, 0, 1) / 1000,
    monthBars: 22, minRefresh: 0, popular: POPULAR.vn, largest: LARGEST.vn,
    isOpen: isMarketOpen, lastComplete: lastCompleteDate, noRecentTrade,
  },
  us: {
    id: 'us', sources: [tiingo], symbol: /^[A-Z]{1,5}(-[A-Z])?$/, epoch: Date.UTC(1990, 0, 1) / 1000,
    // shortcut: fixed hourly refresh for the free plan's 50 requests/hour (about 15 symbols while alerts are on); batch quotes if lists grow.
    monthBars: 22, minRefresh: 60, popular: POPULAR.us, largest: LARGEST.us,
    isOpen(now = new Date()) {
      const ny = nyTime(now);
      return isWeekday(ny) && minuteOfDay(ny) >= 570 && minuteOfDay(ny) <= 960;
    },
    // The end-of-day bar is published in the early evening.
    lastComplete(now = new Date()) {
      const ny = nyTime(now);
      return isoDay(new Date(ny.getTime() - (minuteOfDay(ny) >= 1080 ? 0 : DAY_MS)));
    },
    noRecentTrade(barDate, now = new Date()) {
      const today = Date.parse(isoDay(nyTime(now)));
      let missed = 0;
      for (let t = Date.parse(barDate) + DAY_MS; t < today; t += DAY_MS) if (isWeekday(new Date(t))) missed++;
      return missed >= 2; // one missed weekday can be a market holiday
    },
  },
  crypto: {
    id: 'crypto', sources: [coinmetrics], symbol: /^[A-Z0-9]{2,10}$/, epoch: Date.UTC(2010, 0, 1) / 1000,
    monthBars: 30, minRefresh: 0, popular: POPULAR.crypto, largest: LARGEST.crypto,
    isOpen: () => true, alwaysOpen: true,
    lastComplete: (now = new Date()) => isoDay(new Date(now.getTime() - DAY_MS)),
    noRecentTrade: (barDate, now = new Date()) => since(barDate, now) > 2,
  },
  // Currencies and metals priced in VND. `daily`: a rate has no trade time. `noHistory`: no suggestions.
  fx: {
    id: 'fx', sources: [vangtoday, fxrates], symbol: /^(?!VND)[A-Z]{3}$/, epoch: 0, daily: true, noHistory: true,
    monthBars: 30, minRefresh: 60, popular: POPULAR.fx, largest: LARGEST.fx,
    isOpen: () => true,
    lastComplete: (now = new Date()) => isoDay(new Date(now.getTime() - DAY_MS)),
    noRecentTrade: (barDate, now = new Date()) => since(barDate, now) > 3,
  },
  // Monthly averages: one row per month, published early in the next month.
  commodity: {
    id: 'commodity', sources: [worldbank], symbol: /^[A-Z][A-Z_]{2,15}$/, epoch: Date.UTC(1960, 0, 1) / 1000,
    daily: true, monthly: true, alwaysOpen: true,
    monthBars: 12, quoteDays: 400, minRefresh: 1440, deadDays: 100, alertEveryMs: 6 * 3600_000,
    // Sizes the suggestion reads in rows: months here, sessions elsewhere.
    season: { zoneRows: 12, trendRows: 10 },
    popular: POPULAR.commodity, largest: LARGEST.commodity,
    isOpen: () => true,
    lastComplete: (now = new Date()) => isoDay(new Date(now.getTime() - DAY_MS)),
    noRecentTrade: (barDate, now = new Date()) => since(barDate, now) > 75,
  },
};

const PREFIX = { US: 'us', CRYPTO: 'crypto', FX: 'fx', COMMODITY: 'commodity' };
// Own keys only: an imported symbol such as "constructor:X" must not reach Object's properties.
export const marketOf = (key) => {
  const prefix = String(key).split(':')[0];
  return MARKETS[Object.hasOwn(PREFIX, prefix) ? PREFIX[prefix] : 'vn'];
};
export const tickerOf = (key) => String(key).split(':').pop();
export const keyOf = (market, ticker) => (market === 'vn' ? ticker : `${market.toUpperCase()}:${ticker}`);
