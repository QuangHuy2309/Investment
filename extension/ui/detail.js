import { $, t, el, button, fmt, send, errorText, translate, currentMarket, marketTabs, credit, useMarket, shown, goodNames, goodCode, goodRef, codeSet, copyButton, unitLabel } from './common.js';
import { keyCard } from './key.js';
import { lineChart, monthBars, monthColumns, sparkline } from './charts.js';
import { LARGEST, POPULAR, NAMES } from './tickers.js';
import { MARKETS, marketOf, tickerOf, keyOf } from '../lib/markets.js';
import { ENABLED } from '../lib/edition.js';
import { shownSections } from '../lib/sections.js';

translate();
// Settings and data have a view of their own; the hash picks it.
const prefsView = location.hash === '#settings' || location.hash === '#data';
addEventListener('hashchange', () => { if (prefsView !== ['#settings', '#data'].includes(location.hash)) location.reload(); });
$('gear').title = t('settingsLink');
$('gear').setAttribute('aria-label', t('settingsLink'));
const symbol = new URLSearchParams(location.search).get('s');
// Currencies have no history, so they have no page here.
const withHistory = ENABLED.filter((id) => !MARKETS[id].noHistory);
// Empty when only sections without history are shown: the page then holds settings and data only.
const charted = withHistory.filter((id) => shown.includes(id));
NAMES.commodity = goodNames();
const stockMarket = symbol && charted.includes(marketOf(symbol).id) ? marketOf(symbol).id : null;
const market = stockMarket ?? await currentMarket(charted.length ? charted : withHistory);
const code = symbol ? tickerOf(symbol) : '';
const usd = market !== 'vn';
const goods = market === 'commodity';
const labelOf = (ticker) => (goods ? NAMES.commodity[ticker] ?? ticker : ticker);
const barDate = goods ? fmt.monthYear : fmt.date;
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
    const link = el('a', w.symbol === symbol ? 'current' : '', labelOf(tickerOf(w.symbol)));
    link.href = `?s=${encodeURIComponent(w.symbol)}`;
    return link;
  }));
  const item = items.find((w) => w.symbol === symbol);
  $('title').textContent = item ? labelOf(code) : t('appName');
  $('exchange').textContent = !item ? '' : goods ? unitLabel(item.quote?.unit) : item.exchange !== 'unknown' ? item.exchange : NAMES[market]?.[code] ?? '';
  const shownCode = goods ? goodRef(code) : code;
  if (item && shownCode) $('exchange').after(copyButton(shownCode, goods));
  document.title = `${item ? `${labelOf(code)} · ` : ''}${t('appName')}`;
  return item;
}

function showQuality(item, rows, events, error) {
  if (!rows.length) {
    $('quality').textContent = t('noHistory');
  } else {
    const count = (check) => rows.filter((r) => r.check === check).length;
    const years = ((Date.parse(rows.at(-1).date) - Date.parse(rows[0].date)) / 31_557_600_000).toFixed(1);
    $('quality').textContent = [
      t(goods ? 'spanMonths' : 'span', barDate(rows[0].date), barDate(rows.at(-1).date), years, rows.length),
      // Only Vietnam has a second source to compare with.
      usd ? t('singleSource') : t('quality', count('matched'), count('mismatch'), count('unchecked')),
      `${t('source')} ${goods ? 'World Bank' : rows.at(-1).source.toUpperCase()}`,
      t('updated', fmt.time(Math.max(...rows.slice(-5).map((r) => r.fetchedAt)))),
    ].join(' · ') + (count('mismatch') ? `. ${t('mismatchNote')}` : '');
  }
  const warnings = [];
  if (error) warnings.push(`${errorText(error)} ${t('showingStored')}`);
  if (item.status === 'unavailable') warnings.push(t('unavailableLong'));
  if (rows.length && Date.parse(rows.at(-1).date) - Date.parse(rows[0].date) < 364 * 86_400_000) warnings.push(t('shortSpan'));
  if (rows.slice(-250).some((r) => r.check === 'mismatch')) warnings.push(t('mismatchWarning'));
  for (const e of events) warnings.push(t(goods ? 'revised' : 'adjusted', barDate(e.firstChangedDate), fmt.price(e.oldClose), fmt.price(e.newClose)));
  $('warnings').replaceChildren(...warnings.map((w) => el('li', '', `⚠ ${w}`)));
}

