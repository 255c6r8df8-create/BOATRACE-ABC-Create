import assert from 'node:assert/strict';
import { test } from 'node:test';
import { cancelledRacesFromResultList, deadlinesFromVenueListing, parsePayoutDay, statusesFromDaily, venuesFromDaily } from '../lib/boatrace.ts';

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

test('the official payout list treats explicit cancellation as a final result without a payout', () => {
  const payoutRow = (race, cells) => '<tr>' + cells
    .map(cell => '<td data-href="' + resultUrl(race) + '">' + cell + '</td>').join('') + '</tr>';
  const html = officialPage(payoutRow(6, ['&nbsp;', '&nbsp;', '&nbsp;']) +
    payoutRow(7, ['<span class="is-fBold is-fColor1">レース中止</span>', '&nbsp;', '&#160;']) +
    payoutRow(8, ['<span>レース中止</span>', '1,200円', '&nbsp;']) + row(9));
  const { regular, details, cancelled } = parsePayoutDay(html, stamp);
  assert.deepEqual(cancelled, { '05:7': { venue: '05', race: 7 } });
  assert.deepEqual(Object.keys(regular), ['05:9']);
  assert.deepEqual(Object.keys(details), ['05:6', '05:8']);
});

test('the daily schedule recognizes full-day cancellation and postponement in official status cells', () => {
  const scheduleRow = (venue, status, date = stamp) => '<tr><td colspan="3" class="is-attentionColor1">' +
    status + '</td><td><a href="/owpc/pc/race/raceindex?jcd=' + venue + '&amp;hd=' + date + '">出走表</a></td></tr>';
  const html = '<table>' + scheduleRow('15', '中止') + scheduleRow('18', '7R以降中止') +
    scheduleRow('20', '中止順延') + scheduleRow('23', '順延のお知らせ') +
    scheduleRow('24', '<span>中止</span>') + scheduleRow('17', '中止', '20261126') + '</table>';
  const statuses = statusesFromDaily(html, stamp, venuesFromDaily(html, stamp));
  assert.deepEqual(statuses.map(({ venue, cancelledFrom, blocked }) => [venue, cancelledFrom, blocked]),
    [['15', 1, false], ['18', 7, false], ['20', 1, false], ['23', null, true], ['24', 1, false]]);
});

test('daily schedule keeps grade, series, session and cancellation on the matching venue', () => {
  const meeting = (venue, grade, session, title, note = '', day = stamp) => '<tr><td>' + note +
    '</td><td class="' + grade + '"></td><td class="' + session + '"></td><td><a href="/owpc/pc/race/raceindex?jcd=' +
    venue + '&amp;hd=' + day + '">' + title + '</a></td></tr>';
  const html = '<table>' + meeting('08', 'is-SGa', '', 'チャレンジカップ') +
    meeting('13', 'is-G3b is-lady', '', 'サッポロビールカップ') +
    meeting('14', 'is-ippan is-rookie__3rdadd', 'is-morning', 'スカパー！', '7R以降中止') +
    meeting('18', 'is-ippan', 'is-nighter', 'ヴィーナスＳ第１８戦') +
    meeting('19', 'is-PG1a', 'is-midnight', 'クイーンズクライマックス') +
    meeting('20', 'is-G2a', '', '秩父宮妃記念杯') +
    meeting('21', 'is-G1a', 'is-summer', '開設記念') +
    meeting('22', 'is-unknown', '', '名称未確認') +
    meeting('24', 'is-SGa', '', '別日', '', '20261126') + '</table>';
  const statuses = statusesFromDaily(html, stamp, venuesFromDaily(html, stamp));
  assert.deepEqual(statuses.map(({ venue, grade, series, session, cancelledFrom }) =>
    [venue, grade, series, session, cancelledFrom]), [
    ['08', 'SG', null, null, null],
    ['13', 'G3', 'allLadies', null, null],
    ['14', '一般', 'rookie', 'morning', 7],
    ['18', '一般', 'venus', 'nighter', null],
    ['19', 'PG1', 'women', 'midnight', null],
    ['20', 'G2', null, null, null],
    ['21', 'G1', null, 'summer', null],
    ['22', null, null, null, null],
  ]);
});

test('daily schedule reads the official meeting day for each venue', () => {
  const row = (venue, day, title = '記念競走') => '<tr><td><a href="/owpc/pc/race/raceindex?jcd=' +
    venue + '&amp;hd=' + stamp + '">' + title + '</a></td><td>11/22-11/27<br><span>' + day + '</span></td></tr>';
  const html = '<table>' + row('02', '初日') + row('05', '３日目') + row('08', '最終日') +
    row('09', '', '優勝戦 初日') + row('10', '２日目') + row('10', '３日目') + '</table>';
  const statuses = statusesFromDaily(html, stamp, venuesFromDaily(html, stamp));
  assert.deepEqual(statuses.map(({ venue, meetingDay }) => [venue, meetingDay]),
    [['02', '初日'], ['05', '3日目'], ['08', '最終日'], ['09', null], ['10', null]]);
});

test('venue race lists supply deadlines for the matching date and venue', () => {
  const raceRow = (race, time, venue = '14', date = stamp) => '<tr><td><a href="/owpc/pc/race/racelist?rno=' +
    race + '&amp;jcd=' + venue + '&amp;hd=' + date + '">' + race + 'R</a></td><td>' + time + '</td></tr>';
  const listing = rows => '<title>レース一覧｜BOAT RACE</title><table>' + rows + '</table>';
  const html = listing(raceRow(1, '08:35') + raceRow(4, '09:55') +
    raceRow(5, '10:30', '13') + raceRow(6, '11:05', '14', '20261126') + raceRow(7, '中止'));
  assert.deepEqual(deadlinesFromVenueListing(html, stamp, '14'), { 1: '08:35', 4: '09:55' });
  assert.throws(() => deadlinesFromVenueListing(listing(raceRow(4, '09:55') + raceRow(4, '10:05')), stamp, '14'), /一致/);
});

test('the official venue list identifies only explicit cancellations for the requested date and venue', () => {
  const resultRow = (race, note, url = resultUrl(race)) => '<tr><td><a href="' +
    url.replaceAll('&', '&amp;') + '"><span>' + race + 'R</span></a></td><td>' + note + '</td></tr>';
  const page = body => '<title>結果一覧｜BOAT RACE</title><table>' + body + '</table>';
  const html = page(resultRow(1, '逃げ') + resultRow(2, '&nbsp;') +
    resultRow(8, '<span>レース<br>中止</span>') + resultRow(10, '中止') +
    resultRow(11, '中止', resultUrl(11, '20261126')) +
    resultRow(12, '中止', resultUrl(12).replace('jcd=05', 'jcd=06')));
  assert.deepEqual(cancelledRacesFromResultList(html, stamp, '05'), [8, 10]);
  assert.deepEqual(cancelledRacesFromResultList(page(resultRow(1, '&nbsp;')), stamp, '05'), []);
  assert.throws(() => cancelledRacesFromResultList(html, stamp, '04'), /日付・場/);
});
