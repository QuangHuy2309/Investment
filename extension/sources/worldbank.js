// World Bank commodity prices ("Pink Sheet"), monthly averages in US dollars, CC BY 4.0.
import { SourceError, request } from './common.js';

export const id = 'worldbank';

const PAGE = 'https://www.worldbank.org/en/research/commodity-markets';
const LINK = /https:\/\/thedocs\.worldbank\.org\/[\w/.-]+\/CMO-Historical-Data-Monthly\.xlsx/;
const UNIT = { '($/kg)': 'kg', '($/mt)': 'mt', '($/bbl)': 'bbl', '($/mmbtu)': 'mmbtu', '($/dmtu)': 'dmtu', '($/troy oz)': 'toz' };
const TTL = 6 * 3600_000;

// code -> [group, column name in the workbook]
export const GOODS = {
  COFFEE_ROBUSTA: ['industrial', 'Coffee, Robusta'],
  COFFEE_ARABICA: ['industrial', 'Coffee, Arabica'],
  RICE_VN: ['agriculture', 'Rice, Viet Namese 5%'],
  OIL_BRENT: ['energy', 'Crude oil, Brent'],
  OIL_WTI: ['energy', 'Crude oil, WTI'],
  COPPER: ['metals', 'Copper'],
  SOYBEANS: ['agriculture', 'Soybeans'],
  RUBBER: ['industrial', 'Rubber, TSR20 **'],
  MAIZE: ['agriculture', 'Maize'],
  SUGAR: ['industrial', 'Sugar, world'],
  WHEAT: ['agriculture', 'Wheat, US HRW'],
  COCOA: ['industrial', 'Cocoa'],
  COTTON: ['industrial', 'Cotton, A Index'],
  PALM_OIL: ['industrial', 'Palm oil'],
  RICE_THAI: ['agriculture', 'Rice, Thai 5%'],
  SOYBEAN_OIL: ['agriculture', 'Soybean oil'],
  SOYBEAN_MEAL: ['agriculture', 'Soybean meal'],
  GAS_US: ['energy', 'Natural gas, US'],
  COAL: ['energy', 'Coal, Australian'],
  ALUMINUM: ['metals', 'Aluminum'],
  IRON_ORE: ['metals', 'Iron ore, cfr spot'],
  NICKEL: ['metals', 'Nickel'],
  ZINC: ['metals', 'Zinc'],
  TIN: ['metals', 'Tin'],
  LEAD: ['metals', 'Lead'],
  PLATINUM: ['metals', 'Platinum'],
};

// An .xlsx file is a ZIP archive: read its directory, then inflate the parts asked for.
export function unzip(buffer) {
  const view = new DataView(buffer);
  let end = buffer.byteLength - 22;
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new SourceError('bad-payload');
  const files = new Map();
  let at = view.getUint32(end + 16, true);
  for (let i = view.getUint16(end + 10, true); i > 0; i--) {
    const method = view.getUint16(at + 10, true);
    const size = view.getUint32(at + 20, true);
    const nameLength = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength));
    files.set(name, { method, size, local });
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  return async (name) => {
    const file = files.get(name);
    if (!file) throw new SourceError('bad-payload');
    const start = file.local + 30 + view.getUint16(file.local + 26, true) + view.getUint16(file.local + 28, true);
    const blob = new Blob([new Uint8Array(buffer, start, file.size)]);
    const stream = file.method === 8 ? blob.stream().pipeThrough(new DecompressionStream('deflate-raw')) : blob.stream();
    return new Response(stream).text();
  };
}

const unescape = (text) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ({ amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" })[n]);
const textOf = (xml) => unescape([...xml.matchAll(/<t[^>]*>([^<]*)<\/t>/g)].map((m) => m[1]).join(''));

// -> { CODE: { unit, months: [['2026-11', price], ...] } }, only for goods the sheet has.
export async function parseWorkbook(buffer) {
  const read = unzip(buffer);
  const sheetId = (await read('xl/workbook.xml')).match(/<sheet [^>]*name="Monthly Prices"[^>]*r:id="(\w+)"/)?.[1];
  const rels = await read('xl/_rels/workbook.xml.rels');
  const relation = [...rels.matchAll(/<Relationship [^>]*>/g)].map((m) => m[0]).find((r) => r.includes(`Id="${sheetId}"`));
  const target = relation?.match(/Target="\/?(?:xl\/)?([^"]+)"/)?.[1];
  if (!target) throw new SourceError('bad-payload');
  const strings = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]));
  const rows = [...(await read(`xl/${target}`)).matchAll(/<row [^>]*>([\s\S]*?)<\/row>/g)].map((row) => {
    const cells = {};
    for (const [, column, attributes, inner = ''] of row[1].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const value = inner.match(/<v>([^<]*)<\/v>/)?.[1];
      if (value !== undefined) cells[column] = attributes.includes('t="s"') ? strings[Number(value)] : value;
    }
    return cells;
  });

  const header = rows.findIndex((cells) => Object.values(cells).some((v) => v.trim() === 'Crude oil, Brent'));
  if (header < 0) throw new SourceError('bad-payload');
  const columns = new Map(Object.entries(rows[header]).map(([column, name]) => [name.trim(), column]));
  const goods = {};
  for (const [code, [, name]] of Object.entries(GOODS)) {
    const column = columns.get(name);
    const unit = column && UNIT[rows[header + 1]?.[column]?.trim()];
    if (!unit) continue;
    const months = [];
    for (const cells of rows.slice(header + 2)) {
      const month = cells.A?.match(/^(\d{4})M(0[1-9]|1[0-2])$/);
      const price = Number(cells[column]);
      if (month && price > 0 && Number.isFinite(price)) months.push([`${month[1]}-${month[2]}`, price]);
    }
    if (months.length) goods[code] = { unit, months };
  }
  if (!Object.keys(goods).length) throw new SourceError('bad-payload');
  return goods;
}

let cache = null;
// One download holds every good, so all requests share it.
async function workbook() {
  if (cache && Date.now() - cache.at < TTL) return cache.goods;
  const goods = (async () => {
    const link = (await (await request(PAGE)).text()).match(LINK)?.[0];
    if (!link) throw new SourceError('bad-payload');
    return parseWorkbook(await (await request(link)).arrayBuffer());
  })().catch((e) => { throw e.kind ? e : new SourceError('bad-payload', e.message); });
  cache = { at: Date.now(), goods };
  goods.catch(() => { cache = null; });
  return goods;
}

async function history(code) {
  if (!Object.hasOwn(GOODS, code)) throw new SourceError('unknown-symbol');
  const good = (await workbook())[code];
  if (!good) throw new SourceError('bad-payload');
  return good.months.map(([month, price]) => {
    const date = `${month}-01`;
    return { time: Date.parse(date) / 1000, date, open: price, high: price, low: price, close: price, volume: 0, unit: good.unit };
  });
}

export async function daily(code, from, to) {
  return (await history(code)).filter((b) => b.time >= from - 86400 && b.time <= to);
}

// Stamped now, like the other daily-rate sources, so that price alerts treat it as current.
export async function intraday(code) {
  return [{ ...(await history(code)).at(-1), time: Math.floor(Date.now() / 1000) }];
}

export async function info() {
  return { exchange: 'unknown' };
}
