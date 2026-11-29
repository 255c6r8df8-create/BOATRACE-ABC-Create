import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import {
  additionalRows, cumulativeColumns, cumulativeRows, dailyColumns, dailyRows, firstDate, recordsForDay,
} from '../docs/app-wrapper/abc-management.mjs';

const sharedCalculator = readFileSync(new URL('../public/creator/daily.js', import.meta.url), 'utf8');
const runtime = {};
vm.runInNewContext(sharedCalculator, runtime);
const { calculate } = runtime.ABCDaily;
const row = (race, group, tickets) => ({
  venue: '01', race, source: 'https://www.boatrace.jp/',
  deadline: '16:00', selection: { group, tickets, ranked: [{}, {}, {}, {}, {}, {}] },
});
const hit = { status: 'confirmed', order: [1, 2, 3], payout: 1000, refunds: [] };
const records = (date, entries, results) => recordsForDay(date, { entries, results });

test('management begins on November 27 and separates repeated race numbers on different days', () => {
  const entries = { '01:1': row(1, 'A', ['123', '124']), '01:2': row(2, 'A', ['123']) };
  const saved = records(firstDate, entries, { '01:1': hit, '01:2': { status: 'cancelled' } });
  assert.deepEqual(records('2026-11-26', entries, { '01:1': hit }), []);
  const next = records('2026-11-28', { '01:1': row(1, 'A', ['123']) }, {
    '01:1': { status: 'confirmed', order: [2, 3, 4], payout: 5000, refunds: [] },
  });
  const [first] = dailyRows(firstDate, saved, calculate);
  assert.equal(first[dailyColumns.indexOf('照合状態')], '照合済 1／未確定 0／中止 1');
  assert.equal(first[dailyColumns.indexOf('投資額')], '200円');
  assert.equal(first[dailyColumns.indexOf('的中時回収率')], '500.0%');
  const [total] = cumulativeRows([...saved, ...next], calculate);
  for (const [label, value] of [['対象日数', 2], ['確定数', 2], ['的中率', '50.0%'], ['投資額', '300円'], ['的中時回収率', '500.0%'], ['収支', '700円']]) {
    assert.equal(total[cumulativeColumns.indexOf(label)], value);
  }
});

test('the management layout keeps missing analysis fields, pending races, and refunded bets distinct', () => {
  const saved = records(firstDate, {
    '01:1': row(1, 'B', ['123']),
    '01:2': row(2, 'C', ['123', '456']),
    '01:3': row(3, 'A', ['123']),
  }, { '01:1': { status: 'unconfirmed' }, '01:2': { ...hit, refunds: [4] }, '01:3': hit });
  const daily = dailyRows(firstDate, saved, calculate);
  const hypothesis = daily.find(entry => entry[1] === 'B仮説集計【8点】');
  assert.equal(hypothesis[dailyColumns.indexOf('的中数')], '未算出');
  assert.equal(additionalRows(saved)[0][7], '未照合');
  assert.equal(additionalRows(saved)[1][8], '返還あり');
  assert.equal(additionalRows(saved)[1][11], 0);
  assert.equal(additionalRows(saved)[2][11], null);
  const cumulative = cumulativeRows(saved, calculate).find(entry => entry[0] === 'C');
  assert.equal(cumulative[cumulativeColumns.indexOf('払戻額')], '1,100円');
  assert.equal(cumulative[cumulativeColumns.indexOf('的中時回収率')], '500.0%', 'Refund amounts are not part of the hit payout');
  const pending = cumulativeRows(saved, calculate).find(entry => entry[0] === 'B');
  assert.equal(pending[cumulativeColumns.indexOf('的中時回収率')], '―');
  assert.equal(cumulative[cumulativeColumns.indexOf('収支')], '900円');
  assert.equal(readFileSync(new URL('../docs/app-wrapper/management-daily.js', import.meta.url), 'utf8'), sharedCalculator);
});
