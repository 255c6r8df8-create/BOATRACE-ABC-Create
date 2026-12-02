export const firstDate = '2026-11-27';

const percent = (matches, total) => total ? (matches / total * 100).toFixed(1) + '%' : '―';

export const finishRateColumns = ['区分・条件', '一致／確定', '割合'];

export function finishRateCounts(rows) {
  const counts = { A: { matches: 0, total: 0 }, B: { matches: 0, total: 0 }, C: { matches: 0, total: 0 } };
  for (const { date, row, result } of rows) {
    const group = row.selection.group;
    const order = result?.order;
    if (date < firstDate || !counts[group] || result?.status !== 'confirmed' ||
        !Array.isArray(order) || order.length !== 3 || new Set(order).size !== 3 ||
        !order.every(lane => Number.isInteger(lane) && lane >= 1 && lane <= 6)) continue;

    const pattern = String(row.selection.pattern ?? '');
    if (group === 'C' && (!/^[1-6]{4}$/.test(pattern) || new Set(pattern).size !== 4)) continue;

    counts[group].total++;
    const matches = group === 'C' ? order.every(lane => pattern.includes(String(lane))) : order[0] === 1;
    if (matches) counts[group].matches++;
  }
  return counts;
}

export function finishRateRows(rows) {
  const counts = finishRateCounts(rows);
  return [
    ['A｜1号艇1着', counts.A],
    ['B｜1号艇1着', counts.B],
    ['C｜パターン内決着', counts.C],
  ].map(([label, { matches, total }]) => [label, matches + ' / ' + total, percent(matches, total)]);
}
