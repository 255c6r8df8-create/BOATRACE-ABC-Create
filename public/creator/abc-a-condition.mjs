export const secondPlaceCriteria = {
  nationalTwo: '全国2連対率が高いほう',
  averageST: '平均STが早いほう',
  officialAbility: '公式能力指数が高いほう',
  motorTwo: 'モーター2連対率が高いほう',
};

function metric(value) {
  if (typeof value === 'number') return Number.isFinite(value) ? value : null;
  if (typeof value !== 'string' || !/^\d+(?:\.\d+)?$/.test(value)) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function selectASecond(criterion, boats) {
  if (!Object.hasOwn(secondPlaceCriteria, criterion)) throw Error('2着の比較条件を選んでください。');
  const two = metric(boats.find(boat => boat.lane === 2)?.[criterion]);
  const three = metric(boats.find(boat => boat.lane === 3)?.[criterion]);
  if (two === null || three === null) return { status: 'missing' };
  if (two === three) return { status: 'tied' };
  const twoWins = criterion === 'averageST' ? two < three : two > three;
  return { status: 'selected', lane: twoWins ? 2 : 3 };
}
