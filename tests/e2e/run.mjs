// Loads the unpacked extension in headless Edge against live data and checks US1-US4.
// Usage: node tests/e2e/run.mjs [vi|en] [light|dark]. Screenshots go to tests/e2e/out/.
import { spawn } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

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
  step('empty watchlist');

  for (const symbol of ['FPT', 'SHS', 'VNM']) assert.equal((await send(popup, { type: 'add', symbol })).ok, true, symbol);
  assert.equal((await send(popup, { type: 'add', symbol: 'ZZZ' })).error, 'unknown-symbol');
  assert.equal((await send(popup, { type: 'add', symbol: 'FPT' })).error, 'duplicate');
  assert.equal((await send(popup, { type: 'add', symbol: 'a!' })).error, 'invalid-symbol');
  step('add, reject unknown, duplicate and invalid tickers');

  await popup.goto(`${base}/popup.html`);
  await popup.until(`document.querySelectorAll('#list li').length === 3`);
  const rows = await popup.run(`[...document.querySelectorAll('#list li')].map((li) => li.innerText)`);
  assert.ok(rows.every((r) => /\d/.test(r) && /SSI|DNSE/.test(r)), 'every row has a price and a source');
  assert.equal(await popup.run(`document.querySelectorAll('#list .mini polyline').length`), 3, 'mini chart per row');
  await popup.shot('popup');
  step('popup shows price, change and source');

  const other = lang === 'vi' ? 'en' : 'vi';
  const heading = () => popup.run(`document.querySelector('h1').textContent`);
  const before = await heading();
  await popup.run(`(() => { const s = document.getElementById('lang'); s.value = '${other}'; s.dispatchEvent(new Event('change')); })()`);
  await popup.until(`document.documentElement.lang === '${other}' && document.querySelector('h1').textContent.length > 0`);
  assert.notEqual(await heading(), before, 'language switches');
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
  const list = (await send(popup, { type: 'list' })).data;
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

  await popup.run(`document.querySelector('#list li .remove').click()`);
  assert.equal(await popup.run(`document.querySelectorAll('.confirm button').length`), 3);
  await popup.shot('popup-remove');
  await popup.run(`document.querySelector('.confirm button').click()`);
  await popup.until(`document.querySelectorAll('#list li').length === 2`);
  step('remove asks about history, then removes');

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
  assert.ok((await send(picks, { type: 'list' })).data.some((w) => w.symbol === 'VIC'), 'unticked ticker stays on the watchlist');
  step('unticking hides a ticker without removing it');

  const settings = await open(`${base}/detail.html#data`, 1000, 500);
  await settings.until(`!!document.getElementById('erase')`);
  await settings.run(`document.getElementById('erase').click(); document.getElementById('eraseYes').click()`);
  await settings.until(`document.getElementById('dataStatus').textContent.length > 0`);
  await settings.shot('data');
  assert.equal((await send(settings, { type: 'list' })).data.length, 0);
  assert.equal((await send(settings, { type: 'export' })).data.prices.length, 0);
  step('erase all leaves nothing');

  const hosts = [...new Set([...requests].filter((u) => u.startsWith('http')).map((u) => new URL(u).host))].sort();
  assert.ok(hosts.every((h) => ['iboard-api.ssi.com.vn', 'iboard-query.ssi.com.vn', 'services.entrade.com.vn'].includes(h)), String(hosts));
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
