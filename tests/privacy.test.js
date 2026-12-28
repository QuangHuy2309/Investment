import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, relative } from 'node:path';

const root = fileURLToPath(new URL('../extension/', import.meta.url));
const HOSTS = ['https://iboard-api.ssi.com.vn', 'https://iboard-query.ssi.com.vn', 'https://services.entrade.com.vn',
  'https://api.tiingo.com', 'https://community-api.coinmetrics.io', 'https://cdn.jsdelivr.net', 'https://vang.today',
  'https://www.worldbank.org', 'https://thedocs.worldbank.org'];
// Plain links the user may click (credit and key pages). The CSP blocks requests to them.
const LINKS = ['https://www.tiingo.com', 'https://coinmetrics.io', 'https://creativecommons.org', 'https://datacatalog.worldbank.org'];
const files = readdirSync(root, { recursive: true }).filter((f) => /\.(js|html|css|json)$/.test(f));
const read = (f) => readFileSync(join(root, f), 'utf8');

test('manifest asks only for what it needs', () => {
  const manifest = JSON.parse(read('manifest.json'));
  assert.deepEqual(manifest.permissions, ['storage', 'alarms', 'notifications']);
  assert.deepEqual(manifest.host_permissions, HOSTS.map((h) => `${h}/*`));
  assert.equal(manifest.externally_connectable, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.match(manifest.content_security_policy.extension_pages, new RegExp(`connect-src ${HOSTS.join(' ')}$`));
});

test('no other server, no eval, no HTML injection', () => {
  for (const file of files) {
    const text = read(file);
    for (const [url] of text.matchAll(/https?:\/\/[^\s'"`/;)$]+/g)) {
      assert.ok([...HOSTS, ...LINKS, 'http://www.w3.org'].includes(url), `${relative('.', file)}: ${url}`);
    }
    assert.doesNotMatch(text, /\beval\(|new Function|innerHTML|outerHTML|insertAdjacentHTML|document\.write/, file);
    assert.doesNotMatch(text, /XMLHttpRequest|sendBeacon|WebSocket/, file);
  }
});

test('the API key is never exported or sent back to a page', () => {
  const background = read('background.js');
  const exported = background.slice(background.indexOf('async export()'), background.indexOf('async eraseAll()'));
  assert.doesNotMatch(exported, /tiingoKey/);
  assert.match(background, /tiingoKey: await seal\(value\)/); // stored encrypted only
  assert.doesNotMatch(background, /tiingoKey: value\b/);
  assert.match(background, /return \{ saved: Boolean\(\(await chrome\.storage\.local\.get\('tiingoKey'\)\)\.tiingoKey\) \};/);
  assert.doesNotMatch(background + read(join('sources', 'tiingo.js')), /console\./);
});

test('locales define the same keys, and every key used exists', () => {
  const vi = JSON.parse(read(join('_locales', 'vi', 'messages.json')));
  const en = JSON.parse(read(join('_locales', 'en', 'messages.json')));
  assert.deepEqual(Object.keys(vi).sort(), Object.keys(en).sort());
  for (const file of files.filter((f) => /\.(js|html)$/.test(f))) {
    for (const [, key] of read(file).matchAll(/(?:\bt\('|data-i18n="|__MSG_)([A-Za-z0-9_]+)(?:'|"|__)/g)) {
      assert.ok(en[key], `${file}: missing ${key}`);
    }
  }
});
