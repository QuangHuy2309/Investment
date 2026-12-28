// Writes the public build to dist/public: only markets whose data terms permit publishing.
// Usage: node scripts/package.mjs
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

// Crypto: Coin Metrics, CC BY-NC 4.0. Currencies and metals: fawazahmed0/exchange-api, CC0.
// Commodities: World Bank commodity price data, CC BY 4.0.
// Add a market here only with written permission for its source
// (specs/002-multi-market-editions/research.md).
export const PUBLIC = {
  crypto: { hosts: ['https://community-api.coinmetrics.io'], drop: ['ssi.js', 'dnse.js', 'tiingo.js'] },
  fx: { hosts: ['https://cdn.jsdelivr.net'], drop: ['vangtoday.js'] },
  commodity: { hosts: ['https://www.worldbank.org', 'https://thedocs.worldbank.org'], drop: [] },
};

export function build(source, target) {
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  const edit = (file, change) => writeFileSync(new URL(file, target), change(readFileSync(new URL(file, target), 'utf8')));
  const ids = Object.keys(PUBLIC);
  const hosts = Object.values(PUBLIC).flatMap((m) => m.hosts);
  edit('lib/edition.js', (text) => text.replace(/ENABLED = \[.*\]/, `ENABLED = ${JSON.stringify(ids).replaceAll('"', "'")}`));
  edit('manifest.json', (text) => {
    const manifest = JSON.parse(text);
    manifest.host_permissions = hosts.map((h) => `${h}/*`);
    manifest.content_security_policy.extension_pages =
      manifest.content_security_policy.extension_pages.replace(/connect-src .*/, `connect-src ${hosts.join(' ')}`);
    return JSON.stringify(manifest, null, 2);
  });
  // No stocks and no SJC gold ship in the public build, so its texts must not promise them.
  const texts = {
    en: { appName: 'Coin, Currency & Commodity Watchlist', symbolHint_fx: 'e.g. USD, XAU (gold)',
      refresh_fx: 'Prices every 60 minutes; the source changes once a day. Alerts checked every 30 seconds.',
      adviceFx: 'Reference prices in {unit}, updated daily. XAU, XAG: world price per lượng (37.5 g).' },
    vi: { appName: 'Theo dõi coin, ngoại tệ, hàng hóa', symbolHint_fx: 'VD: USD, XAU (vàng)',
      refresh_fx: 'Giá cập nhật mỗi 60 phút; nguồn đổi mỗi ngày một lần. Cảnh báo kiểm tra mỗi 30 giây.',
      adviceFx: 'Giá tham khảo theo {unit}, cập nhật mỗi ngày. XAU, XAG: giá thế giới theo lượng.' },
  };
  for (const [lang, changed] of Object.entries(texts)) {
    edit(`_locales/${lang}/messages.json`, (text) => {
      const messages = JSON.parse(text);
      for (const [key, message] of Object.entries(changed)) messages[key].message = message;
      return JSON.stringify(messages, null, 2);
    });
  }
  // Coin data is licensed for non-commercial use only, so the public build asks for no donations.
  for (const page of ['ui/popup.html', 'ui/detail.html']) edit(page, (text) => text.replace(/\s*<details class="coffee">[\s\S]*?<\/details>/, ''));
  rmSync(new URL('ui/coffee-qr.png', target));
  // Sources of markets left out are replaced by stubs, so their addresses do not ship either.
  for (const name of Object.values(PUBLIC).flatMap((m) => m.drop)) {
    edit(`sources/${name}`, () => [
      `export const id = '${name.replace('.js', '')}';`,
      'const absent = async () => { throw new Error("not in this build"); };',
      'export const CODES = [];', 'export const daily = absent;', 'export const intraday = absent;', 'export const info = absent;', '',
    ].join('\n'));
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = new URL('../', import.meta.url);
  build(new URL('extension/', root), new URL('dist/public/', root));
  console.log(`dist/public: ${Object.keys(PUBLIC).join(', ')}`);
}
