import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deflateRawSync } from 'node:zlib';
import { shownSections } from '../extension/lib/sections.js';
import { MARKETS, marketOf, keyOf } from '../extension/lib/markets.js';
import { suggest } from '../extension/lib/season.js';
import * as worldbank from '../extension/sources/worldbank.js';

// A minimal ZIP writer, enough to stand in for the workbook.
function zip(files) {
  const parts = [], directory = [];
  let offset = 0;
  for (const [name, text] of Object.entries(files)) {
    const data = deflateRawSync(Buffer.from(text)), id = Buffer.from(name);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(8, 8);
    local.writeUInt32LE(data.length, 18);
    local.writeUInt16LE(id.length, 26);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(8, 10);
    entry.writeUInt32LE(data.length, 20);
    entry.writeUInt16LE(id.length, 28);
    entry.writeUInt32LE(offset, 42);
    parts.push(local, id, data);
    directory.push(entry, id);
    offset += 30 + id.length + data.length;
  }
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(offset, 16);
  const all = Buffer.concat([...parts, ...directory, end]);
  return all.buffer.slice(all.byteOffset, all.byteOffset + all.length);
}

const strings = ['Crude oil, Brent', 'Coffee, Robusta', '($/bbl)', '($/kg)', '2026M10', '2026M11', '…'];
const s = (ref, i) => `<c r="${ref}" t="s"><v>${i}</v></c>`;
const n = (ref, v) => `<c r="${ref}" s="3"><v>${v}</v></c>`;
const workbook = () => zip({
  'xl/workbook.xml': '<sheets><sheet name="Monthly Prices" sheetId="2" r:id="rId2"/></sheets>',
  'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId2" Type="t" Target="worksheets/sheet2.xml"/></Relationships>',
  'xl/sharedStrings.xml': `<sst>${strings.map((t) => `<si><t>${t}</t></si>`).join('')}</sst>`,
  'xl/worksheets/sheet2.xml': [
    `<row r="5">${s('B5', 0)}<c r="C5" s="1"/>${s('D5', 1)}</row>`,
    `<row r="6">${s('B6', 2)}${s('D6', 3)}</row>`,
    `<row r="7">${s('A7', 4)}${n('B7', 125)}${n('D7', 3.63)}</row>`,
    `<row r="8">${s('A8', 5)}${n('B8', 95.3)}${s('D8', 6)}</row>`,
  ].join(''),
});

test('workbook: names, units and months; a missing value is skipped', async () => {
  assert.deepEqual(await worldbank.parseWorkbook(workbook()), {
    OIL_BRENT: { unit: 'bbl', months: [['2026-10', 125], ['2026-11', 95.3]] },
    COFFEE_ROBUSTA: { unit: 'kg', months: [['2026-10', 3.63]] },
  });
  await assert.rejects(worldbank.parseWorkbook(new ArrayBuffer(40)), (e) => e.kind === 'bad-payload');
});

test('source: link read from the page, one download for every good', async () => {
  const urls = [];
  const link = 'https://thedocs.worldbank.org/en/doc/abc-123/related/CMO-Historical-Data-Monthly.xlsx';
  globalThis.fetch = async (url) => {
    urls.push(url);
    return { ok: true, text: async () => `<a href="${link}">`, arrayBuffer: async () => workbook() };
  };
  await assert.rejects(worldbank.daily('GOLDBARS', 0, 1), (e) => e.kind === 'unknown-symbol');
  const bars = await worldbank.daily('OIL_BRENT', Date.parse('2026-11-01') / 1000, Date.parse('2026-12-28') / 1000);
  assert.deepEqual(bars.map((b) => [b.date, b.close, b.unit]), [['2026-11-01', 95.3, 'bbl']]);
  assert.equal((await worldbank.intraday('COFFEE_ROBUSTA'))[0].close, 3.63);
  assert.deepEqual(urls, ['https://www.worldbank.org/en/research/commodity-markets', link]);
});

test('commodity keys and staleness', () => {
  const goods = MARKETS.commodity;
  assert.equal(marketOf(keyOf('commodity', 'OIL_BRENT')), goods);
  assert.ok(goods.popular.every((code) => goods.symbol.test(code)));
  const now = new Date('2026-12-28T00:00:00Z');
  assert.equal(goods.noRecentTrade('2026-11-01', now), false);
  assert.equal(goods.noRecentTrade('2026-09-01', now), true);
});

test('monthly rows use a 10-month trend and 12-month buy zone', () => {
  const rows = Array.from({ length: 48 }, (_, i) =>
    ({ date: new Date(Date.UTC(2022, i, 1)).toISOString().slice(0, 10), close: 100 + i + (i % 12 < 6 ? (i % 12) * 5 : (11 - (i % 12)) * 5) }));
  const result = suggest(rows, '2026-12-28', MARKETS.commodity.season);
  assert.notEqual(result.trend, null);
  assert.equal(suggest(rows, '2026-12-28').trend, null); // the session-sized default needs 200 rows
  const last12 = rows.slice(-12).map((r) => r.close);
  assert.ok(result.zones.buy.low >= Math.min(...last12) && result.zones.buy.high <= Math.max(...last12));
});

test('sections: all by default, hidden ones left out, never none', () => {
  const all = ['vn', 'us', 'commodity'];
  assert.deepEqual(shownSections(all), all.filter((id) => id !== 'us'), 'US starts hidden');
  assert.deepEqual(shownSections(all, []), all);
  assert.deepEqual(shownSections(all, ['us']), ['vn', 'commodity']);
  assert.deepEqual(shownSections(all, all), all);
});
