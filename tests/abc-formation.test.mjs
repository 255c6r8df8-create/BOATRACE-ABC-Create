import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { test } from 'node:test';
import { selectAFormation, selectASecond, selectThirdBoat } from '../public/creator/abc-a-condition.mjs';
import { bFormationOrders, formationOrders, reportFormation } from '../public/creator/abc-formation.mjs';

const runtime = {};
vm.runInNewContext(readFileSync(new URL('../public/creator/daily.js', import.meta.url), 'utf8'), runtime);
const { calculate } = runtime.ABCDaily;

test('relative formation excludes the outermost pattern lane from first place', () => {
  const orders = formationOrders('123-1234-1234', 'C');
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
  assert.deepEqual(reportFormation(new Map([['2026-11-27', day]]), 'C', orders, calculate), {
    races: 3, hits: 2, hitPayout: 7200, hitStake: 3600,
  });
  assert.throws(() => formationOrders('1-1-1', 'C'));
});

test('A and B formations use physical lanes and include every confirmed race in the selected group', () => {
  const orders = formationOrders('1-236-236', 'B');
  assert.equal(orders.length, 6);
  assert.throws(() => formationOrders('1-236-236', 'C'));

  const result = (order, payout) => ({ status: 'confirmed', order, payout, refunds: [] });
  const a = { selection: { group: 'A', pattern: '1234' } };
  const b = { selection: { group: 'B', pattern: '1245' } };
  const days = new Map([['2026-11-27', {
    entries: { a, b, c: b, d: b },
    results: { a: result([1, 2, 6], 6000), b: result([1, 6, 2], 3700),
      c: result([6, 2, 1], 5300), d: { status: 'unconfirmed' } },
  }]]);
  assert.deepEqual(reportFormation(days, 'A', orders, calculate), {
    races: 1, hits: 1, hitPayout: 6000, hitStake: 600,
  });
  assert.deepEqual(reportFormation(days, 'B', orders, calculate), {
    races: 2, hits: 1, hitPayout: 3700, hitStake: 600,
  });
});

test('A can compare the same pair using any of the four pre-race metrics', () => {
  const boats = [
    { lane: 2, nationalTwo: '41.20', averageST: '0.17', officialAbility: 56, motorTwo: '28.1' },
    { lane: 3, nationalTwo: '42.15', averageST: '0.22', officialAbility: 49, motorTwo: '36.5' },
  ];
  assert.deepEqual(selectASecond('nationalTwo', boats), { status: 'selected', lane: 3 });
  assert.deepEqual(selectASecond('averageST', boats), { status: 'selected', lane: 2 });
  assert.deepEqual(selectASecond('officialAbility', boats), { status: 'selected', lane: 2 });
  assert.deepEqual(selectASecond('motorTwo', boats), { status: 'selected', lane: 3 });
  assert.deepEqual(selectASecond('motorTwo', [{ ...boats[0], motorTwo: '36.50' }, boats[1]]), { status: 'tied' });
  assert.deepEqual(selectASecond('averageST', [boats[0], { ...boats[1], averageST: null }]), { status: 'missing' });
});

test('A retains the selected lane 5 or 6 and makes three third-place tickets', () => {
  const boats = [
    { lane: 2, nationalTwo: '49', averageST: '0.19' },
    { lane: 3, nationalTwo: '42', averageST: '0.15' },
    { lane: 5, nationalTwo: '33', motorTwo: '39', averageST: '0.13', officialAbility: 58 },
    { lane: 6, nationalTwo: '36', motorTwo: '24', averageST: '0.18', officialAbility: 55 },
  ];
  assert.deepEqual(selectAFormation('nationalTwo', 'inside', boats), {
    status: 'selected', remaining: 5, orders: ['123', '124', '125'],
  });
  assert.deepEqual(selectAFormation('averageST', 'outside', boats), {
    status: 'selected', remaining: 6, orders: ['132', '134', '136'],
  });
  for (const criterion of ['motorTwo', 'averageST', 'officialAbility']) {
    assert.equal(selectAFormation('nationalTwo', criterion, boats).remaining, 5);
  }
  assert.equal(selectAFormation('nationalTwo', 'nationalTwo', boats).remaining, 6);
  assert.equal(selectAFormation('nationalTwo', 'motorTwo', boats.slice(0, 3)).status, 'missing');
  assert.equal(selectAFormation('nationalTwo', 'motorTwo', [...boats.slice(0, 3), { ...boats[3], motorTwo: '39.00' }]).status, 'tied');
});

test('B preset formations combine both head positions without duplicate tickets', () => {
  assert.deepEqual([...bFormationOrders('ten')].sort(), [
    '123', '124', '132', '134', '142', '143', '213', '214', '312', '314',
  ]);
  assert.deepEqual([...bFormationOrders('twelve')].sort(), [
    '123', '124', '125', '132', '134', '135', '213', '214', '215', '312', '314', '315',
  ]);
});

test('B 12 uses the lane selected by the shared retention rule', () => {
  const boats = [{ lane: 5, motorTwo: '34.2' }, { lane: 6, motorTwo: '42.3' }];
  const selected = selectThirdBoat('motorTwo', boats);
  const useSix = bFormationOrders('twelve', selected.lane);
  assert.equal(useSix.length, 12);
  assert.deepEqual(useSix.filter(order => order.endsWith('6')).sort(), ['126', '136', '216', '316']);
  assert.equal(useSix.some(order => order.includes('5')), false);
  assert.equal(selectThirdBoat('outside', []).lane, 6);
  assert.deepEqual(bFormationOrders('ten', 6), bFormationOrders('ten'));
});

test('prioritized conditions select one boat and only break ties with lower priorities', () => {
  const boats = [
    { lane: 2, nationalTwo: 48, averageST: 0.17 },
    { lane: 3, nationalTwo: 42, averageST: 0.15 },
    { lane: 5, motorTwo: 34 },
    { lane: 6, motorTwo: 42 },
  ];
  assert.deepEqual(selectAFormation(['nationalTwo', 'averageST'], ['motorTwo', 'inside'], boats).orders,
    ['123', '124', '126']);
  assert.deepEqual(selectAFormation(['averageST', 'nationalTwo'], ['inside', 'motorTwo'], boats).orders,
    ['132', '134', '135']);
  const tiedFirst = [{ ...boats[0], nationalTwo: 42 }, ...boats.slice(1)];
  assert.equal(selectASecond(['nationalTwo', 'averageST'], tiedFirst).lane, 3);
  assert.equal(selectASecond(['nationalTwo', 'officialAbility'], tiedFirst).status, 'missing');
  assert.equal(selectASecond(['officialAbility', 'nationalTwo'], boats).status, 'missing');
  assert.equal(selectASecond(['nationalTwo', 'averageST'], [{ ...tiedFirst[0], averageST: 0.15 }, tiedFirst[1]]).status, 'tied');
  assert.equal(selectThirdBoat(['motorTwo', 'inside'], [{ lane: 5, motorTwo: 42 }, boats[3]]).lane, 5);
});
