import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classify, raceColor } from '../public/creator/abc-rules.js';

const boats = (rank, firstGrade = 'B1') => [...rank].map((lane, i) => ({
  lane: Number(lane), nationalTwo: String(60 - 10 * i), grade: lane === '1' ? firstGrade : 'A1',
}));
test('ABC applies the confirmed formations to the correct physical lanes', () => {
  const a = classify(boats('143265', 'A1'));
  assert.equal(a.group, 'A');
  assert.equal(a.pattern, '1234');
  assert.deepEqual(a.forms, ['1-234-234']);
  assert.equal(a.tickets.length, 6);

  for (const pattern of ['1235', '1236', '1245', '1345']) {
    const ranked = pattern + [...'123456'].filter(lane => !pattern.includes(lane)).join('');
    const b = classify(boats(ranked, 'A2'));
    assert.equal(b.pattern, pattern);
    assert.equal(b.group, 'B');
    assert.deepEqual(b.forms, ['1-' + ranked.slice(1, 4) + '-' + ranked.slice(1, 5)]);
    assert.equal(b.tickets.length, 9);
  }

  for (const ranked of ['213546', '231546', '235146']) {
    const c = classify(boats(ranked));
    assert.equal(c.group, 'C');
    assert.equal(c.tickets.length, 16);
    assert.equal(new Set(c.tickets).size, 16);
    assert.ok(c.tickets.every(ticket => !ticket.includes('6') && !['4'].includes(ticket[0])));
    assert.equal(c.tickets.some(ticket => ticket[0] === '1'), ranked.indexOf('1') < 3);
  }
  assert.deepEqual(classify(boats('231546')).forms, ['23-235-235', '23-234-234', '21-215-215', '21-214-214']);
  assert.equal(classify(boats('231645')).group, 'C');
  assert.equal(classify(boats('234156')).group, 'C');
  assert.equal(classify(boats('234516')), null);
  assert.equal(classify(boats('125634')), null);
});

test('lane one must be A1/A2 for A and B, and B1/B2 for C', () => {
  for (const grade of ['A1', 'A2']) {
    assert.equal(classify(boats('231546', grade)), null);
    assert.equal(classify(boats('123456', grade)).group, 'A');
    assert.equal(classify(boats('123546', grade)).group, 'B');
  }
  for (const grade of ['B1', 'B2']) {
    assert.equal(classify(boats('123456', grade)), null);
    assert.equal(classify(boats('123546', grade)), null);
    assert.equal(classify(boats('231546', grade)).group, 'C');
  }
  for (const rank of ['123456', '123546', '231546']) {
    for (const unknown of [null, '', '不明']) {
      assert.throws(() => classify(boats(rank, unknown)), /1号艇の級別/);
    }
  }
});

test('ties follow the inside lane, with zero accepted and missing rates held', () => {
  const tie = boats('213465', 'A1');
  tie[0].nationalTwo = tie[1].nationalTwo;
  assert.equal(classify(tie).group, 'A');
  assert.equal(classify(boats('123456', 'A1')).ranked.at(-1).rate, 10);
  const zero = boats('123456', 'A1');
  zero[5].nationalTwo = '0.00';
  assert.equal(classify(zero).ranked.at(-1).rate, 0);
  zero[5].nationalTwo = null;
  assert.throws(() => classify(zero), /全国2連対率/);
  assert.deepEqual([1, 6, 7, 12].map(raceColor), ['🔵', '🔵', '🟢', '🟢']);
});
