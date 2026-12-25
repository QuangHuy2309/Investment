// The absolute allowance covers rounding of quoted prices; below 1 unit only the relative one is meaningful.
export const sameClose = (a, b) => Math.abs(a - b) <= Math.max(0.001 * a, a < 1 ? 0 : 0.011) + 1e-9;

// Sources rewrite past prices after splits and dividends: report the first stored day that changed.
export function findAdjustment(existing, fetched) {
  const stored = new Map(existing.map((r) => [r.date, r.close]));
  const changed = fetched.find((b) => stored.has(b.date) && !sameClose(stored.get(b.date), b.close));
  return changed ? { firstChangedDate: changed.date, oldClose: stored.get(changed.date), newClose: changed.close } : null;
}

// Returns only the rows to write: new days, plus stored days that can now be cross-checked.
export function mergeBars(existing, fetched, other, { symbol, source, fetchedAt }) {
  const stored = new Set(existing.map((r) => r.date));
  const second = new Map(other.map((b) => [b.date, b.close]));
  const check = (date, close) =>
    !second.has(date) ? 'unchecked' : sameClose(close, second.get(date)) ? 'matched' : 'mismatch';
  const repaired = existing
    .filter((r) => r.check === 'unchecked' && second.has(r.date))
    .map((r) => ({ ...r, check: check(r.date, r.close) }));
  const added = fetched.filter((b) => !stored.has(b.date)).map(({ date, open, high, low, close, volume }) =>
    ({ symbol, date, open, high, low, close, volume, source, fetchedAt, check: check(date, close) }));
  return [...repaired, ...added];
}
