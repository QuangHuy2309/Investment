// What the user owns of one symbol: quantity and the price paid for each, in the unit the market quotes.
export function parseHolding(qty, cost) {
  const empty = (v) => v === null || v === undefined || v === '';
  if (empty(qty) && empty(cost)) return null;
  const holding = { qty: Number(qty), cost: Number(cost) };
  return Object.values(holding).every((v) => Number.isFinite(v) && v > 0) ? holding : undefined;
}

export const gain = ({ qty, cost }, price) => ({ amount: qty * (price - cost), ratio: price / cost - 1 });
