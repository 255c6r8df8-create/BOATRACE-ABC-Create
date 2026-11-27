import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePayoutDay } from '../lib/boatrace.ts';

const stamp = '20261125';
const resultUrl = (race, date = stamp) => '/owpc/pc/race/raceresult?rno=' + race + '&jcd=05&hd=' + date;
const officialPage = body => '<html><title>本日の払戻金一覧</title><table>' + body + '</table></html>';
function row(race, popularity = '24', date = stamp) {
  const url = resultUrl(race, date).replaceAll('&', '&amp;');
  const order = [2, 3, 1].map(n => '<span class="numberSet1_number is-type' + n + '">' + n + '</span>').join('');
  return '<tr>' + [order, '<span class="is-payout2">&yen;5,340</span>', popularity]
    .map(content => '<td data-href="' + url + '">' + content + '</td>').join('') + '</tr>';
}

test('the official day summary settles ordinary races and delegates refunds and ambiguous rows', () => {
  const html = officialPage(row(1) + row(2, '<span>返</span>') + row(3) + row(3) +
    '<tr><td><a href="' + resultUrl(4) + '">結果</a></td></tr>');
  const { regular, details } = parsePayoutDay(html, stamp);
  assert.deepEqual(regular, { '05:1': { venue: '05', race: 1, order: [2, 3, 1], payout: 5340 } });
  assert.deepEqual(Object.keys(details).sort(), ['05:2', '05:3', '05:4']);
  assert.throws(() => parsePayoutDay(officialPage(row(1, '24', '20261126')), stamp), /日付/);
  assert.throws(() => parsePayoutDay('<html><title>エラー</title></html>', stamp), /形式/);
});
