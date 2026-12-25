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

async function remove(symbol, keepHistory) {
  showError(await send({ type: 'remove', symbol, keepHistory }));
  await render();
}

// Inline choice instead of confirm(): keep or delete the stored history.
function askRemove(li, symbol) {
  if (li.querySelector('.confirm')) return;
  const box = el('div', 'confirm', el('span', '', t('removeAsk')),
    button('danger', t('removeDelete'), () => remove(symbol, false)),
    button('', t('removeKeep'), () => remove(symbol, true)),
    button('', t('cancel'), () => box.remove()));
  li.append(box);
  box.querySelector('button').focus();
}

function row({ symbol, exchange, quote, stale, status, noRecentTrade }) {
  const li = el('li', stale ? 'stale' : '');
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
  const x = button('remove', '×', () => askRemove(li, symbol));
  x.setAttribute('aria-label', `${t('remove')} ${code}`);
  head.append(figures, x);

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
  li.append(...[head, mini, flags, metaLine].filter(Boolean));
  return li;
}

async function render() {
  const asked = market;
  await keyCard($('keyCard'), market, render);
  const reply = await send({ type: 'list', market });
  if (asked !== market) return; // the user switched tabs while this list was loading
  $('loading').hidden = true;
  if (!reply.ok) return showError(reply);
  $('list').replaceChildren(...reply.data.map(row));
  $('empty').hidden = reply.data.length > 0;
  if (reply.data.length) $('ready').replaceChildren();
  else offer();
}

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.target.querySelector('button');
  submit.disabled = true;
  if (await add($('symbol').value)) $('symbol').value = '';
  submit.disabled = false;
});

setup();
render();
