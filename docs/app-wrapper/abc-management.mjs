export const firstDate = '2026-11-27';

const groups = ['A', 'B', 'C'];
const colors = ['🔵', '🟢'];
const yen = value => value.toLocaleString('ja-JP') + '円';
const pct = (number, total) => total ? (number / total * 100).toFixed(1) + '%' : '―';
const na = '未算出';
export const dailyColumns = [
  '日付', '集計表', '区分', 'レース数', '確定数', '的中数', '的中率', '投資額', '的中払戻', '的中時回収率', '収支',
  '1着', '2着', '3着以下', '1着率', '2着以内', '2着以内率', '対象数', '予定投資', '確定投資',
  '結果確定数', '配当確認数', '公式配当合計', '平均配当', '回数', '対象R', '確定R', '的中R', '照合状態',
];
export const cumulativeColumns = [
  '区分', '対象日数', 'レース数', '確定数', '的中数', '的中率', '投資額', '払戻額', '的中時回収率', '収支', '備考',
];
export const additionalColumns = [
  '日付', '締切', '場', 'R', 'ABC', '固定色', '6艇数値照合', '結果照合', '未記入・保留理由',
  '出走元資料', '結果元資料', '分析採用',
];
const venues = '桐生 戸田 江戸川 平和島 多摩川 浜名湖 蒲郡 常滑 津 三国 びわこ 住之江 尼崎 鳴門 丸亀 児島 宮島 徳山 下関 若松 芦屋 福岡 唐津 大村'.split(' ');
export const venueName = venue => venues[Number(venue) - 1];
const isRace = ([key, row]) => row && key === row.venue + ':' + row.race &&
  groups.includes(row.selection?.group) && Array.isArray(row.selection?.tickets) &&
  row.selection.tickets.length > 0 && row.selection.tickets.every(bet => /^[1-6]{3}$/.test(bet));

export function recordsForDay(date, day) {
  if (date < firstDate) return [];
  return Object.entries(day?.entries ?? {}).filter(isRace)
    .sort(([, a], [, b]) => (a.deadline || '99:99').localeCompare(b.deadline || '99:99') ||
      a.venue.localeCompare(b.venue) || a.race - b.race)
    .map(([key, row]) => ({
      date, key, row, color: row.race <= 6 ? colors[0] : colors[1],
      result: day.results?.[key],
    }));
}

function report(rows, calculate) {
  const bets = {}, results = {};
  for (const { date, key, row, result } of rows) {
    if (result?.status === 'cancelled') continue;
    const id = date + '|' + key;
    bets[id] = row.selection.tickets.map(bet => ({ bet, amount: 100 }));
    if (result?.status === 'confirmed' && Array.isArray(result.order) &&
        Array.isArray(result.refunds) && Number.isFinite(result.payout)) results[id] = result;
  }
  return calculate(bets, results);
}

function measures(stats) {
  const hits = stats.rows.filter(row => row.hit);
  const hitPayout = hits.reduce((sum, row) => sum + row.winningPayout, 0);
  const hitStake = hits.reduce((sum, row) => sum + row.spent, 0);
  return {
    レース数: stats.purchaseRaces, 確定数: stats.confirmedRaces, 的中数: stats.hitRaces,
    的中率: pct(stats.hitRaces, stats.decidedRaces), 投資額: yen(stats.spent),
    的中払戻: yen(stats.winningPayout), 的中時回収率: pct(hitPayout, hitStake), 収支: yen(stats.balance),
  };
}

const unknown = fields => Object.fromEntries(fields.map(field => [field, na]));
const amounts = ['レース数', '確定数', '的中数', '的中率', '投資額', '的中払戻', '的中時回収率', '収支'];
const independent = ['対象R', '確定R', '的中R', '的中率', '予定投資', '確定投資', '的中払戻', '的中時回収率', '収支'];

