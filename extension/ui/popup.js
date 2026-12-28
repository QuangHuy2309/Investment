import { $, t, el, button, fmt, send, errorText, translate, locale, currentMarket, marketTabs, credit, useMarket, goodNames, goodCode, goodRef, copyButton, unitLabel } from './common.js';
import { keyCard } from './key.js';
import { sparkline } from './charts.js';
import { NAMES, POPULAR, LARGEST } from './tickers.js';
import { MARKETS, tickerOf } from '../lib/markets.js';
import { gain, position, TRADE_TYPES } from '../lib/holdings.js';

translate();
$('gear').title = t('settingsLink');
$('gear').setAttribute('aria-label', t('settingsLink'));
const currency = new Intl.DisplayNames(locale, { type: 'currency' });
NAMES.fx = Object.fromEntries(POPULAR.fx.map((code) => [code, code === 'SJC' || code === 'XAU' ? t(`gold_${code}`) : currency.of(code)]));
NAMES.commodity = goodNames();
const labelOf = (code) => (market === 'commodity' ? NAMES.commodity[code] ?? code : code);
let market = await currentMarket();

// What a stored price is multiplied by to show it in the chosen unit.
let factor = 1;

function setup() {
  factor = useMarket(market);
  marketTabs($('markets'), market, (id) => { market = id; setup(); render(); }, undefined, 'tab');
  $('tickerList').replaceChildren(...[...POPULAR[market]].sort().map((code) => new Option(NAMES[market]?.[code] ?? '', (market === 'commodity' && goodRef(code)) || code)));
  $('symbol').classList.toggle('free', market === 'commodity'); // names are typed as written
  $('symbol').value = '';
  $('symbol').placeholder = t(`symbolHint_${market}`);
  $('symbol').maxLength = market === 'vn' || market === 'fx' ? 3 : market === 'us' ? 7 : market === 'crypto' ? 10 : 40;
  $('advice').textContent = t({ vn: 'advice', fx: 'adviceFx', commodity: 'adviceCommodity' }[market] ?? 'adviceUsd');
  const picks = $('picksLink');
  picks.href = `detail.html?m=${market}#picks`;
  picks.hidden = Boolean(MARKETS[market].noHistory);
  credit($('credit'), market);
  $('refresh').textContent = t(`refresh_${market}`);
  $('error').textContent = '';
  $('list').replaceChildren();
  $('ready').replaceChildren();
  $('empty').hidden = true;
  $('loading').hidden = false;
}

async function add(symbol) {
  $('error').textContent = '';
  removed.clear();
  const reply = await send({ type: 'add', market, symbol });
  showError(reply);
  if (reply.ok) await render();
  return reply.ok;
}

// An empty list offers the biggest names, one click each.
function offer() {
  $('ready').replaceChildren(el('span', 'muted', t('quickAdd')), ...LARGEST[market].slice(0, 8).map((code) => {
    const chip = button('', labelOf(code), async () => {
      chip.disabled = true;
      await add(code);
      chip.disabled = false;
    });
    chip.title = NAMES[market]?.[code] ?? code;
    return chip;
  }));
}

const showError = (reply) => { $('error').textContent = reply.ok ? '' : errorText(reply.error); };

// The row goes at once; several can be removed one after another. History and alert are deleted too.
const removed = new Set();
async function remove(li, symbol) {
  removed.add(symbol);
  li.remove();
  if (!$('list').children.length) {
    $('empty').hidden = false;
    offer();
  }
  const reply = await send({ type: 'remove', symbol });
  if (!reply.ok) {
    removed.delete(symbol);
    showError(reply);
    await render();
  }
}

function bell() {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0');
  svg.append(path);
  return svg;
}

const rangeText = ({ low, high, move }) => [
  low === null ? high !== null && `≤ ${fmt.price(high)}` : high === null ? `≥ ${fmt.price(low)}` : `${fmt.price(low)} – ${fmt.price(high)}`,
  move && `±${move}%`,
].filter(Boolean).join(' · ');

