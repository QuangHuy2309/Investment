// What the user recorded for one symbol, in the unit the market quotes. Average-cost method; no fees or tax.
// buy/sell: qty at price each. bonus: free shares (stock dividend). dividend: `price` is the cash received in total.
const FIELDS = { buy: ['qty', 'price'], sell: ['qty', 'price'], bonus: ['qty'], dividend: ['price'] };
export const TRADE_TYPES = Object.keys(FIELDS);

const positive = (v) => Number.isFinite(v) && v > 0;
const isDay = (d) => /^\d{4}-\d{2}-\d{2}$/.test(d) && new Date(d).toJSON()?.startsWith(d);

// Only known fields come out; undefined when anything is wrong. `today` is the last date accepted.
export function parseTrade(input, today) {
  const { type, date } = input ?? {};
  if (!TRADE_TYPES.includes(type) || !isDay(date) || date > today) return undefined;
  const values = FIELDS[type].map((name) => [name, Number(input[name])]);
  if (!values.every(([, v]) => positive(v))) return undefined;
  return { type, date, ...Object.fromEntries(values) };
}

// null when a sale is larger than what was held on its date.
export function position(trades) {
  let qty = 0, cost = 0, realized = 0, dividends = 0;
  // Stable sort: trades of one day keep the order they were entered. The opening buy has no date.
  for (const t of [...trades].sort((a, b) => (a.date ?? '').localeCompare(b.date ?? ''))) {
    if (t.type === 'buy') cost = (qty * cost + t.qty * t.price) / (qty + t.qty);
    if (t.type === 'bonus') cost = (qty * cost) / (qty + t.qty);
    if (t.type === 'buy' || t.type === 'bonus') qty += t.qty;
    if (t.type === 'dividend') dividends += t.price;
    if (t.type === 'sell') {
      // Fractions of coins do not add up exactly.
      if (t.qty > qty * (1 + 1e-9)) return null;
      realized += t.qty * (t.price - cost);
      qty -= t.qty;
      if (qty <= t.qty * 1e-9) qty = cost = 0;
    }
  }
  return { qty, cost, realized, dividends };
}

// A holding from before the ledger ({ qty, cost }) is read as its first buy.
export const tradesOf = (trades, holding) =>
  trades ?? (holding ? [{ id: 'opening', type: 'buy', date: null, qty: holding.qty, price: holding.cost }] : []);

export function parseHolding(qty, cost) {
  const holding = { qty: Number(qty), cost: Number(cost) };
  return Object.values(holding).every(positive) ? holding : undefined;
}

export const gain = ({ qty, cost }, price) => ({ amount: qty * (price - cost), ratio: cost ? price / cost - 1 : null });
