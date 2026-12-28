import vi from '../_locales/vi/messages.json' with { type: 'json' };
import en from '../_locales/en/messages.json' with { type: 'json' };
import { ENABLED } from '../lib/edition.js';
import { shownSections } from '../lib/sections.js';
import { GOODS } from '../sources/worldbank.js';
import { UNITS, defaultUnit, scale } from '../lib/units.js';
import { referenceCode } from './goodcodes.js';

// chrome.i18n only follows the browser's language, so the pages read the same files themselves.
const LANGUAGES = { vi: 'Tiếng Việt', en: 'English' };
const saved = (await chrome.storage.local.get('lang')).lang;
export const locale = LANGUAGES[saved] ? saved : chrome.i18n.getUILanguage().startsWith('vi') ? 'vi' : 'en';
const messages = locale === 'vi' ? vi : en;
export const unit = defaultUnit((await chrome.storage.local.get('unit')).unit, locale);
let rate = (await chrome.storage.local.get('usdvnd')).usdvnd;
let current = { k: 1, label: 'unit_vnd' };
export const shown = shownSections(ENABLED, (await chrome.storage.local.get('hiddenSections')).hiddenSections);
// Goods have long codes: pages show these names instead.
export const goodNames = () => Object.fromEntries(Object.keys(GOODS).map((code) => [code, t(`good_${code}`)]));

// Which reference codes to show for goods; chosen in Settings.
export const codeSet = (await chrome.storage.local.get('codes')).codes === 'intl' ? 'intl' : 'mxv';
export const goodRef = (good) => referenceCode(good, codeSet);
// Goods can be typed by name, reference code or their own key.
export const goodCode = (text, names) => {
  const typed = text.trim().toLowerCase();
  return Object.keys(names).find((good) => [names[good], goodRef(good)].some((word) => word?.toLowerCase() === typed)) ?? text.trim();
};
// "USD/tonne": the chosen currency per the good's own unit.
export const unitLabel = (per) => (per ? `${current.label === 'unit_vnd' ? 'VND' : 'USD'}/${t(`per_${per}`)}` : '');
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
export async function currentMarket(ids = shown) {
  const asked = new URLSearchParams(location.search).get('m') ?? (await chrome.storage.local.get('market')).market;
  return ids.includes(asked) ? asked : ids[0];
}

export function marketTabs(node, current, choose, ids = shown, names = 'market') {
  node.hidden = ids.length < 2;
  node.setAttribute('aria-label', t('markets'));
  node.replaceChildren(...ids.map((id) => {
    const tab = button('', t(`${names}_${id}`), async () => {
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
    commodity: () => [t('creditCommodity'), ' ', link('https://datacatalog.worldbank.org/search/dataset/0038238/commodity-prices-history-and-projections', 'World Bank Commodity Price Data'), ', ', link('https://creativecommons.org/licenses/by/4.0/', 'CC BY 4.0')],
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
  // Only the detail page holds the currency and language choices.
  const units = $('unit');
  if (!units) return;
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
const monthYear = new Intl.DateTimeFormat(locale, { month: 'short', year: 'numeric', timeZone: 'UTC' });

export const fmt = {
  price: (value) => { const n = value * current.k; return (small(n) ? tiny : huge(n) ? whole : price).format(n); },
  signed: (value) => { const n = value * current.k; return (small(n) ? tinySigned : huge(n) ? wholeSigned : signed).format(n); },
  percent: (n) => percent.format(n),
  share: (n) => share.format(n),
  month: (m) => monthName.format(Date.UTC(2000, m - 1, 1)),
  date: (iso) => day.format(Date.parse(iso)),
  monthYear: (iso) => monthYear.format(Date.parse(iso)),
  time: (ms) => new Date(ms).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }),
};

const ERRORS = {
  'unknown-symbol': 'errorUnknownSymbol', 'invalid-symbol': 'errorInvalidSymbol', duplicate: 'errorDuplicate',
  full: 'errorFull', network: 'errorNetwork', 'no-key': 'errorNoKey', 'bad-key': 'errorBadKey', 'rate-limit': 'errorRateLimit', 'invalid-key': 'errorInvalidKey', 'invalid-range': 'errorInvalidRange', 'bad-payload': 'errorBadPayload', 'storage-full': 'errorStorageFull', 'invalid-trade': 'errorInvalidTrade', oversell: 'errorOversell', 'too-many-trades': 'errorTooManyTrades', 'invalid-backup': 'errorInvalidBackup',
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

function glyph(d) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  for (const [k, v] of Object.entries({ viewBox: '0 0 24 24', width: 13, height: 13, fill: 'none', stroke: 'currentColor', 'stroke-width': 1.5, 'aria-hidden': 'true' })) svg.setAttribute(k, v);
  const path = document.createElementNS(ns, 'path');
  path.setAttribute('d', d);
  svg.append(path);
  return svg;
}

// Copies a code for looking it up elsewhere. `withText` shows the code inside the button.
export function copyButton(code, withText = false) {
  const COPY = 'M9 9h11v11H9zM5 15H4V4h11v1';
  const icon = el('span', 'copyicon', glyph(COPY));
  const node = button('copy', '', async () => {
    await navigator.clipboard.writeText(code);
    icon.replaceChildren(glyph('M5 12l5 5L19 7'));
    node.title = t('copied');
    setTimeout(() => { icon.replaceChildren(glyph(COPY)); node.title = t('copyCode'); }, 1200);
  });
  node.append(...(withText ? [el('span', '', code), icon] : [icon]));
  node.dataset.code = code;
  node.title = t('copyCode');
  node.setAttribute('aria-label', `${t('copyCode')} ${code}`);
  return node;
}
