// Vietnam is UTC+7 all year. Holidays are not listed: a closed day simply has no new bars.
export function isMarketOpen(now = new Date()) {
  const vn = new Date(now.getTime() + 7 * 3600_000);
  const weekday = vn.getUTCDay();
  const minute = vn.getUTCHours() * 60 + vn.getUTCMinutes();
  const inSession = (from, to) => minute >= from && minute <= to;
  return weekday > 0 && weekday < 6 && (inSession(540, 690) || inSession(780, 900));
}
