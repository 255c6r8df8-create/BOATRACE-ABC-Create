export const secondPlaceCriteria = {
  nationalTwo: '全国2連対率が高いほう',
  averageST: '平均STが早いほう',
  officialAbility: '公式能力指数が高いほう',
  motorTwo: 'モーター2連対率が高いほう',
};

export const thirdPlaceExclusionCriteria = {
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

export function selectASecond(criterion, boats) {
  if (!Object.hasOwn(secondPlaceCriteria, criterion)) throw Error('2着の比較条件を選んでください。');
  return compareBoats(criterion, boats, 2, 3);
}

export function selectThirdExclusion(criterion, boats) {
  if (!Object.hasOwn(thirdPlaceExclusionCriteria, criterion)) throw Error('3着から外す条件を選んでください。');
  if (criterion === 'inside') return { status: 'selected', lane: 5 };
  if (criterion === 'outside') return { status: 'selected', lane: 6 };
  return compareBoats(criterion, boats, 5, 6);
}

export function selectAFormation(secondCriterion, exclusionCriterion, boats) {
  const second = selectASecond(secondCriterion, boats);
  if (second.status !== 'selected') return second;
  const exclusion = selectThirdExclusion(exclusionCriterion, boats);
  if (exclusion.status !== 'selected') return exclusion;
  const excluded = exclusion.lane;
  return {
    status: 'selected',
    excluded,
    orders: [5 - second.lane, 4, 11 - excluded].map(lane => '1' + second.lane + lane),
  };
}
