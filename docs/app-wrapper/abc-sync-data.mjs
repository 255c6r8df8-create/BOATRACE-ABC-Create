export const syncEndpoint = 'https://boatrace-abc-create.255c6r8df8.workers.dev/api/abc-sync/';
export const syncKeyName = 'BOAT_LAB_SYNC_KEY_V1';

const recordTime = (record) => Date.parse(record?.retrievedAt) || 0;
const final = (record) => record?.status === 'confirmed' || record?.status === 'cancelled';

export function mergeDailyRecords(current, incoming) {
  const entries = { ...current?.entries };
  const results = { ...current?.results };
  let changed = false;
  for (const [key, entry] of Object.entries(incoming?.entries ?? {})) {
    if (!entries[key] || recordTime(entry) > recordTime(entries[key])) {
      entries[key] = entry;
      changed = true;
    }
  }
  for (const [key, result] of Object.entries(incoming?.results ?? {})) {
    const before = results[key];
    if (!before || (final(result) && !final(before)) ||
        (final(result) === final(before) && recordTime(result) > recordTime(before))) {
      results[key] = result;
      changed = true;
    }
  }
  return { entries, results, changed };
}
