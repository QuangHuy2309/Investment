import { test } from 'node:test';
import assert from 'node:assert/strict';
import { scale, defaultUnit } from '../extension/lib/units.js';

test('Vietnamese starts in VND, others in USD, a choice wins', () => {
  assert.equal(defaultUnit(undefined, 'vi'), 'VND');
  assert.equal(defaultUnit(undefined, 'en'), 'USD');
  assert.equal(defaultUnit('USD', 'vi'), 'USD');
});

test('each market converts from its own unit', () => {
  const rate = 25_000;
  assert.deepEqual(scale('vn', 'VND', rate), { k: 1, label: 'unit_kvnd' });
  assert.deepEqual(scale('vn', 'USD', rate), { k: 0.04, label: 'unit_usd' });
  assert.deepEqual(scale('us', 'VND', rate), { k: 25_000, label: 'unit_vnd' });
  assert.deepEqual(scale('crypto', 'USD', rate), { k: 1, label: 'unit_usd' });
  assert.deepEqual(scale('fx', 'USD', rate), { k: 1 / 25_000, label: 'unit_usd' });
  // Without a rate, prices stay as stored and say so.
  assert.deepEqual(scale('us', 'VND', undefined), { k: 1, label: 'unit_usd' });
});