function showAlert(line, alert) {
  line.hidden = !alert;
  if (!alert) return;
  const state = alert.inside ? t('alertInside') : alert.live === false ? t('alertNoLive') : t('alertWatching');
  line.className = `alertline${alert.inside ? ' hit' : ''}`;
  line.textContent = `${t('alert')} ${rangeText(alert)} · ${state}`;
}

// A small form under a row. Clicking the same button again closes it; saving all boxes empty deletes.
function openForm(li, { type, symbol, names, saved, help, remove: label }) {
  const open = li.querySelector('.alertform');
  const same = open?.dataset.kind === type;
  const close = (form) => { form.nextSibling.remove(); form.remove(); };
  if (open) close(open);
  if (same) return;
  const money = (name) => ['low', 'high'].includes(name);
  const shown = (name) => {
    const value = saved?.[name];
    return value === null || value === undefined ? '' : String(money(name) ? Number((value * factor).toPrecision(8)) : value);
  };
  const inputs = Object.entries(names).map(([name, key]) =>
    Object.assign(el('input', ''), { type: 'number', step: 'any', min: '0', name, value: shown(name), title: t(key) }));
  // Typed money is in the shown unit; an untouched box keeps the stored number, free of rounding.
  const stored = ({ name, value }) => {
    if (value === '' || !money(name)) return value;
    return value === shown(name) ? saved[name] : Number(value) / factor;
  };
  const save = async (values) => {
    const reply = await send({ type, symbol, ...Object.fromEntries(Object.keys(names).map((name, i) => [name, values[i]])) });
    showError(reply);
    if (!reply.ok) return;
    close(form);
    await render();
  };
  const form = el('form', 'alertform', ...inputs.map((input) => el('label', 'muted', input.title, input)),
    el('button', 'primary', t('save')), saved ? button('', label, () => save(inputs.map(() => ''))) : null);
  form.dataset.kind = type;
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    save(inputs.map(stored));
  });
  form.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); close(form); } });
  li.append(form, el('p', 'muted alerthelp', help));
  inputs[0].focus();
}

function icon(d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 15, height: 15, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}
const BELL = 'M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9M10.3 21a1.9 1.9 0 0 0 3.4 0';
const WALLET = 'M3 7h16v13H3zM3 7l13-3v3M15 13.5h4';

function rowButton(className, path, label, code, onClick) {
  const node = button(className, '', onClick);
  node.append(icon(path));
  node.setAttribute('aria-label', `${label} ${code}`);
  node.title = label;
  return node;
}

const colored = (amount, content) =>
  el('span', `change ${amount > 0 ? 'up' : amount < 0 ? 'down' : 'flat'}`, content);

// Held quantity at its average cost, then what sales and dividends have brought in.
function holdingLine(trades, price) {
  if (!trades.length) return null;
  const { qty, cost, realized, dividends } = position(trades);
  const parts = [];
  if (qty) {
    parts.push(`${t('holding')} ${Number(qty.toPrecision(10))} @ ${fmt.price(cost)}`);
    if (price !== undefined) {
      const { amount, ratio } = gain({ qty, cost }, price);
      parts.push(colored(amount, `${fmt.signed(amount)}${ratio === null ? '' : ` (${fmt.percent(ratio)})`}`));
    }
  }
  if (realized) parts.push(el('span', '', `${t('tradeRealized')} `, colored(realized, fmt.signed(realized))));
  if (dividends) parts.push(`${t('tradeDividends')} ${fmt.price(dividends)}`);
  return parts.length ? el('div', 'alertline', ...parts.flatMap((part, i) => (i ? [' · ', part] : [part]))) : null;
}

function tradeText({ type, date, qty, price }) {
  const value = type === 'dividend' ? fmt.price(price) : type === 'bonus' ? String(qty) : `${qty} @ ${fmt.price(price)}`;
  return `${date ? fmt.date(date) : t('tradeOpening')} · ${t(`trade_${type}`)} ${value}`;
}