function showPrices(rows) {
  if (!rows.length) return;
  let active = 0;
  const draw = () => {
    const from = new Date(Date.parse(rows.at(-1).date) - Math.min(RANGES[active][1], 36500) * 86_400_000).toISOString().slice(0, 10);
    lineChart($('chart'), rows.filter((r) => r.date >= from), `${labelOf(code)}: ${$('priceTitle').textContent}`, barDate);
    [...$('ranges').children].forEach((b, i) => b.setAttribute('aria-pressed', String(i === active)));
  };
  $('ranges').replaceChildren(...RANGES.map(([key], i) => button('', t(key), () => { active = i; draw(); })));
  draw();
  redraw.set('price', draw);
  // Coins have one reference price a day; US rows have no second source to check against.
  const columns = market === 'crypto' || goods ? ['date', 'close']
    : ['date', 'open', 'high', 'low', 'close', 'volume', ...(usd ? [] : ['check'])];
  const value = {
    date: (r) => barDate(r.date), open: (r) => fmt.price(r.open), high: (r) => fmt.price(r.high), low: (r) => fmt.price(r.low),
    close: (r) => fmt.price(r.close), volume: (r) => r.volume.toLocaleString(), check: (r) => t(`check_${r.check}`),
  };
  $('recent').replaceChildren(
    tableRow(columns.map((k) => t(goods && k === 'close' ? 'col_average' : `col_${k}`)), 'th'),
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
  const how = []; // the reasoning, closed until asked for
  if (s.window) {
    parts.push(el('div', 'stats',
      stat(t('buyWindow'), fmt.month(s.window.buy), 'buy', s.zones && range(s.zones.buy)),
      stat(t('sellWindow'), fmt.month(s.window.sell), 'sell', s.zones && range(s.zones.sell)),
      stat(t('confidence'), t(`conf_${s.confidence}`)),
      stat(t('hitRate'), s.backtest ? t('hitRateValue', fmt.share(s.backtest.hitRate), s.backtest.tests) : t('notEnough'))));
    parts.push(el('p', '', t('windowMeaning', fmt.month(s.window.buy), fmt.month(s.window.sell))));
    if (s.zones) {
      how.push(el('p', 'muted', t(goods ? 'zonesHowMonthly' : usd ? 'zonesHowUsd' : 'zonesHow', s.zones.years, fmt.percent(s.zones.move.low), fmt.percent(s.zones.move.high))));
    }
    const lines = s.window.months.map((m) => {
      const p = s.phases[m - 1];
      return el('li', '', t('evidence', fmt.month(m), fmt.share(p.hitRate), p.years, fmt.percent(p.typical)));
    });
    if (s.backtest) how.push(el('p', 'muted', t('baseline', fmt.share(s.backtest.baseline))));
    how.push(el('p', '', t('why')), el('ul', 'evidence', ...lines));
  } else {
    parts.push(el('p', 'refusal', t(s.allUp ? 'allUp' : 'noWindow')));
  }
  how.push(el('p', 'muted', [
    t(s.view === 'year' ? 'viewYear' : 'viewMulti', barDate(s.from), s.months),
    s.trend ? t(`${goods ? 'trendMonthly' : 'trend'}_${s.trend}`) : null,
  ].filter(Boolean).join(' ')));
  if (s.trend) how.push(el('p', 'muted', t(goods ? 'trendHowMonthly' : market === 'crypto' ? 'trendHowCrypto' : 'trendHow')));
  box.replaceChildren(...parts, el('details', 'how', el('summary', '', t('howTitle')), ...how));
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
  const label = t(goods ? 'yearMove' : 'monthMove', fmt.percent(move));
  return el('div', `mini ${move > 0 ? 'up' : move < 0 ? 'down' : 'flat'}`,
    sparkline(s.month, s.monthDates, `${labelOf(tickerOf(s.symbol))}: ${label}`), el('span', '', fmt.percent(move)));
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
    tableRow(['symbol', goods ? 'col_recent12' : 'col_recent', 'col_months', 'buyWindow', 'sellWindow', 'hitRate', 'col_any', 'col_edge', 'confidence', 'col_trend'].map((k) => t(k)), 'th'),
    ...items.map((s) => {
      const link = el('a', '', labelOf(tickerOf(s.symbol)));
      link.title = NAMES[market]?.[tickerOf(s.symbol)] ?? '';
      link.href = `?s=${encodeURIComponent(s.symbol)}`;
      const ref = goods ? goodRef(tickerOf(s.symbol)) : tickerOf(s.symbol);
      const copy = ref ? copyButton(ref, goods) : null;
      const tested = s.edge !== null;
      return tableRow([
        el('td', '', link, copy),
        el('td', '', s.month.length > 1 ? miniMonth(s) : '–'),
        el('td', '', s.phases ? monthColumns(s.phases, s.window, `${labelOf(tickerOf(s.symbol))}: ${t('seasonTitle')}`, describe) : '–'),
        s.window ? windowCell(s.window.buy, s.zones?.buy) : '–',
        s.window ? windowCell(s.window.sell, s.zones?.sell) : '–',
        tested ? t('hitRateValue', fmt.share(s.backtest.hitRate), s.backtest.tests) : t(s.refusal || s.window ? 'notEnough' : s.allUp ? 'allUpShort' : 'noClearPhase'),
        tested ? fmt.share(s.backtest.baseline) : '–',
        tested ? el('td', s.edge > 0 ? 'up' : 'down', fmt.percent(s.edge)) : '–',
        s.confidence ? t(`conf_${s.confidence}`) : '–',
        s.trend ? t(`${goods ? 'shortMonthly' : 'short'}_${s.trend}`) : '–',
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
    const label = el('label', '', box, labelOf(code));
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
  const typed = (goods ? goodCode($('other').value, NAMES.commodity) : $('other').value.trim()).toUpperCase();
  const selected = new Set(boxes().filter((b) => b.checked).map((b) => b.value));
  if (typed) selected.add(typed);
  const missing = [...selected].filter((code) => !listed.includes(code));
  const failed = [];
  $('picker').open = false;
  for (const [i, code] of missing.entries()) {
    $('picksStatus').textContent = t('adding', i + 1, missing.length);
    const reply = await send({ type: 'add', market, symbol: code });
    if (!reply.ok && reply.error !== 'duplicate') failed.push(`${labelOf(code)}: ${errorText(reply.error)}`);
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
    const { watchlist, alerts, holdings, trades } = JSON.parse(await file.text());
    backup = { watchlist, alerts, holdings, trades }; // prices stay behind: they are downloaded again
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
    // Settings are erased too: show the defaults again.
    showSections(shownSections(ENABLED));
    for (const radio of document.querySelectorAll('input[name=codes]')) radio.checked = radio.value === 'mxv';
    $('usKey').replaceChildren();
    $('sectionStatus').textContent = '';
    await header();
  }
});

const tabs = (ids) => marketTabs($('markets'), market, (id) => { location.href = `detail.html?m=${id}#picks`; }, ids);
tabs(charted);

// Settings: one tick box per section this build holds.
const sectionBoxes = () => [...$('sections').querySelectorAll('input')];
const tickedSections = () => sectionBoxes().filter((b) => b.checked).map((b) => b.value);
// The only ticked box cannot be unticked.
const lockLast = () => sectionBoxes().forEach((b) => { b.disabled = b.checked && tickedSections().length === 1; });

function showSections(ids) {
  $('sections').replaceChildren(...ENABLED.map((id) => {
    const box = el('input', '');
    box.type = 'checkbox';
    box.value = id;
    box.checked = ids.includes(id);
    box.addEventListener('change', () => saveSections(id, box.checked));
    return el('label', '', box, t(`market_${id}`));
  }));
  lockLast();
}

// The boxes are never rebuilt after a save, so quick clicks cannot be overwritten by an older reply.
async function saveSections(changed, ticked) {
  // US stocks do nothing without a key: ask for it first, and tick the box once it is saved.
  if (changed === 'us') $('usKey').replaceChildren();
  if (changed === 'us' && ticked && !(await send({ type: 'keyStatus' })).data?.saved) {
    const box = $('sections').querySelector('input[value=us]');
    box.checked = false;
    lockLast();
    const card = el('section', 'keycard');
    $('usKey').replaceChildren(card);
    await keyCard(card, 'us', () => {
      $('usKey').replaceChildren();
      box.checked = true;
      saveSections('us', true);
    });
    card.querySelector('input').focus();
    return;
  }
  lockLast();
  const ids = tickedSections();
  const reply = await send({ type: 'setSections', hidden: ENABLED.filter((id) => !ids.includes(id)) });
  if (!reply.ok) {
    $('sectionStatus').textContent = errorText(reply.error);
    return showSections(shownSections(ENABLED, (await chrome.storage.local.get('hiddenSections')).hiddenSections));
  }
  const alerts = (await chrome.storage.local.get('alerts')).alerts ?? {};
  const paused = !ticked && Object.keys(alerts).some((key) => marketOf(key).id === changed);
  $('sectionStatus').textContent = paused ? t('sectionPaused', t(`market_${changed}`)) : '';
}
showSections(shown);
for (const radio of document.querySelectorAll('input[name=codes]')) {
  radio.checked = radio.value === codeSet;
  radio.addEventListener('change', () => chrome.storage.local.set({ codes: radio.value }));
}
$('schedule').replaceChildren(...ENABLED.flatMap((id) => [el('dt', '', t(`market_${id}`)), el('dd', 'muted', t(`refresh_${id}`))]));

$('priceTitle').textContent = goods ? '' : t(usd ? 'priceTitleUsd' : 'priceTitle');
if (goods) $('recentTitle').textContent = t('recentMonths');
$('picksHint').textContent = t({ vn: 'picksHint', us: 'picksHintUsd', crypto: 'picksHintCrypto', commodity: 'picksHintCommodity' }[market]);
if (goods) {
  $('other').maxLength = 40;
  $('other').classList.add('free');
  $('other').setAttribute('list', 'goodsList');
  $('other').after(Object.assign(el('datalist', '', ...Object.entries(NAMES.commodity).map(([id, name]) => new Option(name, goodRef(id) ?? id))), { id: 'goodsList' }));
}
$('options').classList.toggle('wide', goods);
// With no section of this page shown, no source is named.
if (charted.includes(market)) {
  $('privacy').textContent = t(`privacy_${market}`);
  credit($('credit'), market);
}
if (!prefsView) await keyCard($('keyCard'), market, () => location.reload());

$('settings').hidden = $('data').hidden = $('about').hidden = !prefsView;
if (prefsView) {
  for (const id of ['markets', 'tickers', 'exchange', 'gear']) $(id).hidden = true;
  $('title').textContent = t('settingsLink');
  $('back').textContent = `← ${t('back')}`;
  $('back').hidden = false;
  $(location.hash.slice(1)).scrollIntoView();
} else if (charted.includes(market)) {
  const item = await header();
  if (goods && item) $('priceTitle').textContent = t('priceTitleCommodity', unitLabel(item.quote?.unit));
  if (item) {
    $('back').href = `detail.html?m=${market}#picks`;
    $('back').textContent = `← ${t('back')}`;
    $('back').hidden = false;
    await showStock(item);
  } else {
    await fillPicker();
    await showPicks();
  }
}
