export function formationOrders(value) {
  const form = value.normalize('NFKC').trim();
  if (!/^[1-4]{1,4}-[1-4]{1,4}-[1-4]{1,4}$/.test(form)) {
    throw Error('1〜4を使い、123-1234-1234のように入力してください。');
  }
  const [first, second, third] = form.split('-');
  const orders = new Set();
  for (const a of first) {
    for (const b of second) {
      for (const c of third) {
        if (a !== b && a !== c && b !== c) orders.add(a + b + c);
      }
    }
  }
  if (!orders.size) throw Error('異なる3艇を組み合わせてください。');
  return [...orders];
}

export function reportCFormation(days, orders, calculate) {
  const purchases = {};
  const results = {};
  for (const [date, day] of days) {
    for (const [key, row] of Object.entries(day.entries)) {
      const result = day.results[key];
      const pattern = String(row.selection?.pattern ?? '');
      if (row.selection?.group !== 'C' || !/^[1-6]{4}$/.test(pattern) ||
          new Set(pattern).size !== 4 || result?.status !== 'confirmed') continue;
      const lanes = [...pattern].sort();
      const finish = result.order;
      if (!Array.isArray(finish) || finish.length !== 3 || new Set(finish).size !== 3 ||
          !finish.every(lane => Number.isInteger(lane) && lanes.includes(String(lane)))) continue;

      const id = date + '|' + key;
      purchases[id] = orders.map(order => ({
        bet: [...order].map(position => lanes[Number(position) - 1]).join(''),
        amount: 100,
      }));
      results[id] = result;
    }
  }
  const report = calculate(purchases, results);
  const hitStake = report.rows.reduce((sum, row) => sum + (row.hit ? row.spent : 0), 0);
  return {
    races: report.confirmedRaces,
    hits: report.hitRaces,
    hitPayout: report.winningPayout,
    hitStake,
  };
}
