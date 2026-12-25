import { $, t, el, button, fmt, send, errorText, translate, currentMarket, marketTabs, credit } from './common.js';
import { keyCard } from './key.js';
import { sparkline } from './charts.js';
import { NAMES, POPULAR, LARGEST } from './tickers.js';
import { tickerOf } from '../lib/markets.js';

translate();
let market = await currentMarket();

function setup() {
  marketTabs($('markets'), market, (id) => { market = id; setup(); render(); });
  $('tickerList').replaceChildren(...[...POPULAR[market]].sort().map((code) => new Option(NAMES[market]?.[code] ?? '', code)));
  $('symbol').placeholder = t(`symbolHint_${market}`);
  $('symbol').maxLength = market === 'vn' ? 3 : market === 'us' ? 7 : 10;
  $('advice').textContent = t(market === 'vn' ? 'advice' : 'adviceUsd');
  $('links').querySelector('a').href = `detail.html?m=${market}#picks`;
  credit($('credit'), market);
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
    const chip = button('', code, async () => {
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

const rangeText = ({ low, high }) => (low === null ? `≤ ${fmt.price(high)}` : high === null ? `≥ ${fmt.price(low)}`
  : `${fmt.price(low)} – ${fmt.price(high)}`);

function showAlert(line, alert) {
  line.hidden = !alert;
  if (!alert) return;
  const state = alert.inside ? t('alertInside') : alert.live === false ? t('alertNoLive') : t('alertWatching');
  line.className = `alertline${alert.inside ? ' hit' : ''}`;
  line.textContent = `${t('alert')} ${rangeText(alert)} · ${state}`;
}

function alertForm(li, symbol, alert) {
  const open = li.querySelector('.alertform');
  if (open) return void open.remove();
  const field = (name, value) => {
    const input = Object.assign(el('input', ''), { type: 'number', step: 'any', min: '0', name, value: value ?? '' });
    return el('label', 'muted', t(name), input);
  };
  const from = field('alertFrom', alert?.low);
  const to = field('alertTo', alert?.high);
  const save = async (low, high) => {
    const reply = await send({ type: 'setAlert', symbol, low, high });
    showError(reply);
    if (reply.ok) await render();
  };
  const form = el('form', 'alertform', from, to, el('button', 'primary', t('save')),
    alert ? button('', t('alertDelete'), () => save('', '')) : null);
  form.addEventListener('submit', (event) => {
    event.preventDefault();
    save(from.lastChild.value, to.lastChild.value);
  });
  li.append(form, el('p', 'muted alerthelp', t(`alertHelp_${market}`)));
  form.addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.preventDefault(); form.nextSibling.remove(); form.remove(); } });
  from.lastChild.focus();
}

function row({ symbol, exchange, quote, stale, status, noRecentTrade, alert }) {
  const li = el('li', stale ? 'stale' : '');
  li.dataset.key = symbol;
  const code = tickerOf(symbol);
  const link = el('a', 'symbol', code);
  link.href = `detail.html?s=${encodeURIComponent(symbol)}`;
  link.target = '_blank';
  link.title = NAMES[market]?.[code] ?? t('details');
  const head = el('div', 'head', link, el('span', 'chip', exchange === 'unknown' ? NAMES[market]?.[code] ?? '' : exchange));
  const figures = el('div', 'figures');
  if (quote) {
    figures.append(el('span', 'price', fmt.price(quote.price)));
    if (quote.change !== null) {
      const trend = quote.change > 0 ? 'up' : quote.change < 0 ? 'down' : 'flat';
      figures.append(el('span', `change ${trend}`, `${fmt.signed(quote.change)} (${fmt.percent(quote.changePct / 100)})`));
    }
  }
  const ring = button('remove bell', '', () => {
    const help = li.querySelector('.alerthelp');
    help?.remove();
    alertForm(li, symbol, alert);
  });
  ring.append(bell());
  ring.setAttribute('aria-label', `${t('alert')} ${code}`);
  ring.title = t('alert');
  const x = button('remove', '×', () => remove(li, symbol));
  x.setAttribute('aria-label', `${t('remove')} ${code}`);
  head.append(figures, ring, x);

  const flags = el('div', 'flags',
    status === 'unavailable' ? el('span', 'badge warn', `⚠ ${t('unavailable')}`) : null,
    noRecentTrade && status !== 'unavailable' ? el('span', 'badge warn', `⚠ ${t('noRecentTrade')}`) : null,
    stale && status === 'stale' ? el('span', 'badge warn', `⚠ ${t('stale')}`) : null);
  const meta = quote
    ? `${t(market === 'crypto' ? 'latest' : 'delayed')} · ${quote.barTime ? fmt.time(quote.barTime) : fmt.date(quote.barDate)} · ${quote.source.toUpperCase()}`
    : t('noPrice');
  let mini = null;
  if (quote?.monthDates?.length > 1) {
    const move = quote.month.at(-1) / quote.month[0] - 1;
    const label = t('monthMove', fmt.percent(move));
    const trend = move > 0 ? 'up' : move < 0 ? 'down' : 'flat';
    mini = el('div', `mini ${trend}`, sparkline(quote.month, quote.monthDates, `${code}: ${label}`), el('span', '', label));
  }
  const metaLine = el('div', 'muted', meta);
  if (quote) metaLine.title = `${t('fetchedAt')} ${fmt.time(quote.fetchedAt)}`;
  const line = el('div', 'alertline');
  showAlert(line, alert);
  li.append(...[head, mini, flags, metaLine, line].filter(Boolean));
  return li;
}

async function render() {
  const asked = market;
  await keyCard($('keyCard'), market, render);
  const reply = await send({ type: 'list', market });
  if (asked !== market) return; // the user switched tabs while this list was loading
  $('loading').hidden = true;
  if (!reply.ok) return showError(reply);
  const items = reply.data.filter((w) => !removed.has(w.symbol));
  $('list').replaceChildren(...items.map(row));
  $('empty').hidden = items.length > 0;
  if (items.length) $('ready').replaceChildren();
  else offer();
}

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.target.querySelector('button');
  submit.disabled = true;
  if (await add($('symbol').value)) $('symbol').value = '';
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
