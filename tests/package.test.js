import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from '../scripts/package.mjs';

test('public build holds only permitted markets, hosts and addresses', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'public-'));
  try {
    build(new URL('../extension/', import.meta.url), pathToFileURL(`${dir}/`));
    const manifest = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'));
    assert.deepEqual(manifest.host_permissions, ['https://community-api.coinmetrics.io/*', 'https://cdn.jsdelivr.net/*',
      'https://www.worldbank.org/*', 'https://thedocs.worldbank.org/*']);
    assert.match(manifest.content_security_policy.extension_pages, /connect-src https:\/\/community-api\.coinmetrics\.io https:\/\/cdn\.jsdelivr\.net https:\/\/www\.worldbank\.org https:\/\/thedocs\.worldbank\.org$/);
    const { ENABLED } = await import(pathToFileURL(join(dir, 'lib', 'edition.js')));
    assert.deepEqual(ENABLED, ['crypto', 'fx', 'commodity']);
    const { MARKETS } = await import(pathToFileURL(join(dir, 'lib', 'markets.js'))); // throws if a stub lacks an export
    assert.ok(ENABLED.every((id) => MARKETS[id].sources.length));
    const files = readdirSync(dir, { recursive: true });
    const english = JSON.parse(readFileSync(join(dir, '_locales', 'en', 'messages.json'), 'utf8'));
    assert.doesNotMatch(english.appName.message, /stock/i);
    for (const key of ['adviceFx', 'symbolHint_fx', 'refresh_fx']) assert.doesNotMatch(english[key].message, /SJC/, key);
    assert.ok(english.appDesc.message.length <= 132);
    assert.ok(!files.some((f) => f.includes('coffee-qr')));
    for (const page of ['popup.html', 'detail.html']) assert.doesNotMatch(readFileSync(join(dir, 'ui', page), 'utf8'), /coffee/, page);
    for (const file of readdirSync(dir, { recursive: true }).filter((f) => f.endsWith('.js'))) {
      assert.doesNotMatch(readFileSync(join(dir, file), 'utf8'), /ssi\.com\.vn|entrade|api\.tiingo|vang\.today/, file);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
