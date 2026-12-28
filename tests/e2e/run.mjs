// Loads the unpacked extension in headless Edge against live data and checks US1-US4.
// Usage: node tests/e2e/run.mjs [vi|en] [light|dark]. Screenshots go to tests/e2e/out/.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { build } from '../../scripts/package.mjs';

const [lang = 'vi', scheme = 'light'] = process.argv.slice(2);
const EDGE = process.env.EDGE_PATH ?? 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';
const EXT = fileURLToPath(new URL('../../extension', import.meta.url));
const OUT = fileURLToPath(new URL('./out/', import.meta.url));
mkdirSync(OUT, { recursive: true });
const profile = mkdtempSync(join(tmpdir(), 'vnstock-'));
// SSI answers 403 to the headless user agent, so present the normal one.
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/150.0.0.0 Safari/537.36 Edg/150.0.0.0';
const browser = spawn(EDGE, ['--headless=new', `--user-agent=${UA}`, `--lang=${lang}`, `--accept-lang=${lang}`,
  `--user-data-dir=${profile}`, '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--no-first-run', 'about:blank'],
{ stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'], env: { ...process.env, LANGUAGE: lang } });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let nextId = 0;
let buffer = '';
const pending = new Map();
const errors = [];
const requests = new Set();
browser.stdio[4].setEncoding('utf8');
browser.stdio[4].on('data', (chunk) => {
  const parts = (buffer + chunk).split('\0');
  buffer = parts.pop();
  for (const part of parts) {
    const message = JSON.parse(part);
    if (message.id) pending.get(message.id)?.(message);
    else if (message.method === 'Runtime.exceptionThrown') errors.push(message.params.exceptionDetails.exception?.description);
    else if (message.method === 'Log.entryAdded' && message.params.entry.level === 'error') errors.push(message.params.entry.text);
    else if (message.method === 'Network.requestWillBeSent') requests.add(message.params.request.url);
  }
});
const raw = (method, params = {}, sessionId) => new Promise((resolve) => {
  pending.set(++nextId, resolve);
  browser.stdio[3].write(`${JSON.stringify({ id: nextId, method, params, sessionId })}\0`);
});
const call = async (method, params, sessionId) => {
  const reply = await raw(method, params, sessionId);
  if (reply.error) throw new Error(`${method}: ${reply.error.message}`);
  return reply.result;
};

async function open(url, width, height) {
  const { targetId } = await call('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await call('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => call(method, params, sessionId);
  await cdp('Runtime.enable');
  await cdp('Log.enable');
  await cdp('Page.enable');
  await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile: false });
  await cdp('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: scheme }] });
  const run = async (expression) => {
    const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  };
  const goto = async (next) => { await cdp('Page.navigate', { url: next }); await sleep(800); };
  const until = async (expression, seconds = 40) => {
    for (let i = 0; i < seconds * 4; i++) {
      if (await run(expression).catch(() => false)) return;
      await sleep(250);
    }
    throw new Error(`timed out: ${expression}`);
  };
  const shot = async (name) => {
    const { data } = await cdp('Page.captureScreenshot', { captureBeyondViewport: true });
    writeFileSync(join(OUT, `${name}-${lang}-${scheme}.png`), Buffer.from(data, 'base64'));
  };
  await goto(url);
  return { run, goto, until, shot, cdp };
}

const send = (page, message) => page.run(`chrome.runtime.sendMessage(${JSON.stringify(message)})`);
const step = (name) => console.log(`ok - ${name}`);

try {
  const { id } = await call('Extensions.loadUnpacked', { path: EXT });
  const base = `chrome-extension://${id}/ui`;
  await sleep(1000);

  // Watch the service worker's network traffic for the whole run.
  const { targetInfos } = await call('Target.getTargets', { filter: [{ type: 'service_worker' }] });
  const worker = targetInfos.find((t) => t.url === `chrome-extension://${id}/background.js`);
  assert.ok(worker, 'service worker is running');
  const workerSession = (await call('Target.attachToTarget', { targetId: worker.targetId, flatten: true })).sessionId;
  await call('Network.enable', {}, workerSession);
  await call('Runtime.enable', {}, workerSession);

  const popup = await open(`${base}/popup.html`, 404, 600);
  await popup.until(`!document.getElementById('empty').hidden`);
  await popup.shot('popup-empty');
  const prefsPage = await open(`${base}/detail.html#settings`, 404, 1000);
  await prefsPage.until(`document.getElementById('unit').options.length === 2`);
  assert.equal(await prefsPage.run(`document.getElementById('unit').value`), lang === 'vi' ? 'VND' : 'USD');
  // Vietnamese steps read stored prices, so they run in VND.
  const useUnit = (value) => popup.run(`chrome.storage.local.set({ unit: '${value}' })`);
  await useUnit('VND');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`!document.getElementById('empty').hidden`);
  step('empty watchlist');

  // US stocks start hidden; ticking them asks for a key before anything is turned on.
  await popup.until(`document.querySelectorAll('#markets button').length === 4`);
  const usSettings = await open(`${base}/detail.html#settings`, 1000, 700);
  await usSettings.until(`document.querySelectorAll('#sections input').length === 5`);
  const usBox = `document.querySelector('#sections input[value=us]')`;
  assert.equal(await usSettings.run(`${usBox}.checked`), false, 'US is off by default');
  await usSettings.run(`${usBox}.click()`);
  await usSettings.until(`!!document.getElementById('apiKey')`);
  assert.equal(await usSettings.run(`${usBox}.checked`), false, 'not ticked until a key is saved');
  await usSettings.shot('us-key');
  await usSettings.run(`document.getElementById('apiKey').value = '${'k'.repeat(40)}'; document.querySelector('#usKey form').requestSubmit()`);
  await usSettings.until(`${usBox}.checked && !document.getElementById('apiKey') && chrome.storage.local.get('hiddenSections').then(({ hiddenSections }) => hiddenSections?.length === 0)`);
  // The rest of the run adds the key from the US tab, so take this one away again.
  assert.equal((await send(usSettings, { type: 'setKey', key: '' })).ok, true);
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#markets button').length === 5`);
  step('US stocks: hidden by default, turned on with a key');

  for (const symbol of ['FPT', 'SHS', 'VNM']) assert.equal((await send(popup, { type: 'add', market: 'vn', symbol })).ok, true, symbol);
  assert.equal((await send(popup, { type: 'add', market: 'vn', symbol: 'ZZZ' })).error, 'unknown-symbol');
  assert.equal((await send(popup, { type: 'add', market: 'vn', symbol: 'FPT' })).error, 'duplicate');
  assert.equal((await send(popup, { type: 'add', market: 'vn', symbol: 'a!' })).error, 'invalid-symbol');
  step('add, reject unknown, duplicate and invalid tickers');

  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 3`);
  const rows = await popup.run(`[...document.querySelectorAll('#list li')].map((li) => li.innerText)`);
  assert.ok(rows.every((r) => /\d/.test(r) && /SSI|DNSE/.test(r)), 'every row has a price and a source');
  assert.equal(await popup.run(`document.querySelectorAll('#list .mini polyline').length`), 3, 'mini chart per row');
  await popup.shot('popup');
  step('popup shows price, change and source');

  assert.equal(await popup.run(`document.querySelectorAll('#unit, #lang, .coffee').length`), 0, 'popup holds no preferences');
  assert.equal(await prefsPage.run(`document.querySelector('.coffee img').checkVisibility()`), false, 'QR hidden until opened');
  await prefsPage.run(`document.querySelector('.coffee summary').click()`);
  await prefsPage.until(`document.querySelector('.coffee img').naturalWidth > 0`);
  assert.ok(await prefsPage.run(`document.querySelector('.coffee img').alt.includes('VietQR')`), 'QR has a description');
  await prefsPage.shot('coffee');
  step('buy me a coffee opens the QR in settings');

  const other = lang === 'vi' ? 'en' : 'vi';
  const heading = () => prefsPage.run(`document.querySelector('h1').textContent`);
  const before = await heading();
  await prefsPage.run(`(() => { const s = document.getElementById('lang'); s.value = '${other}'; s.dispatchEvent(new Event('change')); })()`);
  await prefsPage.until(`document.documentElement.lang === '${other}' && document.querySelector('h1').textContent.length > 0`);
  assert.notEqual(await heading(), before, 'language switches');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.documentElement.lang === '${other}' && document.querySelectorAll('#list li').length === 3`);
  await popup.shot('popup-switched');
  await popup.run(`chrome.storage.local.set({ lang: '${lang}' })`);
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 3`);
  step('language can be switched and is remembered');

  const page = await open(`${base}/detail.html?s=FPT`, 1000, 900);
  await page.until(`document.querySelectorAll('#phases tr').length === 13`, 90);
  const info = await page.run(`({ quality: document.getElementById('quality').textContent,
    path: document.querySelector('#chart path.line')?.getAttribute('d').length,
    stats: document.querySelectorAll('#suggestion .stat').length,
    notice: document.querySelector('#stock .notice').offsetHeight,
    years: document.querySelectorAll('#years tr').length,
    overflow: document.documentElement.scrollWidth > innerWidth })`);
  assert.ok(info.path > 1000, 'price line drawn');
  assert.ok(info.stats === 4 || info.stats === 0);
  assert.ok(info.notice > 0, 'advice notice visible');
  assert.ok(info.years > 10, 'many years of history');
  assert.equal(info.overflow, false, 'no horizontal page scroll');
  console.log(`     ${info.quality}`);
  const checks = (await send(page, { type: 'export' })).data.prices.filter((p) => p.symbol === 'FPT' && p.date >= '2013-01-01');
  assert.ok(checks.filter((p) => p.check !== 'unchecked').length > 0.9 * checks.length, 'days since 2013 are compared with the second source');
  const lastYear = checks.slice(-250);
  assert.ok(lastYear.filter((p) => p.check === 'matched').length > 0.95 * lastYear.length, 'the last year matches');
  console.log(`     ${await page.run(`document.getElementById('suggestion').innerText.replace(/\\n+/g, ' | ')`)}`);
  await page.shot('detail');
  assert.equal(await page.run(`document.querySelectorAll('#suggestion .zone').length`), info.stats ? 2 : 0, 'buy and sell price ranges');
  await page.shot('zones');
  step('history, chart, suggestion, season tables');

  await page.run(`document.getElementById('back').click()`);
  await page.until(`location.hash === '#picks' && !document.getElementById('picks').hidden`);
  await page.goto(`${base}/detail.html?s=FPT`);
  await page.until(`document.querySelectorAll('#phases tr').length === 13`, 90);
  step('back button returns to the suggestions');

  await page.run(`document.querySelectorAll('#ranges button')[3].click()`);
  assert.equal(await page.run(`document.querySelectorAll('#ranges button[aria-pressed=true]').length`), 1);
  const box = await page.run(`(() => { document.getElementById('chart').scrollIntoView(); const r = document.querySelector('#chart svg').getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await page.cdp('Input.dispatchMouseEvent', { type: 'mouseMoved', ...box });
  assert.equal(await page.run(`document.querySelector('#chart .tip').hidden`), false, 'tooltip on hover');
  step('range buttons and hover tooltip');

  const narrow = await open(`${base}/detail.html?s=VNM`, 420, 800);
  await narrow.until(`document.querySelectorAll('#phases tr').length === 13`, 90);
  assert.equal(await narrow.run(`document.documentElement.scrollWidth > innerWidth`), false, 'no overflow when narrow');
  await narrow.shot('detail-narrow');
  step('narrow window');

  // The scheduled refresh only fetches while the market is open.
  const vnNow = new Date(Date.now() + 7 * 3600_000);
  const vnMinute = vnNow.getUTCHours() * 60 + vnNow.getUTCMinutes();
  const marketOpen = vnNow.getUTCDay() % 6 !== 0 && ((vnMinute >= 540 && vnMinute <= 690) || (vnMinute >= 780 && vnMinute <= 900));
  if (marketOpen) {
    const before = await page.run(`chrome.storage.local.get('quotes').then(({ quotes }) => quotes.FPT.fetchedAt)`);
    await page.run(`chrome.alarms.create('refresh', { delayInMinutes: 0.5 })`);
    await page.until(`chrome.storage.local.get('quotes').then(({ quotes }) => quotes.FPT.fetchedAt > ${before})`, 70);
    step('alarm refreshes quotes while the market is open');
  } else {
    console.log('skip - alarm refresh: market closed');
  }

  const exported = (await send(page, { type: 'export' })).data;
  assert.equal(exported.watchlist.length, 3);
  assert.ok(exported.prices.length > 5000);
  assert.ok(exported.prices.every((p) => p.close > 0 && ['matched', 'mismatch', 'unchecked'].includes(p.check)));
  step(`export: ${exported.prices.length} price rows`);

  // Offline: stored history stays readable and the failure is shown.
  await call('Network.emulateNetworkConditions', { offline: true, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, workerSession);
  // Keep the last quotes but age them, so the next list tries to refresh and fails.
  await popup.run(`chrome.storage.local.get('quotes').then(({ quotes }) => {
    for (const q of Object.values(quotes)) q.fetchedAt -= 3_600_000;
    return chrome.storage.local.set({ history: {}, quotes });
  })`);
  const offline = (await send(popup, { type: 'history', symbol: 'FPT' })).data;
  assert.equal(offline.error, 'network');
  assert.ok(offline.rows.length > 1000);
  const list = (await send(popup, { type: 'list', market: 'vn' })).data;
  assert.ok(list.every((i) => i.quote?.price > 0), 'last stored prices are still shown');
  const vn = new Date(Date.now() + 7 * 3600_000);
  const minute = vn.getUTCHours() * 60 + vn.getUTCMinutes();
  const open_ = vn.getUTCDay() % 6 !== 0 && ((minute >= 540 && minute <= 690) || (minute >= 780 && minute <= 900));
  if (open_) assert.ok(list.every((i) => i.stale), 'offline tickers are marked stale while the market is open');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 3`);
  await popup.shot('popup-offline');
  await call('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 }, workerSession);
  step('offline: stored data readable, marked stale');

  // Removing must not wait for downloads: make every price request take 8 seconds.
  await call('Runtime.evaluate', { expression: `(() => {
    globalThis.realFetch = globalThis.fetch;
    globalThis.fetch = async (...args) => { await new Promise((r) => setTimeout(r, 8000)); return globalThis.realFetch(...args); };
  })()` }, workerSession);
  await popup.run(`chrome.storage.local.get('quotes').then(({ quotes }) => {
    for (const q of Object.values(quotes)) q.fetchedAt -= 3_600_000;
    delete quotes.VNM.monthDates;
    return chrome.storage.local.set({ quotes });
  })`);
  await popup.run(`void chrome.runtime.sendMessage({ type: 'list', market: 'vn' })`);
  await sleep(500);
  // An "adjusted" record must go with its ticker.
  await popup.run(`new Promise((resolve) => { indexedDB.open('vnstock').onsuccess = (e) => {
    const tx = e.target.result.transaction('events', 'readwrite');
    tx.objectStore('events').add({ symbol: 'FPT' });
    tx.oncomplete = () => { e.target.result.close(); resolve(); };
  }; })`);
  const started = Date.now();
  for (const symbol of ['FPT', 'SHS']) assert.equal((await send(popup, { type: 'remove', symbol })).ok, true);
  assert.ok(Date.now() - started < 3000, `two removals took ${Date.now() - started} ms while a download was running`);
  await call('Runtime.evaluate', { expression: 'globalThis.fetch = globalThis.realFetch' }, workerSession);
  await sleep(10_000);
  const left = (await send(popup, { type: 'export' })).data;
  assert.deepEqual(left.watchlist.map((w) => w.symbol), ['VNM'], 'the late download does not bring rows back');
  assert.deepEqual([...new Set(left.prices.map((p) => p.symbol))], ['VNM'], 'history is deleted with the ticker');
  assert.ok(left.events.every((e) => e.symbol !== 'FPT'), 'events are deleted with the ticker');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 1`);
  await popup.run(`document.querySelector('#list li .remove:not(.bell)').click()`);
  assert.equal(await popup.run(`document.querySelectorAll('#list li').length`), 0, 'row goes at once, no question');
  step('remove several in a row, without asking, history deleted');
  assert.equal((await send(popup, { type: 'add', market: 'vn', symbol: 'VNM' })).ok, true);

  await popup.goto(`${base}/popup.html`);
  await popup.until(`!!document.querySelector('#list li')`);
  await popup.run(`document.querySelector('#list li .wallet').click()`);
  const trade = (type, qty, price) => popup.run(`(() => { const form = document.querySelector('.ledger form'); form.elements.type.value = '${type}'; form.elements.type.dispatchEvent(new Event('change')); form.elements.qty.value = '${qty}'; form.elements.price.value = '${price}'; form.requestSubmit(); })()`);
  await trade('buy', 12, 1);
  await popup.until(`document.querySelectorAll('.ledger .trades li').length === 1`);
  await trade('sell', 2, 3);
  await popup.until(`document.querySelectorAll('.ledger .trades li').length === 2 && /10 @ /.test(document.getElementById('list').textContent)`);
  await popup.shot('holding');
  const backup = (await send(popup, { type: 'export' })).data;
  assert.deepEqual(backup.trades.VNM.map((x) => [x.type, x.qty, x.price]), [['buy', 12, 1], ['sell', 2, 3]]);
  await send(popup, { type: 'remove', symbol: 'VNM' });
  assert.deepEqual((await send(popup, { type: 'import', backup })).data, { added: 1, skipped: 0 });
  // Trades outlive the removal, so the import leaves them alone.
  assert.deepEqual((await send(popup, { type: 'export' })).data.trades, backup.trades);
  step('trades show the holding and gain; removal and backup keep them');

  const picks = await open(`${base}/detail.html#picks`, 1150, 700);
  await picks.until(`!document.getElementById('picks').hidden`);
  await picks.until(`document.querySelectorAll('#options input').length > 30`);
  await picks.run(`document.querySelector('#picker summary').click()`);
  await picks.shot('picker');
  await picks.run(`document.getElementById('selTop').click(); document.getElementById('apply').click()`);
  await picks.until(`!document.getElementById('apply').disabled`, 240);
  const table = await picks.run(`[...document.querySelectorAll('#ranking tr')].map((r) => [...r.cells].map((c) => c.textContent).join(' | '))`);
  assert.equal(table.length, 11, 'only the ticked tickers are ranked');
  console.log(table.map((r) => `     ${r}`).join('\n'));
  assert.ok(await picks.run(`document.querySelectorAll('#ranking polyline').length`) >= 10, 'price chart per row');
  assert.ok(await picks.run(`document.querySelectorAll('#ranking rect').length`) >= 120, 'month columns per row');
  assert.equal(await picks.run(`document.documentElement.scrollWidth > innerWidth`), false, 'no page overflow');
  assert.ok(await picks.run(`(() => { const box = document.getElementById('ranking').parentElement; return box.scrollWidth <= box.clientWidth; })()`), 'ranking table fits');
  await picks.shot('picks');
  step('pick the 10 largest and rank suggestions');

  await picks.run(`document.querySelector('#options input[value=VIC]').click(); document.getElementById('apply').click()`);
  await picks.until(`!document.getElementById('apply').disabled && document.querySelectorAll('#ranking tr').length === 10`, 90);
  assert.ok((await send(picks, { type: 'list', market: 'vn' })).data.some((w) => w.symbol === 'VIC'), 'unticked ticker stays on the watchlist');
  step('unticking hides a ticker without removing it');

  // Crypto tab: live data from Coin Metrics, in its own unit.
  await useUnit('USD');
  await popup.goto(`${base}/popup.html`);
  const tab = (page, index) => page.run(`document.querySelectorAll('#markets button')[${index}].click()`);
  await popup.until(`document.querySelectorAll('#markets button').length === 5`);
  await tab(popup, 2);
  await popup.until(`document.querySelectorAll('#ready button').length === 8`);
  await popup.shot('crypto-empty');
  await popup.run(`document.querySelector('#ready button').click()`);
  await popup.until(`document.querySelectorAll('#list li').length === 1`);
  assert.equal((await send(popup, { type: 'add', market: 'crypto', symbol: 'DOGE' })).ok, true);
  assert.equal((await send(popup, { type: 'add', market: 'crypto', symbol: 'ZZZZZ' })).error, 'unknown-symbol');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 2`);
  const coins = (await send(popup, { type: 'list', market: 'crypto' })).data;
  assert.deepEqual(coins.map((c) => c.symbol), ['CRYPTO:BTC', 'CRYPTO:DOGE']);
  assert.ok(coins.every((c) => !c.stale && !c.noRecentTrade), 'coins trade every day');
  assert.match(await popup.run(`document.getElementById('list').textContent`), /0[.,]0\d{3}/, 'small price is not shown as zero');
  assert.match(await popup.run(`document.getElementById('credit').textContent`), /CC BY-NC 4\.0/);
  await popup.shot('crypto');
  step('crypto tab: quick add, live prices, small prices, attribution');

  // Price alerts on the live crypto price.
  assert.equal((await send(popup, { type: 'setAlert', symbol: 'CRYPTO:BTC', low: 5, high: 4 })).error, 'invalid-range');
  await popup.run(`document.querySelector('#list li .bell').click()`);
  await popup.run(`(() => { const [from, to] = document.querySelectorAll('.alertform input'); from.value = '1'; to.value = '10000000'; document.querySelector('.alertform').requestSubmit(); })()`);
  await popup.until(`!!document.querySelector('.alertline.hit')`);
  assert.deepEqual(Object.keys(await popup.run(`chrome.notifications.getAll()`)), ['alert:CRYPTO:BTC']);
  assert.equal(await popup.run(`chrome.action.getBadgeText({})`), '1');
  assert.ok(await popup.run(`chrome.alarms.get('alerts').then(Boolean)`), 'checked on a timer');
  await popup.shot('alert-hit');
  await popup.run(`document.querySelector('#list li .bell').click()`);
  await popup.shot('alert-form');
  await popup.run(`chrome.notifications.clear('alert:CRYPTO:BTC')`);
  assert.equal((await send(popup, { type: 'setAlert', symbol: 'CRYPTO:BTC', low: 1, high: 2 })).ok, true);
  await popup.until(`chrome.storage.local.get('alerts').then(({ alerts }) => alerts['CRYPTO:BTC'].checkedAt > 0)`);
  assert.deepEqual(Object.keys(await popup.run(`chrome.notifications.getAll()`)), [], 'out of range is silent');
  assert.equal((await send(popup, { type: 'setAlert', symbol: 'CRYPTO:BTC', low: '', high: '' })).ok, true);
  assert.equal(await popup.run(`chrome.alarms.get('alerts').then(Boolean)`), false, 'no alerts, no timer');
  step('price alert: notifies in range, silent outside, timer only while needed');

  const coin = await open(`${base}/detail.html?s=CRYPTO:BTC`, 1000, 900);
  await coin.until(`document.querySelectorAll('#phases tr').length === 13`, 90);
  assert.equal(await coin.run(`document.querySelectorAll('#recent th').length`), 2, 'close only');
  assert.ok(await coin.run(`document.querySelectorAll('#years tr').length`) > 12, 'long history');
  assert.match(await coin.run(`document.getElementById('priceTitle').textContent`), /US dollars|đô la Mỹ/);
  assert.doesNotMatch(await coin.run(`document.getElementById('stock').textContent`), /thousand VND|nghìn đồng/);
  await coin.shot('crypto-detail');
  const coinPicks = await open(`${base}/detail.html?m=crypto#picks`, 1150, 700);
  await coinPicks.until(`document.querySelectorAll('#ranking tr').length === 3`, 90);
  assert.equal(await coinPicks.run(`document.documentElement.scrollWidth > innerWidth`), false);
  await coinPicks.shot('crypto-picks');
  step('crypto history, suggestion and ranking');

  // International tab. No Tiingo key exists here, so Tiingo replies are stubbed in the service worker.
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#markets button').length === 5`);
  await tab(popup, 1);
  await popup.until(`!!document.getElementById('apiKey')`);
  assert.equal((await send(popup, { type: 'add', market: 'us', symbol: 'AAPL' })).error, 'no-key');
  assert.equal((await send(popup, { type: 'setKey', key: 'short' })).error, 'invalid-key');
  await popup.shot('us-nokey');
  await call('Runtime.evaluate', { expression: `(() => {
    const real = globalThis.fetch;
    globalThis.tiingoCalls = [];
    globalThis.fetch = async (url, options) => {
      const u = new URL(url, location.href); // the browser fetches notification icons by relative path
      if (u.host !== 'api.tiingo.com') return real(url, options);
      globalThis.tiingoCalls.push({ url: String(url), auth: options.headers?.Authorization });
      const reply = (body) => new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json' } });
      if (u.pathname.startsWith('/iex/')) return reply([{ tngoLast: 190.5, timestamp: new Date(Date.now() - 86400000).toISOString() }]);
      if (!u.pathname.endsWith('/prices')) return reply({ exchangeCode: 'NASDAQ' });
      const rows = [];
      for (let t = Math.max(Date.parse(u.searchParams.get('startDate')), Date.parse('2016-01-04')); t < Date.now() - 86400000; t += 86400000) {
        const d = new Date(t);
        if (d.getUTCDay() % 6 === 0) continue;
        const c = 100 + (t - Date.parse('2016-01-04')) / 86400000 / 40 + 8 * Math.sin(d.getUTCMonth() / 2);
        rows.push({ date: d.toISOString(), adjOpen: c, adjHigh: c + 1, adjLow: c - 1, adjClose: c, adjVolume: 1000 });
      }
      return reply(rows);
    };
  })()` }, workerSession);
  await popup.run(`(() => { document.getElementById('apiKey').value = '${'k'.repeat(40)}'; document.querySelector('#keyCard form').requestSubmit(); })()`);
  await popup.until(`!document.getElementById('apiKey') && document.querySelectorAll('#ready button').length === 8`);
  await popup.run(`[...document.querySelectorAll('#ready button')].find((b) => b.textContent === 'AAPL').click()`);
  await popup.until(`document.querySelectorAll('#list li').length === 1`);
  await popup.shot('us');
  const calls = (await call('Runtime.evaluate', { expression: 'globalThis.tiingoCalls', returnByValue: true }, workerSession)).result.value;
  assert.ok(calls.length >= 3 && calls.every((c) => c.auth === `Token ${'k'.repeat(40)}` && !c.url.includes('kkk')), 'key only in the header');
  const usPage = await open(`${base}/detail.html?s=US:AAPL`, 1000, 900);
  await usPage.until(`document.querySelectorAll('#phases tr').length === 13`, 90);
  await usPage.shot('us-detail');
  assert.ok(!(await usPage.run(`document.body.textContent`)).includes('kkk'), 'key is never shown');
  const dump = JSON.stringify((await send(usPage, { type: 'export' })).data);
  assert.ok(dump.includes('US:AAPL') && !dump.includes('kkk'), 'export has no key');
  step('international tab: key card, header-only key, price, history (stubbed)');

  const vnList = (await send(popup, { type: 'list', market: 'vn' })).data;
  assert.ok(vnList.length > 3 && vnList.every((w) => !w.symbol.includes(':')), 'Vietnam list holds only bare tickers');
  step('Vietnam watchlist keeps its old keys beside the other markets');

  await useUnit('VND');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#markets button').length === 5`);
  await tab(popup, 3);
  await popup.until(`document.querySelectorAll('#ready button').length === 8`);
  for (const symbol of ['USD', 'XAU', 'KRW', 'SJC']) assert.equal((await send(popup, { type: 'add', market: 'fx', symbol })).ok, true, symbol);
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 4`);
  const rates = (await send(popup, { type: 'list', market: 'fx' })).data;
  assert.ok(rates[0].quote.price > 10_000 && rates[1].quote.price > 50_000_000 && rates[2].quote.price < 100, JSON.stringify(rates.map((r) => r.quote.price)));
  assert.ok(rates.every((r) => !r.stale && !r.noRecentTrade));
  assert.ok(rates[3].quote.price > 50_000_000 && rates[3].quote.bid < rates[3].quote.price, 'SJC bar, sell above buy-back');
  await popup.shot('fx');
  await useUnit('USD');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`/1[.,]00/.test(document.querySelector('#list .price')?.textContent ?? '')`);
  await popup.shot('fx-usd');
  step('currencies and gold in VND, then in USD');

  // Commodities: live World Bank workbook.
  await useUnit('USD');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#markets button').length === 5`);
  await tab(popup, 4);
  await popup.until(`document.querySelectorAll('#ready button').length === 8 && document.getElementById('tickerList').options.length === 26`);
  await popup.shot('commodity-empty');
  // One typed by name, one by code.
  const typedName = await popup.run(`[...document.getElementById('tickerList').options].find((o) => o.value === 'LRC').textContent`);
  await popup.run(`document.getElementById('symbol').value = ${JSON.stringify(typedName)}; document.getElementById('add').requestSubmit()`);
  await popup.until(`document.querySelectorAll('#list li').length === 1`);
  assert.equal((await send(popup, { type: 'add', market: 'commodity', symbol: 'OIL_BRENT' })).ok, true);
  assert.equal(await popup.run(`document.querySelector('#list .copy').dataset.code`), 'LRC');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 2`);
  const goods = (await send(popup, { type: 'list', market: 'commodity' })).data;
  assert.ok(goods.every((g) => g.quote.price > 0 && g.quote.unit && !g.stale && !g.noRecentTrade && g.status === 'active'), JSON.stringify(goods.map((g) => g.quote)));
  assert.match(await popup.run(`document.getElementById('list').textContent`), /World Bank/);
  assert.match(await popup.run(`document.getElementById('credit').textContent`), /CC BY 4\.0/);
  console.log(`     ${(await popup.run(`[...document.querySelectorAll('#list li')].map((li) => li.innerText.replace(/\\n+/g, ' | '))`)).join('\n     ')}`);
  await popup.shot('commodity');
  const good = await open(`${base}/detail.html?s=COMMODITY:COFFEE_ROBUSTA`, 1000, 900);
  await good.until(`document.querySelectorAll('#phases tr').length === 13`, 90);
  assert.equal(await good.run(`document.querySelectorAll('#recent th').length`), 2);
  assert.ok(await good.run(`document.querySelectorAll('#years tr').length`) > 60, 'history since 1960');
  console.log(`     ${await good.run(`document.getElementById('quality').textContent`)}`);
  console.log(`     ${await good.run(`document.getElementById('suggestion').innerText.replace(/\\n+/g, ' | ')`)}`);
  await good.shot('commodity-detail');
  const goodPicks = await open(`${base}/detail.html?m=commodity#picks`, 1150, 700);
  await goodPicks.until(`document.querySelectorAll('#ranking tr').length === 3`, 90);
  assert.equal(await goodPicks.run(`document.documentElement.scrollWidth > innerWidth`), false);
  await goodPicks.shot('commodity-picks');
  step('commodities: typed by name or code, code shown, monthly price with unit, history and ranking');

  // Reference codes: MXV unless the international set is picked.
  const codes = await open(`${base}/detail.html#settings`, 1000, 900);
  await codes.until(`document.querySelector('input[name=codes][value=mxv]').checked`);
  await codes.run(`document.querySelector('input[name=codes][value=intl]').click()`);
  await codes.until(`chrome.storage.local.get('codes').then(({ codes }) => codes === 'intl')`);
  await codes.shot('codes');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelector('#list .copy')?.dataset.code === 'RC'`);
  await popup.run(`chrome.storage.local.set({ codes: 'mxv' })`);
  step('commodity codes: MXV or international, chosen in settings');

  // Settings: hide, keep data, show again; the last one cannot be unticked.
  const prefs = await open(`${base}/detail.html#settings`, 1000, 700);
  await prefs.until(`document.querySelectorAll('#sections input').length === 5`);
  const click = (id) => prefs.run(`document.querySelector('#sections input[value=${id}]').click()`);
  await click('commodity');
  await prefs.until(`document.getElementById('sectionStatus') && chrome.storage.local.get('hiddenSections').then(({ hiddenSections }) => hiddenSections?.length === 1)`);
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#markets button').length === 4`);
  assert.deepEqual((await send(popup, { type: 'list', market: 'commodity' })).data, []);
  await click('commodity');
  await prefs.until(`chrome.storage.local.get('hiddenSections').then(({ hiddenSections }) => hiddenSections?.length === 0)`);
  assert.equal((await send(popup, { type: 'list', market: 'commodity' })).data.length, 2, 'list survives hiding');
  for (const id of ['vn', 'us', 'crypto', 'commodity']) {
    await click(id);
    await prefs.until(`!document.querySelector('#sections input[value=${id}]').checked`);
  }
  assert.equal(await prefs.run(`document.querySelector('#sections input[value=fx]').disabled`), true, 'last section stays');
  await prefs.shot('settings');
  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.getElementById('markets').hidden && document.querySelectorAll('#list li').length === 4`);
  const onlyData = await open(`${base}/detail.html#data`, 1000, 600);
  await onlyData.until(`document.querySelectorAll('#sections input').length === 5`);
  assert.equal(await onlyData.run(`document.getElementById('picks').hidden`), true);
  await send(popup, { type: 'setSections', hidden: [] });
  step('settings: hide and show sections, data kept, one always shown');

  const settings = await open(`${base}/detail.html#data`, 1000, 500);
  await settings.until(`!!document.getElementById('erase')`);
  await settings.run(`document.getElementById('erase').click(); document.getElementById('eraseYes').click()`);
  await settings.until(`document.getElementById('dataStatus').textContent.length > 0`);
  await settings.shot('data');
  assert.equal((await send(settings, { type: 'list', market: 'vn' })).data.length, 0);
  assert.equal((await send(settings, { type: 'export' })).data.prices.length, 0);
  assert.equal((await send(settings, { type: 'keyStatus' })).data.saved, false, 'erase removes the key');
  assert.equal(await settings.run(`document.querySelector('#sections input[value=us]').checked`), false, 'sections are back to default');
  step('erase all leaves nothing');

  // The public build: permitted sources only, whatever a page asks for.
  const publicDir = mkdtempSync(join(tmpdir(), 'vnstock-public-'));
  build(new URL('../../extension/', import.meta.url), pathToFileURL(`${publicDir}/`));
  const shipped = await call('Extensions.loadUnpacked', { path: publicDir });
  await sleep(1000);
  const pub = await open(`chrome-extension://${shipped.id}/ui/popup.html`, 404, 600);
  await pub.until(`document.querySelectorAll('#ready button').length === 8`);
  assert.equal(await pub.run(`document.querySelectorAll('#markets button').length`), 3, 'coins, currencies and commodities only');
  assert.equal((await send(pub, { type: 'add', market: 'vn', symbol: 'FPT' })).error, 'invalid-symbol');
  assert.equal((await send(pub, { type: 'add', market: 'us', symbol: 'AAPL' })).error, 'invalid-symbol');
  assert.equal((await send(pub, { type: 'add', market: 'crypto', symbol: 'BTC' })).ok, true);
  assert.equal((await send(pub, { type: 'add', market: 'commodity', symbol: 'COPPER' })).ok, true);
  await pub.shot('public');
  rmSync(publicDir, { recursive: true, force: true });
  step('public build offers only permitted sections');

  const hosts = [...new Set([...requests].filter((u) => u.startsWith('http')).map((u) => new URL(u).host))].sort();
  assert.ok(hosts.every((h) => ['iboard-api.ssi.com.vn', 'iboard-query.ssi.com.vn', 'services.entrade.com.vn', 'community-api.coinmetrics.io', 'cdn.jsdelivr.net', 'vang.today', 'www.worldbank.org', 'thedocs.worldbank.org'].includes(h)), String(hosts));
  step(`network: only ${hosts.join(', ')}`);

  // Offline failures above are expected network errors; anything else is a bug.
  const unexpected = errors.filter((e) => e && !/Failed to load resource|ERR_INTERNET_DISCONNECTED/.test(e));
  assert.deepEqual(unexpected, []);
  step('no script errors');
} finally {
  const gone = new Promise((r) => browser.on('exit', r));
  browser.kill();
  await gone;
  try { rmSync(profile, { recursive: true, force: true }); } catch { /* Edge may still hold a file */ }
}
