import { $, t, el, button, fmt, send, errorText, translate } from './common.js';
import { sparkline } from './charts.js';
import { POPULAR } from './tickers.js';

translate();
$('tickerList').append(...[...POPULAR].sort().map((code) => new Option('', code)));
$('symbol').placeholder = t('symbolHint');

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
  const link = el('a', 'symbol', symbol);
  link.href = `detail.html?s=${encodeURIComponent(symbol)}`;
  link.target = '_blank';
  link.title = t('details');
  const head = el('div', 'head', link, el('span', 'chip', exchange === 'unknown' ? '' : exchange));
  const figures = el('div', 'figures');
  if (quote) {
    figures.append(el('span', 'price', fmt.price(quote.price)));
    if (quote.change !== null) {
      const trend = quote.change > 0 ? 'up' : quote.change < 0 ? 'down' : 'flat';
      figures.append(el('span', `change ${trend}`, `${fmt.signed(quote.change)} (${fmt.percent(quote.changePct / 100)})`));
    }
  }
  const x = button('remove', '×', () => askRemove(li, symbol));
  x.setAttribute('aria-label', `${t('remove')} ${symbol}`);
  head.append(figures, x);

  const flags = el('div', 'flags',
    status === 'unavailable' ? el('span', 'badge warn', `⚠ ${t('unavailable')}`) : null,
    noRecentTrade && status !== 'unavailable' ? el('span', 'badge warn', `⚠ ${t('noRecentTrade')}`) : null,
    stale && status === 'stale' ? el('span', 'badge warn', `⚠ ${t('stale')}`) : null);
  const meta = quote
    ? `${t('delayed')} · ${quote.barTime ? fmt.time(quote.barTime) : fmt.date(quote.barDate)} · ${quote.source.toUpperCase()}`
    : t('noPrice');
  let mini = null;
  if (quote?.monthDates?.length > 1) {
    const move = quote.month.at(-1) / quote.month[0] - 1;
    const label = t('monthMove', fmt.percent(move));
    const trend = move > 0 ? 'up' : move < 0 ? 'down' : 'flat';
    mini = el('div', `mini ${trend}`, sparkline(quote.month, quote.monthDates, `${symbol}: ${label}`), el('span', '', label));
  }
  const metaLine = el('div', 'muted', meta);
  if (quote) metaLine.title = `${t('fetchedAt')} ${fmt.time(quote.fetchedAt)}`;
  li.append(...[head, mini, flags, metaLine].filter(Boolean));
  return li;
}

async function render() {
  const reply = await send({ type: 'list' });
  $('loading').hidden = true;
  if (!reply.ok) return showError(reply);
  $('list').replaceChildren(...reply.data.map(row));
  $('empty').hidden = reply.data.length > 0;
}

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const submit = event.target.querySelector('button');
  submit.disabled = true;
  $('error').textContent = '';
  const reply = await send({ type: 'add', symbol: $('symbol').value });
  submit.disabled = false;
  showError(reply);
  if (reply.ok) {
    $('symbol').value = '';
    await render();
  }
});

render();
