import { $, t, el, button, fmt, send, errorText, translate, currentMarket, marketTabs, credit, useMarket } from './common.js';
import { keyCard } from './key.js';
import { lineChart, monthBars, monthColumns, sparkline } from './charts.js';
import { LARGEST, POPULAR, NAMES } from './tickers.js';
import { MARKETS, marketOf, tickerOf, keyOf } from '../lib/markets.js';
import { ENABLED } from '../lib/edition.js';

translate();
const symbol = new URLSearchParams(location.search).get('s');
// Currencies have no history, so they have no page here.
const charted = ENABLED.filter((id) => !MARKETS[id].noHistory);
const stockMarket = symbol && charted.includes(marketOf(symbol).id) ? marketOf(symbol).id : null;
const market = stockMarket ?? await currentMarket(charted);
const code = symbol ? tickerOf(symbol) : '';
const usd = market !== 'vn';
useMarket(market);
const RANGES = [['range1y', 365], ['range3y', 1096], ['range5y', 1827], ['rangeAll', Infinity]];

// Charts are drawn to the current width; redraw them when the window changes size.
const redraw = new Map();
addEventListener('resize', () => redraw.forEach((draw) => draw()));

const tableRow = (cells, tag = 'td') => el('tr', '', ...cells.map((c) => (c instanceof Node ? c : el(tag, '', c))));

async function header() {
  const reply = await send({ type: 'list', market });
  const items = reply.ok ? reply.data : [];
  $('tickers').replaceChildren(...items.map((w) => {
    const link = el('a', w.symbol === symbol ? 'current' : '', tickerOf(w.symbol));
    link.href = `?s=${encodeURIComponent(w.symbol)}`;
    return link;
  }));
  const item = items.find((w) => w.symbol === symbol);
  $('title').textContent = item ? code : t('appName');
  $('exchange').textContent = item ? (item.exchange !== 'unknown' ? item.exchange : NAMES[market]?.[code] ?? '') : '';
  document.title = `${item ? `${code} · ` : ''}${t('appName')}`;
  return item;
}

function showQuality(item, rows, events, error) {
  if (!rows.length) {
    $('quality').textContent = t('noHistory');
  } else {
    const count = (check) => rows.filter((r) => r.check === check).length;
    const years = ((Date.parse(rows.at(-1).date) - Date.parse(rows[0].date)) / 31_557_600_000).toFixed(1);
    $('quality').textContent = [
      t('span', fmt.date(rows[0].date), fmt.date(rows.at(-1).date), years, rows.length),
      // Only Vietnam has a second source to compare with.
      usd ? t('singleSource') : t('quality', count('matched'), count('mismatch'), count('unchecked')),
      `${t('source')} ${rows.at(-1).source.toUpperCase()}`,
      t('updated', fmt.time(Math.max(...rows.slice(-5).map((r) => r.fetchedAt)))),
    ].join(' · ') + (count('mismatch') ? `. ${t('mismatchNote')}` : '');
  }
  const warnings = [];
  if (error) warnings.push(`${errorText(error)} ${t('showingStored')}`);
  if (item.status === 'unavailable') warnings.push(t('unavailableLong'));
  if (rows.length && Date.parse(rows.at(-1).date) - Date.parse(rows[0].date) < 364 * 86_400_000) warnings.push(t('shortSpan'));
  if (rows.slice(-250).some((r) => r.check === 'mismatch')) warnings.push(t('mismatchWarning'));
  for (const e of events) warnings.push(t('adjusted', fmt.date(e.firstChangedDate), fmt.price(e.oldClose), fmt.price(e.newClose)));
  $('warnings').replaceChildren(...warnings.map((w) => el('li', '', `⚠ ${w}`)));
}

function showPrices(rows) {
  if (!rows.length) return;
  let active = 0;
  const draw = () => {
    const from = new Date(Date.parse(rows.at(-1).date) - Math.min(RANGES[active][1], 36500) * 86_400_000).toISOString().slice(0, 10);
    lineChart($('chart'), rows.filter((r) => r.date >= from), `${code}: ${$('priceTitle').textContent}`);
    [...$('ranges').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)));
  };
  $('ranges').replaceChildren(...RANGES.map(([key], i) => button('', t(key), () => { active = i; draw(); })));
  draw();
  redraw.set('price', draw);
  // Coins have one reference price a day; US rows have no second source to check against.
  const columns = market === 'crypto' ? ['date', 'close']
    : ['date', 'open', 'high', 'low', 'close', 'volume', ...(usd ? [] : ['check'])];
  const value = {
    date: (r) => fmt.date(r.date), open: (r) => fmt.price(r.open), high: (r) => fmt.price(r.high), low: (r) => fmt.price(r.low),
    close: (r) => fmt.price(r.close), volume: (r) => r.volume.toLocaleString(), check: (r) => t(`check_${r.check}`),
  };
  $('recent').replaceChildren(
    tableRow(columns.map((k) => t(`col_${k}`)), 'th'),
    ...rows.slice(-30).reverse().map((r) => tableRow(columns.map((k) => value[k](r)))));
}

