export const secondPlaceCriteria = {
  nationalTwo: '全国2連対率が高いほう',
  averageST: '平均STが早いほう',
  officialAbility: '公式能力指数が高いほう',
  motorTwo: 'モーター2連対率が高いほう',
};

export const thirdPlaceCriteria = {
  ...secondPlaceCriteria,
  inside: '内側（5号艇）',
  outside: '外側（6号艇）',
};

function metric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function compareBoats(criterion, boats, first, second) {
  const a = metric(boats.find(boat => boat.lane === first)?.[criterion]);
  const b = metric(boats.find(boat => boat.lane === second)?.[criterion]);
  if (a === null || b === null) return { status: 'missing' };
  if (a === b) return { status: 'tied' };
  const firstWins = criterion === 'averageST' ? a < b : a > b;
  return { status: 'selected', lane: firstWins ? first : second };
}

function selectByPriority(criteria, compare) {
  for (const criterion of Array.isArray(criteria) ? criteria : [criteria]) {
    const result = compare(criterion);
    if (result.status !== 'tied') return result;
  }
  return { status: 'tied' };
}

export function selectASecond(criteria, boats) {
  return selectByPriority(criteria, criterion => {
    if (!Object.hasOwn(secondPlaceCriteria, criterion)) throw Error('2着の比較条件を選んでください。');
    return compareBoats(criterion, boats, 2, 3);
  });
}

export function selectThirdBoat(criteria, boats) {
  return selectByPriority(criteria, criterion => {
    if (!Object.hasOwn(thirdPlaceCriteria, criterion)) throw Error('3着に残す条件を選んでください。');
    if (criterion === 'inside') return { status: 'selected', lane: 5 };
    if (criterion === 'outside') return { status: 'selected', lane: 6 };
    return compareBoats(criterion, boats, 5, 6);
  });
}

export function selectAFormation(secondCriteria, thirdCriteria, boats) {
  const second = selectASecond(secondCriteria, boats);
  if (second.status !== 'selected') return second;
  const third = selectThirdBoat(thirdCriteria, boats);
  if (third.status !== 'selected') return third;
  return {
    status: 'selected',
    remaining: third.lane,
    orders: [5 - second.lane, 4, third.lane].map(lane => '1' + second.lane + lane),
  };
}