// The ledger under a row: every recorded trade, then a form for a new one. The same button closes it.
function openTrades(li, symbol, trades) {
  const open = li.querySelector('.alertform');
  const same = open?.dataset.kind === 'trades';
  const close = (panel) => { panel.nextSibling.remove(); panel.remove(); };
  if (open) close(open);
  if (same) return;
  const panel = el('div', 'alertform ledger');
  panel.dataset.kind = 'trades';
  const save = async (message) => {
    const reply = await send({ symbol, ...message });
    showError(reply);
    if (!reply.ok) return;
    close(panel);
    await render();
    // Stay in the ledger: several trades are often entered one after another.
    [...$('list').children].find((row) => row.dataset.key === symbol)?.querySelector('.wallet').click();
  };
  const list = el('ul', 'trades', ...trades.map((trade) => {
    const drop = button('remove', '×', () => save({ type: 'removeTrade', id: trade.id }));
    drop.setAttribute('aria-label', `${t('tradeRemove')} ${tradeText(trade)}`);
    return el('li', '', el('span', '', tradeText(trade)), drop);
  }));
  const type = Object.assign(el('select', '', ...TRADE_TYPES.map((id) => new Option(t(`trade_${id}`), id))), { name: 'type', value: 'buy' });
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
  const date = Object.assign(el('input', ''), { type: 'date', name: 'date', value: today, max: today, required: true });
  const number = (name) => Object.assign(el('input', ''), { type: 'number', step: 'any', min: '0', name, required: true });
  const qty = number('qty');
  const price = number('price');
  const field = (key, input) => el('label', 'muted', el('span', '', t(key)), input);
  const qtyField = field('holdQty', qty);
  const priceField = field('tradePrice', price);
  // A bonus has no price; a cash dividend is one amount.
  const fit = () => {
    qtyField.hidden = qty.disabled = type.value === 'dividend';
    priceField.hidden = price.disabled = type.value === 'bonus';
    priceField.firstChild.textContent = t(type.value === 'dividend' ? 'tradeAmount' : 'tradePrice');
  };
  type.addEventListener('change', fit);
  const form = el('form', '', field('tradeType', type), field('tradeDate', date), qtyField, priceField, el('button', 'primary', t('save')));
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    // Typed money is in the shown unit.
    save({ type: 'addTrade', trade: { type: type.value, date: date.value, qty: qty.value, price: Number(price.value) / factor } });
  });
  panel.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); close(panel); } });
  panel.append(list, form);
  li.append(panel, el('p', 'muted alerthelp', t(`holdHelp_${market}`)));
  fit();
  type.focus();
}

