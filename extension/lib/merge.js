// The absolute allowance covers rounding of quoted prices; below 1 unit only the relative one is meaningful.
export const sameClose = (a, b) => Math.abs(a - b) <= Math.max(0.001 * a, a < 1 ? 0 : 0.011) + 1e-9;

// Sources rewrite past prices after splits and dividends: report the first stored day that changed.
export function findAdjustment(existing, fetched) {
  const stored = new Map(existing.map((r) => [r.date, r.close]));
  const changed = fetched.find((b) => stored.has(b.date) && !sameClose(stored.get(b.date), b.close));
  return changed ? { firstChangedDate: changed.date, oldClose: stored.get(changed.date), newClose: changed.close } : null;
}

// Stored rows older than a full re-download, moved to its price basis. null: the download cannot be trusted
// to replace the series (empty, ends early, misses the changed day or has holes).
export function olderRows(existing, fetched, changedDate) {
  const got = new Set(fetched.map((b) => b.date));
  if (!got.has(changedDate) || fetched.at(-1).date < existing.at(-1).date) return null;
  const covered = existing.filter((r) => r.date >= fetched[0].date);
  if (covered.filter((r) => got.has(r.date)).length < covered.length * 0.95) return null;
  const stored = new Map(existing.map((r) => [r.date, r.close]));
  const anchor = fetched.find((b) => stored.has(b.date));
  const k = anchor.close / stored.get(anchor.date);
  return existing.filter((r) => r.date < fetched[0].date)
    .map((r) => ({ ...r, open: r.open * k, high: r.high * k, low: r.low * k, close: r.close * k, check: 'unchecked' }));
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
