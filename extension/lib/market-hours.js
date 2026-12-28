// Vietnam is UTC+7 all year.
// Weekdays HOSE and HNX are closed. Confirmed: the exchanges' 2026 notices (checked against real bars) and fixed days.
const CLOSED = new Set([
  '2026-01-01', '2026-01-02', '2026-02-16', '2026-02-17', '2026-02-18', '2026-02-19', '2026-02-20', '2026-04-27',
  '2026-04-30', '2026-05-01', '2026-08-31', '2026-09-01', '2026-09-02', '2026-11-24', '2027-01-01',
]);
// shortcut: not announced by the exchange yet. They only silence "no recent trade", so a wrong guess never stops
// prices or alerts. Move to CLOSED, and add the next year, when the exchange publishes its notice.
const EXPECTED = new Set([
  '2027-02-04', '2027-02-05', '2027-02-08', '2027-02-09', '2027-02-10', '2027-04-16', '2027-04-30', '2027-05-03',
  '2027-09-02', '2027-09-03', '2027-11-24',
]);

export function isMarketOpen(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  const weekday = vn.getUTCDay();
  const minute = vn.getUTCHours() * 60 + vn.getUTCMinutes();
  const inSession = (from, to) => minute >= from && minute <= to;
  return weekday > 0 && weekday < 6 && !CLOSED.has(vn.toISOString().slice(0, 10)) && (inSession(540, 690) || inSession(780, 900));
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
    const day = new Date(t);
    const date = day.toISOString().slice(0, 10);
    if (![0, 6].includes(day.getUTCDay()) && !CLOSED.has(date) && !EXPECTED.has(date)) missed++;
  }
  return missed >= 1;
}
