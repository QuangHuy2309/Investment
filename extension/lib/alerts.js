// Price alerts: fire once when a live price enters the range, re-arm when it leaves.

// An older trade is not "real time": it never raises an alert.
export const MAX_AGE_MS = 10 * 60_000;

// Any part may be empty, not all. `move` is a percent change from the previous close, up or down.
export function parseRange(low, high, move) {
  const side = (v) => (v === null || v === undefined || v === '' ? null : Number(v));
  const range = { low: side(low), high: side(high) };
  if (side(move) !== null) range.move = side(move);
  if (range.low === null && range.high === null && range.move === undefined) return null;
  for (const v of [range.low, range.high, range.move ?? null]) if (v !== null && !(Number.isFinite(v) && v > 0)) return undefined;
  if (range.low !== null && range.high !== null && range.low > range.high) return undefined;
  return range;
}

export const inRange = ({ low, high }, price) => (low === null || price >= low) && (high === null || price <= high);

export function evaluate(alert, price, priceAt, now = Date.now(), previous) {
  const live = now - priceAt <= MAX_AGE_MS;
  if (!live) return { alert: { ...alert, checkedAt: now, live }, fire: false };
  const ranged = (alert.low !== null && alert.low !== undefined) || (alert.high !== null && alert.high !== undefined);
  let inside = ranged && inRange(alert, price);
  if (!inside && alert.move) {
    // Without the previous close the move is unknown: keep the last state so it does not fire twice.
    inside = previous ? Math.abs(price / previous - 1) * 100 >= alert.move - 1e-9 : Boolean(alert.inside);
  }
  return { alert: { ...alert, checkedAt: now, live, price, priceAt, inside }, fire: inside && !alert.inside };
}