const range = ({ low, high }) => `${fmt.price(low)} – ${fmt.price(high)}`;
const stat = (label, value, extra = '', note = null) =>
  el('div', `stat ${extra}`, el('span', 'muted', label), el('strong', '', value), note ? el('span', 'zone', note) : null);
const windowCell = (month, zone) => el('td', '', fmt.month(month), zone ? el('div', 'muted', range(zone)) : null);
const describe = (p) => `${fmt.month(p.month)}: ${fmt.percent(p.typical)} · ${t(`dir_${p.direction}`)} · ${t('yearsSeen', p.years)}`;

function showSuggestion(s) {
  const box = $('suggestion');
  if (s.refusal) {
    box.replaceChildren(el('p', 'refusal', t('refusal', s.needed, s.months)));
    return;
  }
  const parts = [];
  if (s.window) {
    parts.push(el('div', 'stats',
      stat(t('buyWindow'), fmt.month(s.window.buy), 'buy', s.zones && range(s.zones.buy)),
      stat(t('sellWindow'), fmt.month(s.window.sell), 'sell', s.zones && range(s.zones.sell)),
      stat(t('confidence'), t(`conf_${s.confidence}`)),
      stat(t('hitRate'), s.backtest ? t('hitRateValue', fmt.share(s.backtest.hitRate), s.backtest.tests) : t('notEnough'))));
    parts.push(el('p', '', t('windowMeaning', fmt.month(s.window.buy), fmt.month(s.window.sell))));
    if (s.zones) {
      parts.push(el('p', 'muted', t(usd ? 'zonesHowUsd' : 'zonesHow', s.zones.years, fmt.percent(s.zones.move.low), fmt.percent(s.zones.move.high))));
    }
    const lines = s.window.months.map((m) => {
      const p = s.phases[m - 1];
      return el('li', '', t('evidence', fmt.month(m), fmt.share(p.hitRate), p.years, fmt.percent(p.typical)));
    });
    if (s.backtest) parts.push(el('p', 'muted', t('baseline', fmt.share(s.backtest.baseline))));
    parts.push(el('p', '', t('why')), el('ul', 'evidence', ...lines));
  } else {
    parts.push(el('p', 'refusal', t('noWindow')));
  }
  parts.push(el('p', 'muted', [
    t(s.view === 'year' ? 'viewYear' : 'viewMulti', fmt.date(s.from), s.months),
    s.trend ? t(`trend_${s.trend}`) : null,
  ].filter(Boolean).join(' ')));
  if (s.trend) parts.push(el('p', 'muted', t(market === 'crypto' ? 'trendHowCrypto' : 'trendHow')));
  box.replaceChildren(...parts);
}

function showSeason(s) {
  if (s.refusal) return;
  $('seasonCard').hidden = false;
  const draw = () => monthBars($('season'), s.phases, t('seasonTitle'), describe);
  draw();
  redraw.set('season', draw);
  $('phases').replaceChildren(
    tableRow(['month', 'trend', 'avg', 'hit', 'years', 'confidence'].map((k) => t(`col_${k}`)), 'th'),
    ...s.phases.map((p) => tableRow([fmt.month(p.month),
      `${p.direction === 'up' ? '▲' : p.direction === 'down' ? '▼' : '–'} ${t(`dir_${p.direction}`)}`,
      fmt.percent(p.typical), p.direction === 'flat' ? '–' : fmt.share(p.hitRate), String(p.years), p.direction === 'flat' ? '–' : t(`conf_${p.confidence}`)])));

  $('yearsCard').hidden = false;
  const years = [...new Set(s.returns.map((r) => r.year))].reverse();
  $('years').replaceChildren(
    tableRow([t('col_year'), ...Array.from({ length: 12 }, (_, i) => fmt.month(i + 1))], 'th'),
    ...years.map((year) => tableRow([el('th', '', String(year)), ...Array.from({ length: 12 }, (_, i) => {
      const r = s.returns.find((x) => x.year === year && x.month === i + 1);
      const cell = el('td', '', r ? fmt.percent(r.ret) : '');
      if (r) {
        // Diverging: strength of the tint grows with the size of the move, saturating at 15%.
        const strength = Math.round(Math.min(Math.abs(r.ret) / 0.15, 1) * 55);
        cell.style.background = `color-mix(in srgb, var(${r.ret >= 0 ? '--pos' : '--neg'}) ${strength}%, transparent)`;
      }
      return cell;
    })])));
}