export function dailyRows(date, rows, calculate) {
  if (!rows.length) return [];
  const record = (title, group, values, status) => {
    const fields = { 日付: date, 集計表: title, 区分: group, ...values, 照合状態: status };
    return dailyColumns.map(label => fields[label] ?? '');
  };
  const summary = (title, group, selected) => {
    const stats = report(selected, calculate);
    const cancelled = selected.filter(({ result }) => result?.status === 'cancelled').length;
    const status = '照合済 ' + stats.confirmedRaces + '／未確定 ' + stats.pendingRaces + '／中止 ' + cancelled;
    return record(title, group, measures(stats), status);
  };
  const empty = (title, group, fields) => record(title, group, unknown(fields), na);
  const list = [];
  for (const group of groups) {
    const selected = rows.filter(({ row }) => row.selection.group === group);
    list.push(summary(group + '集計', '', selected));
    if (group === 'A' || group === 'B') {
      list.push(empty(group === 'A' ? 'A仮説集計【正式とは別集計】' : 'B仮説集計【8点】', '', amounts));
      for (const color of colors) {
        list.push(summary(group + '色別集計', color, selected.filter(row => row.color === color)));
      }
    }
    if (group === 'A') {
      const decided = selected.filter(({ result }) => result?.status === 'confirmed' && Array.isArray(result.order));
      const first = decided.filter(({ result }) => result.order[0] === 1).length;
      const second = decided.filter(({ result }) => result.order[1] === 1).length;
      list.push(record('A 1号艇検証', '', {
        確定数: decided.length, '1着': first, '2着': second, '3着以下': decided.length - first - second,
        '1着率': pct(first, decided.length), '2着以内率': pct(first + second, decided.length),
      }, '照合済 ' + decided.length));
      list.push(empty('A丸印艇検証', '', ['確定数', '1着', '2着', '3着以下', '2着以内', '2着以内率']));
    }
    if (group === 'B') list.push(empty('A・B共通狙い集計', '', ['対象数', '確定数', '的中数', '的中率', '予定投資', '確定投資', '的中払戻', '的中時回収率', '収支']));
    if (group === 'C') {
      const payouts = selected.filter(({ result }) => result?.status === 'confirmed' && Number.isFinite(result.payout));
      const paid = payouts.reduce((sum, { result }) => sum + result.payout, 0);
      const payoutFields = ['対象数', '結果確定数', '配当確認数', '公式配当合計', '平均配当'];
      list.push(empty('C推し配当・平均配当集計', '推し', payoutFields),
        empty('C推し配当・平均配当集計', '推し以外', payoutFields),
        record('C推し配当・平均配当集計', '全体', {
          対象数: selected.filter(({ result }) => result?.status !== 'cancelled').length,
          結果確定数: report(selected, calculate).confirmedRaces, 配当確認数: payouts.length,
          公式配当合計: payouts.length ? yen(paid) : '―',
          平均配当: payouts.length ? yen(Math.round(paid / payouts.length)) : '―',
        }, '照合済 ' + payouts.length),
        empty('C仮説集計【16点】', '', amounts), empty('C 1着印集計', '', ['回数']));
    }
  }
  list.push(summary('全体集計', '', rows));
  for (const category of ['A', 'B', '合計']) {
    list.push(empty('クロスファイヤー k集計【6点・独立検証】', category, independent));
    list.push(empty('クロスファイヤー画像版・独立集計【1R1件】', category, independent));
  }
  return list;
}

export function cumulativeRows(rows, calculate) {
  if (!rows.length) return [];
  return [...groups, '全体'].map(group => {
    const selected = rows.filter(({ row }) => group === '全体' || row.selection.group === group);
    const stats = report(selected, calculate);
    const { レース数, 確定数, 的中数, 的中率, 投資額, 的中時回収率, 収支 } = measures(stats);
    return [group, new Set(selected.map(({ date }) => date)).size, レース数, 確定数, 的中数, 的中率, 投資額,
      yen(stats.returned), 的中時回収率, 収支, 'ABC買い目・1点100円'];
  });
}

export function additionalRows(rows) {
  return rows.map(({ date, row, color, result }) => {
    const verified = row.selection.ranked?.length === 6;
    const confirmed = result?.status === 'confirmed';
    const cancelled = result?.status === 'cancelled';
    const status = cancelled ? '中止' : confirmed ? '照合済' : '未照合';
    const reasons = [];
    if (!verified) reasons.push('6艇数値の照合記録なし');
    if (cancelled) reasons.push('レース中止');
    else if (!confirmed) reasons.push(result?.reason || '結果未確定');
    else if (result.refunds?.length) reasons.push('返還あり');
    const source = confirmed || cancelled ? result.source ||
      'https://www.boatrace.jp/owpc/pc/race/pay?hd=' + date.replaceAll('-', '') : null;
    return [date, row.deadline || '', venues[Number(row.venue) - 1], row.race, row.selection.group, color,
      verified ? '照合済' : '未照合', status, reasons.join('／'), row.source, source,
      cancelled || confirmed && result.refunds?.length ? 0 : null];
  });
}
