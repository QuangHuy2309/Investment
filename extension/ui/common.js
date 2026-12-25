export const locale = chrome.i18n.getUILanguage();
export const t = (key, ...subs) => chrome.i18n.getMessage(key, subs.map(String)) || key;
export const $ = (id) => document.getElementById(id);

export function translate(root = document) {
  document.documentElement.lang = locale;
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
}

// Fetched values only ever reach the page through textContent.
export function el(tag, className, ...children) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  node.append(...children.filter((c) => c !== null && c !== undefined && c !== ''));
  return node;
}

export function button(className, label, onClick) {
  const node = el('button', className, label);
  node.type = 'button';
  node.addEventListener('click', onClick);
  return node;
}

const price = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const signed = new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: 'exceptZero' });
const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
const monthName = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

export const fmt = {
  price: (n) => price.format(n),
  signed: (n) => signed.format(n),
  percent: (n) => percent.format(n),
  share: (n) => share.format(n),
  month: (m) => monthName.format(Date.UTC(2000, m - 1, 1)),
  date: (iso) => day.format(Date.parse(iso)),
  time: (ms) => new Date(ms).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }),
};

const ERRORS = {
  'unknown-symbol': 'errorUnknownSymbol', 'invalid-symbol': 'errorInvalidSymbol', duplicate: 'errorDuplicate',
  full: 'errorFull', network: 'errorNetwork', 'bad-payload': 'errorBadPayload', 'storage-full': 'errorStorageFull',
};
export const errorText = (kind) => t(ERRORS[kind] ?? 'errorUnknown');

export async function send(message) {
  try {
    return (await chrome.runtime.sendMessage(message)) ?? { ok: false, error: 'unknown' };
  } catch {
    return { ok: false, error: 'unknown' };
  }
}