function miniMonth(s) {
  const move = s.month.at(-1) / s.month[0] - 1;
  const label = t('monthMove', fmt.percent(move));
  return el('div', `mini ${move > 0 ? 'up' : move < 0 ? 'down' : 'flat'}`,
    sparkline(s.month, s.monthDates, `${tickerOf(s.symbol)}: ${label}`), el('span', '', fmt.percent(move)));
}

async function showPicks() {
  $('picks').hidden = false;
  $('picksStatus').textContent = t('loading');
  const reply = await send({ type: 'overview', market });
  if (!reply.ok) return void ($('picksStatus').textContent = errorText(reply.error));
  const hidden = new Set(await hiddenTickers());
  const items = reply.data.filter((s) => !hidden.has(s.symbol));
  $('picksStatus').textContent = items.length ? '' : t('noneSelected');
  if (!items.length) return void $('ranking').replaceChildren();
  $('ranking').replaceChildren(
    tableRow(['symbol', 'col_recent', 'col_months', 'buyWindow', 'sellWindow', 'hitRate', 'col_any', 'col_edge', 'confidence', 'col_trend'].map((k) => t(k)), 'th'),
    ...items.map((s) => {
      const link = el('a', '', tickerOf(s.symbol));
      link.title = NAMES[market]?.[tickerOf(s.symbol)] ?? '';
      link.href = `?s=${encodeURIComponent(s.symbol)}`;
      const tested = s.edge !== null;
      return tableRow([
        el('td', '', link),
        el('td', '', s.month.length > 1 ? miniMonth(s) : '–'),
        el('td', '', s.phases ? monthColumns(s.phases, s.window, `${tickerOf(s.symbol)}: ${t('seasonTitle')}`, describe) : '–'),
        s.window ? windowCell(s.window.buy, s.zones?.buy) : '–',
        s.window ? windowCell(s.window.sell, s.zones?.sell) : '–',
        tested ? t('hitRateValue', fmt.share(s.backtest.hitRate), s.backtest.tests) : t(s.refusal || s.window ? 'notEnough' : 'noClearPhase'),
        tested ? fmt.share(s.backtest.baseline) : '–',
        tested ? el('td', s.edge > 0 ? 'up' : 'down', fmt.percent(s.edge)) : '–',
        s.confidence ? t(`conf_${s.confidence}`) : '–',
        s.trend ? t(`short_${s.trend}`) : '–',
      ]);
    }));
}

const boxes = () => [...$('options').querySelectorAll('input')];
const countSelected = () => {
  $('picker').querySelector('summary').textContent = t('pickTitle', boxes().filter((b) => b.checked).length);
};

// Tickers (not keys) followed in this market.
async function watchlist() {
  const reply = await send({ type: 'list', market });
  return reply.ok ? reply.data.map((w) => tickerOf(w.symbol)) : [];
}

// Unticking only hides a ticker from the comparison; it stays on the watchlist.
const hiddenTickers = async () => (await chrome.storage.local.get('hidden')).hidden ?? [];

async function fillPicker() {
  const listed = await watchlist();
  const hidden = new Set(await hiddenTickers());
  $('options').replaceChildren(...[...new Set([...listed, ...POPULAR[market]])].sort().map((code) => {
    const box = el('input', '');
    box.type = 'checkbox';
    box.value = code;
    box.checked = listed.includes(code) && !hidden.has(keyOf(market, code));
    const label = el('label', '', box, code);
    label.title = NAMES[market]?.[code] ?? '';
    return label;
  }));
  countSelected();
}

$('options').addEventListener('change', countSelected);
$('selTop').addEventListener('click', () => {
  for (const box of boxes()) box.checked = LARGEST[market].includes(box.value);
  countSelected();
});
$('selNone').addEventListener('click', () => {
  for (const box of boxes()) box.checked = false;
  countSelected();
});
document.addEventListener('click', (event) => { if (!$('picker').contains(event.target)) $('picker').open = false; });
$('picker').addEventListener('keydown', (event) => {
  if (event.key !== 'Escape') return;
  $('picker').open = false;
  $('picker').querySelector('summary').focus();
});

