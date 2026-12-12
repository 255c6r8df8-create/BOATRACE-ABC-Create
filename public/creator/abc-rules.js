const patterns = new Set(['1234', '1235', '1236', '1245', '1345']);
const holeForms = ['12-124-124', '12-125-125', '13-134-134', '13-135-135'];

export const classificationVersion = 1;

export function eligibleLaneOne(group, grade) {
  const aGrade = grade === 'A1' || grade === 'A2';
  const bGrade = grade === 'B1' || grade === 'B2';
  if (!aGrade && !bGrade) throw Error('1号艇の級別を確認できません。');
  return group === 'C' ? bGrade : aGrade;
}

export function raceColor(race) {
  return race <= 6 ? '🔵' : '🟢';
}

export function classify(boats) {
  if (!Array.isArray(boats) || boats.length !== 6) throw Error('6艇の出走情報が必要です。');
  const ranked = boats.map(({ lane, nationalTwo }) => {
    if (!Number.isInteger(lane) || lane < 1 || lane > 6 ||
        !/^\d{1,3}(?:\.\d{1,2})?$/.test(String(nationalTwo)) || Number(nationalTwo) > 100) {
      throw Error('6艇の全国2連対率が揃っていません。');
    }
    return { lane, rate: Number(nationalTwo) };
  }).sort((a, b) => b.rate - a.rate || a.lane - b.lane);
  const lanes = ranked.map(boat => boat.lane);
  if (new Set(lanes).size !== 6) throw Error('艇番が重複しています。');

  const pattern = lanes.slice(0, 4).sort().join('');
  if (!patterns.has(pattern)) return null;

  const group = lanes[0] === 1 ? (pattern === '1234' ? 'A' : 'B') : 'C';
  if (!eligibleLaneOne(group, boats.find(boat => boat.lane === 1).grade)) return null;
  let forms;
  if (group === 'A') forms = ['1-234-234'];
  else if (group === 'B') forms = ['1-' + lanes.slice(1, 4).join('') + '-' + lanes.slice(1, 5).join('')];
  else forms = holeForms.map(form => form.replace(/[1-5]/g, rank => lanes[Number(rank) - 1]));

  const tickets = new Set();
  for (const form of forms) {
    const [first, second, third] = form.split('-');
    for (const a of first) for (const b of second) for (const c of third) {
      if (a !== b && a !== c && b !== c) tickets.add(a + b + c);
    }
  }
  return { group, pattern, forms, tickets: [...tickets], ranked };
}
