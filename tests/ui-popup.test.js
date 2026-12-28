import { test } from 'node:test';
import assert from 'node:assert/strict';
import { page, settle } from './dom.js';

const item = {
  symbol: 'FPT', exchange: '<img src=x onerror=alert(1)>', status: 'active', alert: null, stale: false,
  trades: [{ id: 'a', type: 'buy', date: '2026-12-01', qty: 10, price: 20 }],
  quote: { price: 25, change: 1, changePct: 4, barDate: '2026-12-28', barTime: null, fetchedAt: Date.now(), source: 'ssi', month: [20, 25], monthDates: ['2026-12-01', '2026-12-28'] },
};
let items = [item];
let failure = null;
// Vietnam in USD: stored thousands of VND are shown as dollars, 25 000 VND each.
const ui = page('popup.html', { storage: { unit: 'USD', usdvnd: 25000, market: 'vn' }, reply: (message) => {
  if (failure && message.type === failure.type) return { ok: false, error: failure.error };
  if (message.type === 'list') return { ok: true, data: items };
  if (message.type === 'usdvnd') return { ok: true, data: 25000 };
  if (message.type === 'remove') items = [];
  return { ok: true };
} });
await import('../extension/ui/popup.js');
await settle();

const row = () => ui.$('list').children[0];
const lastOf = (type) => ui.sent.filter((m) => m.type === type).at(-1);
const submit = async (form) => { await form.fire('submit'); await settle(); };

test('a row shows price and gain in the chosen unit; fetched text stays text', () => {
  assert.equal(row().querySelector('.price').textContent, '1.00');
  assert.match(row().textContent, /10 @ 0\.8 /);
  assert.match(row().textContent, /\+2\.00 \(\+25%\)/);
  assert.equal(row().querySelector('.chip').textContent, item.exchange);
  assert.equal(row().querySelectorAll('img').length, 0);
});

test('the ledger lists trades and sends typed money back in the stored unit', async () => {
  await row().querySelector('.wallet').click();
  assert.equal(row().querySelectorAll('.trades li').length, 1);
  const form = row().querySelector('.ledger form');
  const [date, qty, price] = form.querySelectorAll('input');
  assert.ok(date.value && date.max === date.value);
  qty.value = '5';
  price.value = '2';
  await submit(form);
  assert.deepEqual(lastOf('addTrade'), { symbol: 'FPT', type: 'addTrade', trade: { type: 'buy', date: date.value, qty: '5', price: 50 } });
  assert.ok(row().querySelector('.ledger'), 'stays open for the next trade');
});

test('a dividend asks for one amount, bonus shares for no price', async () => {
  const form = row().querySelector('.ledger form');
  const type = form.querySelector('select');
  const [, qty, price] = form.querySelectorAll('input');
  type.value = 'dividend';
  await type.fire('change');
  assert.deepEqual([qty.disabled, price.disabled], [true, false]);
  type.value = 'bonus';
  await type.fire('change');
  assert.deepEqual([qty.disabled, price.disabled], [false, true]);
});

test('deleting a trade sends its id; a refusal is shown and the ledger stays', async () => {
  failure = { type: 'removeTrade', error: 'oversell' };
  await row().querySelector('.trades button').click();
  await settle();
  assert.deepEqual(lastOf('removeTrade'), { symbol: 'FPT', type: 'removeTrade', id: 'a' });
  assert.equal(ui.$('error').textContent, 'More sold than was held on that date.');
  assert.ok(row().querySelector('.ledger'));
  failure = null;
  await row().querySelector('.wallet').click();
  assert.equal(row().querySelector('.ledger'), null);
});

test('the alert form converts the range; removing a row empties the list', async () => {
  await row().querySelector('.bell').click();
  const form = row().querySelector('.alertform');
  const [low] = form.querySelectorAll('input');
  low.value = '2';
  await submit(form);
  assert.equal(lastOf('setAlert').low, 50);
  await row().querySelectorAll('.remove').at(-1).click();
  await settle();
  assert.equal(ui.$('list').children.length, 0);
  assert.equal(ui.$('empty').hidden, false);
  assert.ok(ui.$('ready').querySelectorAll('button').length > 0, 'offers quick adds');
});

test('adding a symbol clears the box only when it worked', async () => {
  ui.$('symbol').value = 'ZZZ';
  failure = { type: 'add', error: 'unknown-symbol' };
  await submit(ui.$('add'));
  assert.equal(ui.$('symbol').value, 'ZZZ');
  failure = null;
  await submit(ui.$('add'));
  assert.equal(ui.$('symbol').value, '');
});
