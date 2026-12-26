// Prices are stored in each market's own unit and converted only for display. `rate` is VND for one US dollar.
export const UNITS = ['VND', 'USD'];
export const defaultUnit = (saved, language) => (UNITS.includes(saved) ? saved : language === 'vi' ? 'VND' : 'USD');

// Multiply a stored price by `k`; `label` names the message for the unit shown.
export function scale(market, unit, rate) {
  const native = { vn: 'kvnd', fx: 'vnd' }[market] ?? 'usd';
  const foreign = unit === 'USD' ? native !== 'usd' : native === 'usd';
  if (!foreign || !(rate > 0)) return { k: 1, label: `unit_${native}` };
  if (unit === 'VND') return { k: rate, label: 'unit_vnd' };
  return { k: (native === 'kvnd' ? 1000 : 1) / rate, label: 'unit_usd' };
}
