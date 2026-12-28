// Explainable seasonality from the ticker's own month-end closes. See specs/.../data-model.md.
const monthIndex = (date) => Number(date.slice(0, 4)) * 12 + Number(date.slice(5, 7)) - 1;

function monthEnds(rows, today) {
  const ends = new Map();
  for (const { date, close } of rows) if (monthIndex(date) < monthIndex(today)) ends.set(monthIndex(date), close);
  return ends;
}

export function monthlyReturns(rows, today) {
  const ends = monthEnds(rows, today);
  return [...ends]
    .filter(([i]) => ends.has(i - 1))
    .map(([i, close]) => ({ year: Math.floor(i / 12), month: (i % 12) + 1, ret: close / ends.get(i - 1) - 1 }));
}

// Median, not mean: one extreme year must not decide a month.
function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return !sorted.length ? 0 : sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

export function phases(returns) {
  return Array.from({ length: 12 }, (_, m) => {
    const sample = returns.filter((r) => r.month === m + 1).map((r) => r.ret);
    const years = sample.length;
    const typical = median(sample);
    const upRate = years ? sample.filter((r) => r > 0).length / years : 0;
    const direction = typical > 0 && upRate >= 0.6 ? 'up' : typical < 0 && upRate <= 0.4 ? 'down' : 'flat';
    const hitRate = direction === 'down' ? sample.filter((r) => r < 0).length / years : upRate;
    const confidence = years < 3 ? 'low' : years >= 5 && hitRate >= 0.7 ? 'high' : 'medium';
    return { month: m + 1, direction, typical, hitRate, years, confidence };
  });
}

// Longest run of rising months (may wrap December-January). Buy the month before, sell in its last month.
export function windows(list) {
  const up = (i) => list[i % 12].direction === 'up';
  let best = null;
  for (let start = 0; start < 12; start++) {
    if (!up(start) || up(start + 11)) continue;
    const months = [];
    let gain = 0;
    for (let i = start; up(i); i++) {
      months.push((i % 12) + 1);
      gain += list[i % 12].typical;
    }
    if (!best || months.length > best.months.length || (months.length === best.months.length && gain > best.gain)) {
      best = { months, gain };
    }
  }
  if (!best) return null;
  const { months } = best;
  return { buy: months[0] === 1 ? 12 : months[0] - 1, sell: months.at(-1), months };
}

// For each past year, choose windows from earlier years only and see whether the price rose.
function backtest(returns, ends) {
  const results = [];
  const anyTime = []; // every span of the same length in the same years, as a baseline
  for (const year of [...new Set(returns.map((r) => r.year))]) {
    const earlier = returns.filter((r) => r.year < year);
    if (new Set(earlier.map((r) => r.year)).size < 3) continue;
    const window = windows(phases(earlier));
    if (!window) continue;
    const buy = year * 12 + window.buy - 1;
    const sell = buy + window.months.length;
    if (!ends.has(buy) || !ends.has(sell)) continue;
    results.push(ends.get(sell) > ends.get(buy));
    for (let from = year * 12; from < year * 12 + 12; from++) {
      const to = from + window.months.length;
      if (ends.has(from) && ends.has(to)) anyTime.push(ends.get(to) > ends.get(from));
    }
  }
  const share = (list) => list.filter(Boolean).length / list.length;
  return results.length < 3 ? null : { hitRate: share(results), tests: results.length, baseline: share(anyTime) };
}

const RANK = ['low', 'medium', 'high'];

function quantile(sorted, q) {
  const at = (sorted.length - 1) * q, i = Math.floor(at);
  return sorted[i] + ((sorted[i + 1] ?? sorted[i]) - sorted[i]) * (at - i);
}

// Buy zone: the cheaper part of the last `zoneRows` rows. Sell zone: that price moved by the middle half
// of what the window did in past years. A statistic of the past, not a forecast.
function priceZones(rows, ends, window, zoneRows) {
  const moves = [];
  for (const year of new Set([...ends.keys()].map((i) => Math.floor(i / 12)))) {
    const buy = year * 12 + window.buy - 1;
    const sell = buy + window.months.length;
    if (ends.has(buy) && ends.has(sell)) moves.push(ends.get(sell) / ends.get(buy) - 1);
  }
  if (moves.length < 3) return null;
  moves.sort((a, b) => a - b);
  const closes = rows.slice(-zoneRows).map((r) => r.close).sort((a, b) => a - b);
  const buy = { low: quantile(closes, 0.1), high: quantile(closes, 0.35) };
  const move = { low: quantile(moves, 0.25), high: quantile(moves, 0.75) };
  const mid = (buy.low + buy.high) / 2;
  return { buy, sell: { low: mid * (1 + move.low), high: mid * (1 + move.high) }, move, years: moves.length };
}

export function suggest(rows, today, { zoneRows = 60, trendRows = 200 } = {}) {
  const returns = monthlyReturns(rows, today);
  if (returns.length < 12) return { refusal: 'short-history', months: returns.length, needed: 12 };
  const list = phases(returns);
  const window = windows(list);
  const view = returns.length < 36 ? 'year' : 'multi-year';
  let confidence = null;
  if (window) {
    const lowest = Math.min(...window.months.map((m) => RANK.indexOf(list[m - 1].confidence)));
    confidence = view === 'year' ? 'low' : RANK[lowest];
  }
  const recent = rows.slice(-trendRows);
  const trend = recent.length < trendRows ? null
    : rows.at(-1).close >= recent.reduce((a, r) => a + r.close, 0) / trendRows ? 'above' : 'below';
  return {
    view,
    phases: list,
    window,
    // No window because there is no month to step out in, not because none rises.
    allUp: list.every((p) => p.direction === 'up'),
    confidence,
    backtest: view === 'year' ? null : backtest(returns, monthEnds(rows, today)),
    trend,
    zones: window ? priceZones(rows, monthEnds(rows, today), window, zoneRows) : null,
    returns,
    from: rows[0].date,
    months: returns.length,
  };
}

// Compare tickers by how much the back-test beat buying in any month. No window or back-test: listed last.
export function rank(items) {
  return items
    .map((s) => ({ ...s, edge: s.window && s.backtest ? s.backtest.hitRate - s.backtest.baseline : null }))
    .sort((a, b) => (b.edge ?? -Infinity) - (a.edge ?? -Infinity));
}
