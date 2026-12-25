// Vietnam is UTC+7 all year. Holidays are not listed: a closed day simply has no new bars.
export function isMarketOpen(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  const weekday = vn.getUTCDay();
  const minute = vn.getUTCHours() * 60 + vn.getUTCMinutes();
  const inSession = (from, to) => minute >= from && minute <= to;
  return weekday > 0 && weekday < 6 && (inSession(540, 690) || inSession(780, 900));
}

const DAY_MS = 86_400_000;
const vnDay = (now) => new Date(now.getTime() + 7 * 3600_000);

// Newest date whose daily bar is final (after 15:15 the current day counts).
export function lastCompleteDate(now = new Date()) {
  const vn = vnDay(now);
  const closed = vn.getUTCHours() * 60 + vn.getUTCMinutes() >= 915;
  return new Date(vn.getTime() - (closed ? 0 : DAY_MS)).toISOString().slice(0, 10);
}

// True when at least one whole weekday has passed without a trade after `barDate`.
export function noRecentTrade(barDate, now = new Date()) {
  const today = vnDay(now).toISOString().slice(0, 10);
  let missed = 0;
  for (let t = Date.parse(barDate) + DAY_MS; t < Date.parse(today); t += DAY_MS) {
    if (![0, 6].includes(new Date(t).getUTCDay())) missed++;
  }
  return missed >= 1;
}
