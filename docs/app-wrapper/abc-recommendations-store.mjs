export const recommendationPrefix = 'BOAT_LAB_RECOMMENDATION_V1|';
const datePattern = /^20\d\d-\d\d-\d\d$/;
const racePattern = /^(0[1-9]|1\d|2[0-4]):([1-9]|1[0-2])$/;

export function selectedRaces() {
  const races = [];
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (!name?.startsWith(recommendationPrefix) || localStorage.getItem(name) !== '1') continue;
    const [date, key] = name.slice(recommendationPrefix.length).split('|');
    if (datePattern.test(date) && racePattern.test(key)) races.push({ date, key });
  }
  return races;
}