function row({ symbol, exchange, quote, stale, status, noRecentTrade, alert, trades }) {
  const li = el('li', stale ? 'stale' : '');
  li.dataset.key = symbol;
  const code = tickerOf(symbol);
  const name = labelOf(code);
  const goods = market === 'commodity';
  const link = MARKETS[market].noHistory ? el('span', 'symbol', name)
    : Object.assign(el('a', 'symbol', name), { href: `detail.html?s=${encodeURIComponent(symbol)}`, target: '_blank' });
  link.title = NAMES[market]?.[code] ?? t('details');
  // Goods are led by their name, so their code sits on the second line.
  const head = el('div', 'head', link, goods ? null : copyButton(code),
    goods ? null : el('span', 'chip', exchange === 'unknown' ? NAMES[market]?.[code] ?? '' : exchange));
  const figures = el('div', 'figures');
  if (quote) {
    figures.append(el('span', 'price', fmt.price(quote.price)));
    if (quote.change !== null) {
      const trend = quote.change > 0 ? 'up' : quote.change < 0 ? 'down' : 'flat';
      figures.append(el('span', `change ${trend}`, `${fmt.signed(quote.change)} (${fmt.percent(quote.changePct / 100)})`));
    }
  }
  const ring = rowButton('remove bell', BELL, t('alert'), name, () => openForm(li, {
    type: 'setAlert', symbol, saved: alert, help: t(`alertHelp_${market}`), remove: t('alertDelete'),
    names: { low: 'alertFrom', high: 'alertTo', move: 'alertMove' },
  }));
  const wallet = rowButton('remove bell wallet', WALLET, t('holding'), name, () => openTrades(li, symbol, trades));
  const x = button('remove', '×', () => remove(li, symbol));
  x.setAttribute('aria-label', `${t('remove')} ${name}`);
  head.append(figures);

  const flags = el('div', 'flags',
    status === 'unavailable' ? el('span', 'badge warn', `⚠ ${t('unavailable')}`) : null,
    noRecentTrade && status !== 'unavailable' ? el('span', 'badge warn', `⚠ ${t('noRecentTrade')}`) : null,
    stale && status === 'stale' ? el('span', 'badge warn', `⚠ ${t('stale')}`) : null);
  const meta = quote && goods ? `${unitLabel(quote.unit)} · ${t('monthlyAverage')} · ${fmt.monthYear(quote.barDate)} · World Bank`
    : quote
    ? `${quote.bid ? `${t('sellPrice')} · ${t('buyBack', fmt.price(quote.bid))}` : t(market === 'crypto' ? 'latest' : market === 'fx' ? 'dailyRate' : 'delayed')} · ${quote.barTime ? fmt.time(quote.barTime) : fmt.date(quote.barDate)} · ${quote.source.toUpperCase()}`
    : t('noPrice');
  let spark = null, moved = null;
  if (quote?.monthDates?.length > 1) {
    const move = quote.month.at(-1) / quote.month[0] - 1;
    const label = t(MARKETS[market].monthly ? 'yearMove' : 'monthMove', fmt.percent(move));
    const trend = move > 0 ? 'up' : move < 0 ? 'down' : 'flat';
    spark = el('span', `mini ${trend}`, sparkline(quote.month, quote.monthDates, `${name}: ${label}`, true));
    moved = el('span', `move ${trend}`, label);
  }
  const metaLine = el('div', 'muted meta', goods && goodRef(code) ? copyButton(goodRef(code), true) : null, meta);
  if (quote) metaLine.title = `${t('fetchedAt')} ${fmt.time(quote.fetchedAt)}`;
  // The buttons share the month figure's place and show on hover or keyboard focus.
  const second = el('div', 'second', spark, metaLine, el('div', 'end', moved, el('span', 'acts', ring, wallet, x)));
  const line = el('div', 'alertline');
  showAlert(line, alert);
  li.append(...[head, second, flags, holdingLine(trades, quote?.bid ?? quote?.price), line].filter(Boolean));
  return li;
}

// Stored prices show at once; the second request waits for the downloads.
async function render() {
  const asked = market;
  await keyCard($('keyCard'), market, render);
  for (const cached of [true, false]) {
    const reply = await send({ type: 'list', market: asked, cached });
    if (asked !== market) return; // the user switched tabs while this list was loading
    $('loading').hidden = true;
    if (!reply.ok) return showError(reply);
    if ($('list').querySelector('.alertform')) return; // do not wipe what is being typed
    const items = reply.data.filter((w) => !removed.has(w.symbol));
    $('list').replaceChildren(...items.map(row));
    $('empty').hidden = items.length > 0;
    if (items.length) $('ready').replaceChildren();
    else offer();
  }
}

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.target.querySelector('button');
  const field = $('symbol');
  submit.disabled = true;
  if (await add(market === 'commodity' ? goodCode(field.value, NAMES.commodity) : field.value)) field.value = '';
  submit.disabled = false;
});

// Alert checks run in the background; show their state while the popup is open.
chrome.storage.onChanged.addListener((changes) => {
  if (!changes.alerts) return;
  for (const li of $('list').children) {
    showAlert(li.querySelector('.alertline'), changes.alerts.newValue?.[li.dataset.key]);
  }
});

setup();
render();
