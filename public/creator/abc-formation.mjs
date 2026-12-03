export const bFormations = {
  ten: ['1-234-234', '23-1-234'],
  twelve: ['1-23-2345', '23-1-2345'],
};

export function formationOrders(value, group) {
  const form = value.normalize('NFKC').trim();
  const relative = group === 'C';
  const format = relative ? /^[1-4]{1,4}-[1-4]{1,4}-[1-4]{1,4}$/ :
    /^[1-6]{1,6}-[1-6]{1,6}-[1-6]{1,6}$/;
  if (!format.test(form)) {
    throw Error(relative ? '1〜4を使い、123-1234-1234のように入力してください。' :
      '実際の艇番1〜6を使い、1-234-2345のように入力してください。');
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

export function bFormationOrders(variant, remainingLane = 5) {
  if (!Object.hasOwn(bFormations, variant)) throw Error('Bの買い目を選んでください。');
  if (![5, 6].includes(remainingLane)) throw Error('5号艇か6号艇を指定してください。');
  const forms = bFormations[variant].map(form => form.replaceAll('5', String(remainingLane)));
  return [...new Set(forms.flatMap(form => formationOrders(form, 'B')))];
}

export function reportFormation(days, group, formation, calculate) {
  const relative = group === 'C';
  const purchases = {};
  const results = {};
  for (const [date, day] of days) {
    for (const [key, row] of Object.entries(day.entries)) {
      const result = day.results[key];
      if (row.selection?.group !== group || result?.status !== 'confirmed') continue;
      const finish = result.order;
      if (!Array.isArray(finish) || finish.length !== 3 || new Set(finish).size !== 3 ||
          !finish.every(lane => Number.isInteger(lane) && lane >= 1 && lane <= 6)) continue;
      const pattern = String(row.selection.pattern ?? '');
      const lanes = [...pattern].sort();
      if (relative && (!/^[1-6]{4}$/.test(pattern) || new Set(lanes).size !== 4 ||
          !finish.every(lane => lanes.includes(String(lane))))) continue;

      const id = date + '|' + key;
      const orders = typeof formation === 'function' ? formation(id) : formation;
      if (!orders?.length) continue;
      purchases[id] = orders.map(order => ({
        bet: relative ? [...order].map(position => lanes[Number(position) - 1]).join('') : order,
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
