// Price alerts: fire once when a live price enters the range, re-arm when it leaves.

// An older trade is not "real time": it never raises an alert.
export const MAX_AGE_MS = 10 * 60_000;

// Either side may be empty ("at least" or "at most"), not both.
export function parseRange(low, high) {
  const side = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const range = { low: side(low), high: side(high) };
  if (range.low === null && range.high === null) return null;
  for (const v of [range.low, range.high]) if (v !== null && !(Number.isFinite(v) && v > 0)) return undefined;
  if (range.low !== null && range.high !== null && range.low > range.high) return undefined;
  return range;
}

export const inRange = ({ low, high }, price) => (low === null || price >= low) && (high === null || price <= high);

export function evaluate(alert, price, priceAt, now = Date.now()) {
  const live = now - priceAt <= MAX_AGE_MS;
  if (!live) return { alert: { ...alert, checkedAt: now, live }, fire: false };
  const inside = inRange(alert, price);
  return { alert: { ...alert, checkedAt: now, live, price, priceAt, inside }, fire: inside && !alert.inside };
}
