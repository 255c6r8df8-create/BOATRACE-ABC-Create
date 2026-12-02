import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { formationOrders, reportCFormation } from '../public/creator/abc-c-formation.mjs';

const runtime = {};
vm.runInNewContext(readFileSync(new URL('../public/creator/daily.js', import.meta.url), 'utf8'), runtime);
const { calculate } = runtime.ABCDaily;

test('relative formation excludes the outermost pattern lane from first place', () => {
  const orders = formationOrders('123-1234-1234');
  assert.equal(orders.length, 18);
  assert.equal(orders.some(order => order.startsWith('4')), false);

  const result = (order, payout, refunds = []) => ({ status: 'confirmed', order, payout, refunds });
  const c = { selection: { group: 'C', pattern: '1245' } };
  const day = {
    entries: { a: c, b: c, c, d: c, e: c, f: { selection: { group: 'A', pattern: '1234' } } },
    results: {
      a: result([4, 5, 2], 4800), b: result([5, 4, 2], 6000), c: result([1, 2, 3], 2900),
      d: { status: 'unconfirmed' }, e: result([2, 5, 4], 2400, [1]), f: result([1, 2, 3], 1800),
    },
  };
  assert.deepEqual(reportCFormation(new Map([['2026-11-27', day]]), orders, calculate), {
    races: 3, hits: 2, hitPayout: 7200, hitStake: 3600,
  });
  assert.throws(() => formationOrders('1-1-1'));
});
