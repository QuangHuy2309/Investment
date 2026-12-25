import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseRange, inRange, evaluate, MAX_AGE_MS } from '../extension/lib/alerts.js';

test('ranges: one or both sides, positive, ordered', () => {
  assert.deepEqual(parseRange('10', ''), { low: 10, high: null });
  assert.deepEqual(parseRange(null, 0.05), { low: null, high: 0.05 });
  assert.equal(parseRange('', ''), null); // removes the alert
  for (const bad of [['5', '4'], ['-1', ''], ['0', ''], ['abc', '']]) assert.equal(parseRange(...bad), undefined, String(bad));
  assert.ok(inRange({ low: 10, high: 12 }, 10) && inRange({ low: 10, high: 12 }, 12));
  assert.ok(!inRange({ low: 10, high: 12 }, 12.01) && inRange({ low: null, high: 12 }, 1));
});

test('fires once on entering, re-arms on leaving, ignores old prices', () => {
  const now = 1_000_000_000;
  let alert = { low: 10, high: 12 };
  const step = (price, age = 0) => {
    const next = evaluate(alert, price, now - age, now);
    alert = next.alert;
    return next.fire;
  };
  assert.equal(step(9), false);
  assert.equal(step(11), true);
  assert.equal(step(11.5), false);
  assert.equal(step(13), false);
  assert.equal(step(11), true);
  assert.equal(step(13), false);
  assert.equal(step(11, MAX_AGE_MS + 1), false);
  assert.equal(alert.live, false);
  assert.equal(alert.inside, false);
});