$('apply').addEventListener('click', async () => {
  $('apply').disabled = true;
  const listed = await watchlist();
  const typed = $('other').value.trim().toUpperCase();
  const selected = new Set(boxes().filter((b) => b.checked).map((b) => b.value));
  if (typed) selected.add(typed);
  const missing = [...selected].filter((code) => !listed.includes(code));
  const failed = [];
  $('picker').open = false;
  for (const [i, code] of missing.entries()) {
    $('picksStatus').textContent = t('adding', i + 1, missing.length);
    const reply = await send({ type: 'add', market, symbol: code });
    if (!reply.ok && reply.error !== 'duplicate') failed.push(`${code}: ${errorText(reply.error)}`);
  }
  // Hidden keys of the other markets stay as they are.
  const others = (await hiddenTickers()).filter((key) => marketOf(key).id !== market);
  const unticked = (await watchlist()).filter((code) => !selected.has(code)).map((code) => keyOf(market, code));
  await chrome.storage.local.set({ hidden: [...others, ...unticked] });
  $('other').value = '';
  await header();
  await fillPicker();
  await showPicks();
  if (failed.length) $('picksStatus').textContent = failed.join(' · ');
  $('apply').disabled = false;
});

async function showStock(item) {
  $('stock').hidden = false;
  const history = await send({ type: 'history', symbol });
  if (!history.ok) {
    $('error').textContent = errorText(history.error);
    $('quality').textContent = '';
    return;
  }
  const { rows, events, error } = history.data;
  showQuality(item, rows, events, error);
  showPrices(rows);
  const suggestion = await send({ type: 'suggest', symbol });
  if (!suggestion.ok) {
    $('error').textContent = errorText(suggestion.error);
    return;
  }
  showSuggestion(suggestion.data);
  showSeason(suggestion.data);
}

$('export').addEventListener('click', async () => {
  const reply = await send({ type: 'export' });
  if (!reply.ok) return void ($('dataStatus').textContent = errorText(reply.error));
  const link = el('a', '');
  link.href = URL.createObjectURL(new Blob([JSON.stringify(reply.data)], { type: 'application/json' }));
  link.download = `stock-watch-${reply.data.exportedAt.slice(0, 10)}.json`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000); // revoking at once can cancel the download
  $('dataStatus').textContent = t('exported', reply.data.watchlist.length, reply.data.prices.length);
});

$('import').addEventListener('click', () => $('importFile').click());
$('importFile').addEventListener('change', async () => {
  const file = $('importFile').files[0];
  $('importFile').value = ''; // choosing the same file again must work
  if (!file) return;
  let backup;
  try {
    const { watchlist, alerts, holdings } = JSON.parse(await file.text());
    backup = { watchlist, alerts, holdings }; // prices stay behind: they are downloaded again
  } catch {
    return void ($('dataStatus').textContent = errorText('invalid-backup'));
  }
  const reply = await send({ type: 'import', backup });
  if (!reply.ok) return void ($('dataStatus').textContent = errorText(reply.error));
  $('dataStatus').textContent = t('imported', reply.data.added, reply.data.skipped);
  await header();
});

$('erase').addEventListener('click', () => { $('eraseConfirm').hidden = false; $('eraseNo').focus(); });
$('eraseNo').addEventListener('click', () => { $('eraseConfirm').hidden = true; });
$('eraseYes').addEventListener('click', async () => {
  const reply = await send({ type: 'eraseAll' });
  $('eraseConfirm').hidden = true;
  $('dataStatus').textContent = reply.ok ? t('erased') : errorText(reply.error);
  if (reply.ok) {
    $('stock').hidden = true;
    $('picks').hidden = true;
    await header();
  }
});

marketTabs($('markets'), market, (id) => { location.href = `detail.html?m=${id}#picks`; }, charted);
$('priceTitle').textContent = t(usd ? 'priceTitleUsd' : 'priceTitle');
$('picksHint').textContent = t({ vn: 'picksHint', us: 'picksHintUsd', crypto: 'picksHintCrypto' }[market]);
$('privacy').textContent = t(`privacy_${market}`);
credit($('credit'), market);
await keyCard($('keyCard'), market, () => location.reload());

const item = await header();
if (location.hash === '#data') $('data').scrollIntoView();
else if (item) {
  $('back').href = `detail.html?m=${market}#picks`;
  $('back').textContent = `← ${t('back')}`;
  $('back').hidden = false;
  await showStock(item);
}
else {
  await fillPicker();
  await showPicks();
}
