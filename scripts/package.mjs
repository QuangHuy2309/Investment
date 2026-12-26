// Writes the public build to dist/public: only markets whose data terms permit publishing.
// Usage: node scripts/package.mjs
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Crypto: Coin Metrics, CC BY-NC 4.0. Currencies and metals: fawazahmed0/exchange-api, CC0.
// Add a market here only with written permission for its source
// (specs/002-multi-market-editions/research.md).
export const PUBLIC = {
  crypto: { hosts: ['https://community-api.coinmetrics.io'], drop: ['ssi.js', 'dnse.js', 'tiingo.js'] },
  fx: { hosts: ['https://cdn.jsdelivr.net'], drop: [] },
};

export function build(source, target) {
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  const edit = (file, change) => writeFileSync(new URL(file, target), change(readFileSync(new URL(file, target), 'utf8')));
  const ids = Object.keys(PUBLIC);
  const hosts = Object.values(PUBLIC).flatMap((m) => m.hosts);
  edit('lib/edition.js', (text) => text.replace(/ENABLED = \[.*\]/, `ENABLED = ${JSON.stringify(ids).replaceAll('"', "'")}`)
    .replace('TEST_NOTIFY = true', 'TEST_NOTIFY = false'));
  edit('manifest.json', (text) => {
    const manifest = JSON.parse(text);
    manifest.host_permissions = hosts.map((h) => `${h}/*`);
    manifest.content_security_policy.extension_pages =
      manifest.content_security_policy.extension_pages.replace(/connect-src .*/, `connect-src ${hosts.join(' ')}`);
    return JSON.stringify(manifest, null, 2);
  });
  // Coin data is licensed for non-commercial use only, so the public build asks for no donations.
  for (const page of ['ui/popup.html', 'ui/detail.html']) edit(page, (text) => text.replace(/\s*<details class="coffee">[\s\S]*?<\/details>/, ''));
  rmSync(new URL('ui/coffee-qr.png', target));
  // Sources of markets left out are replaced by stubs, so their addresses do not ship either.
  for (const name of Object.values(PUBLIC).flatMap((m) => m.drop)) {
    edit(`sources/${name}`, () => [
      `export const id = '${name.replace('.js', '')}';`,
      'const absent = async () => { throw new Error("not in this build"); };',
      'export const daily = absent;', 'export const intraday = absent;', 'export const info = absent;', '',
    ].join('\n'));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url);
  build(new URL('extension/', root), new URL('dist/public/', root));
  console.log(`dist/public: ${Object.keys(PUBLIC).join(', ')}`);
}
