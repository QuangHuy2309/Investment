import vi from '../_locales/vi/messages.json' with { type: 'json' };
import en from '../_locales/en/messages.json' with { type: 'json' };

// chrome.i18n only follows the browser's language, so the pages read the same files themselves.
const LANGUAGES = { vi: 'Tiếng Việt', en: 'English' };
const saved = (await chrome.storage.local.get('lang')).lang;
export const locale = LANGUAGES[saved] ? saved : chrome.i18n.getUILanguage().startsWith('vi') ? 'vi' : 'en';
const messages = locale === 'vi' ? vi : en;

export function t(key, ...subs) {
  const entry = messages[key];
  if (!entry) return key;
  return entry.message.replace(/\$(\w+)\$/g, (_, name) => subs[Number(entry.placeholders[name].content.slice(1)) - 1]);
}
export const $ = (id) => document.getElementById(id);

export function translate(root = document) {
  document.documentElement.lang = locale;
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  const picker = $('lang');
  picker.setAttribute('aria-label', t('language'));
  picker.replaceChildren(...Object.entries(LANGUAGES).map(([code, name]) => new Option(name, code, false, code === locale)));
  picker.addEventListener('change', async () => {
    await chrome.storage.local.set({ lang: picker.value });
    location.reload();
  });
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
