import vi from '../_locales/vi/messages.json' with { type: 'json' };
import en from '../_locales/en/messages.json' with { type: 'json' };
import { ENABLED } from '../lib/edition.js';
import { UNITS, defaultUnit, scale } from '../lib/units.js';

// chrome.i18n only follows the browser's language, so the pages read the same files themselves.
const LANGUAGES = { vi: 'Tiếng Việt', en: 'English' };
const saved = (await chrome.storage.local.get('lang')).lang;
export const locale = LANGUAGES[saved] ? saved : chrome.i18n.getUILanguage().startsWith('vi') ? 'vi' : 'en';
const messages = locale === 'vi' ? vi : en;
export const unit = defaultUnit((await chrome.storage.local.get('unit')).unit, locale);
let rate = (await chrome.storage.local.get('usdvnd')).usdvnd;
let current = { k: 1, label: 'unit_vnd' };
// Call before showing a market's prices: it sets what fmt multiplies by and what {unit} says.
export function useMarket(market) {
  current = scale(market, unit, rate);
  return current.k;
}

export function t(key, ...subs) {
  const entry = messages[key];
  if (!entry) return key;
  return entry.message.replaceAll('{unit}', () => messages[current.label].message).replace(/\$(\w+)\$/g, (_, name) => subs[Number(entry.placeholders[name].content.slice(1)) - 1]);
}
export const $ = (id) => document.getElementById(id);

// The selected market is remembered; a page link may force one with ?m=.
export async function currentMarket(ids = ENABLED) {
  const asked = new URLSearchParams(location.search).get('m') ?? (await chrome.storage.local.get('market')).market;
  return ids.includes(asked) ? asked : ids[0];
}

export function marketTabs(node, current, choose, ids = ENABLED) {
  node.hidden = ids.length < 2;
  node.setAttribute('aria-label', t('markets'));
  node.replaceChildren(...ids.map((id) => {
    const tab = button('', t(`market_${id}`), async () => {
      if (tab.getAttribute('aria-pressed') === 'true') return;
      await chrome.storage.local.set({ market: id });
      choose(id);
    });
    tab.setAttribute('aria-pressed', String(id === current));
    return tab;
  }));
}

// Required credit for the sources that ask for one.
export function credit(node, market) {
  const link = (href, text) => Object.assign(el('a', '', text), { href, target: '_blank', rel: 'noreferrer' });
  const parts = {
    crypto: () => [t('creditCrypto'), ' ', link('https://coinmetrics.io', 'Coin Metrics'), ', ', link('https://creativecommons.org/licenses/by-nc/4.0/', 'CC BY-NC 4.0')],
    us: () => [t('creditUs'), ' ', link('https://www.tiingo.com', 'Tiingo')],
  };
  node.replaceChildren(...(parts[market]?.() ?? []));
}

export function translate(root = document) {
  document.documentElement.lang = locale;
  for (const node of root.querySelectorAll('[data-i18n]')) node.textContent = t(node.dataset.i18n);
  const qr = document.querySelector('.coffee img');
  if (qr) {
    qr.alt = t('coffeeAlt');
    // The popup is short: bring the opened code into sight.
    qr.parentElement.addEventListener('toggle', (e) => e.target.open && qr.scrollIntoView({ block: 'nearest' }));
  }
  const units = $('unit');
  units.setAttribute('aria-label', t('currencyUnit'));
  units.replaceChildren(...UNITS.map((code) => new Option(code, code, false, code === unit)));
  units.addEventListener('change', async () => {
    await chrome.storage.local.set({ unit: units.value });
    location.reload();
  });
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
// Coins worth fractions of a cent must not show as zero.
const tiny = new Intl.NumberFormat(locale, { maximumSignificantDigits: 4 });
const tinySigned = new Intl.NumberFormat(locale, { maximumSignificantDigits: 3, signDisplay: 'exceptZero' });
// Gold in VND runs to nine digits: decimals would only crowd the row.
const whole = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 });
const wholeSigned = new Intl.NumberFormat(locale, { maximumFractionDigits: 0, signDisplay: 'exceptZero' });
const huge = (n) => Math.abs(n) >= 100_000;
const small = (n) => n !== 0 && Math.abs(n) < 1;
const percent = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 1, signDisplay: 'exceptZero' });
const share = new Intl.NumberFormat(locale, { style: 'percent', maximumFractionDigits: 0 });
const monthName = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
const day = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });

export const fmt = {
  price: (value) => { const n = value * current.k; return (small(n) ? tiny : huge(n) ? whole : price).format(n); },
  signed: (value) => { const n = value * current.k; return (small(n) ? tinySigned : huge(n) ? wholeSigned : signed).format(n); },
  percent: (n) => percent.format(n),
  share: (n) => share.format(n),
  month: (m) => monthName.format(Date.UTC(2000, m - 1, 1)),
  date: (iso) => day.format(Date.parse(iso)),
  time: (ms) => new Date(ms).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }),
};

const ERRORS = {
  'unknown-symbol': 'errorUnknownSymbol', 'invalid-symbol': 'errorInvalidSymbol', duplicate: 'errorDuplicate',
  full: 'errorFull', network: 'errorNetwork', 'no-key': 'errorNoKey', 'bad-key': 'errorBadKey', 'rate-limit': 'errorRateLimit', 'invalid-key': 'errorInvalidKey', 'invalid-range': 'errorInvalidRange', 'bad-payload': 'errorBadPayload', 'storage-full': 'errorStorageFull', 'invalid-holding': 'errorInvalidHolding', 'invalid-backup': 'errorInvalidBackup',
};
export const errorText = (kind) => t(ERRORS[kind] ?? 'errorUnknown');

export async function send(message) {
  try {
    return (await chrome.runtime.sendMessage(message)) ?? { ok: false, error: 'unknown' };
  } catch {
    return { ok: false, error: 'unknown' };
  }
}

// The stored rate is used at once and refreshed for next time; only the very first page waits for it.
const fresh = send({ type: 'usdvnd' });
if (!rate) rate = (await fresh).data;
