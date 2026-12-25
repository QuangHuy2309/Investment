const t = (key) => chrome.i18n.getMessage(key) || key;
const $ = (id) => document.getElementById(id);

document.documentElement.lang = chrome.i18n.getUILanguage();
for (const node of document.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);

const ERRORS = {
  'unknown-symbol': 'errorUnknownSymbol', 'invalid-symbol': 'errorInvalidSymbol', duplicate: 'errorDuplicate',
  full: 'errorFull', network: 'errorNetwork', 'bad-payload': 'errorBadPayload',
};

async function send(message) {
  const reply = await chrome.runtime.sendMessage(message);
  $('error').textContent = reply.ok ? '' : t(ERRORS[reply.error] ?? 'errorUnknown');
  return reply;
}

// Fetched values are written with textContent only.
function el(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  node.textContent = text;
  return node;
}

const signed = (n) => `${n > 0 ? '+' : ''}${n.toFixed(2)}`;
const time = (ms) => new Date(ms).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' });

function row({ symbol, exchange, quote, stale }) {
  const li = el('li', stale ? 'stale' : '', '');
  const head = el('div', 'head', '');
  head.append(el('strong', '', symbol), el('span', 'meta', exchange === 'unknown' ? '' : exchange));
  if (quote) {
    head.append(el('span', 'price', quote.price.toFixed(2)));
    if (quote.change !== null) {
      const trend = quote.change > 0 ? 'up' : quote.change < 0 ? 'down' : '';
      head.append(el('span', trend, `${signed(quote.change)} (${signed(quote.changePct)}%)`));
    }
  }
  const remove = el('button', 'remove', '×');
  remove.ariaLabel = `${t('remove')} ${symbol}`;
  remove.addEventListener('click', async () => {
    await send({ type: 'remove', symbol, keepHistory: false });
    await render();
  });
  head.append(remove);

  const detail = quote
    ? [
        stale ? t('stale') : t('delayed'),
        `${t('barTime')} ${quote.barTime ? time(quote.barTime) : quote.barDate}`,
        `${t('source')} ${quote.source.toUpperCase()} · ${time(quote.fetchedAt)}`,
      ].join(' · ')
    : t('noPrice');
  li.append(head, el('div', 'meta', detail));
  return li;
}

async function render() {
  const reply = await chrome.runtime.sendMessage({ type: 'list' });
  if (!reply.ok) {
    $('error').textContent = t('errorUnknown');
    return;
  }
  $('list').replaceChildren(...reply.data.map(row));
  $('empty').hidden = reply.data.length > 0;
}

$('add').addEventListener('submit', async (event) => {
  event.preventDefault();
  const button = event.target.querySelector('button');
  button.disabled = true;
  const reply = await send({ type: 'add', symbol: $('symbol').value });
  button.disabled = false;
  if (reply.ok) {
    $('symbol').value = '';
    await render();
  }
});

render();
