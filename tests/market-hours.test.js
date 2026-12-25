import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMarketOpen } from '../extension/lib/market-hours.js';

const at = (iso) => isMarketOpen(new Date(`${iso}+07:00`));

test('trading sessions on a weekday (2026-12-25, Friday)', () => {
  for (const t of ['09:00', '11:30', '13:00', '15:00']) assert.equal(at(`2026-12-25T${t}:00`), true, t);
  for (const t of ['08:59', '11:31', '12:59', '15:01']) assert.equal(at(`2026-12-25T${t}:00`), false, t);
});

test('weekend is closed', () => {
  assert.equal(at('2026-12-26T10:00:00'), false);
  assert.equal(at('2026-12-27T10:00:00'), false);
});
