const childOrigin = 'https://boatrace-abc-create.255c6r8df8.workers.dev';
const protocol = 'ABC_RACE_CACHE_V1';
const lifetime = 3 * 86_400_000;
const datePattern = /^20\d{2}-\d{2}-\d{2}$/;
const venuePattern = /^(?:0[1-9]|1\d|2[0-4])$/;
let opening;

function openCache() {
  return opening ??= new Promise((resolve, reject) => {
    const request = indexedDB.open('BOAT_LAB_RACE_CACHE_V1', 1);
    request.onupgradeneeded = () => {
      const store = request.result.createObjectStore('cache');
      store.createIndex('savedAt', 'savedAt');
    };
    request.onerror = () => reject(request.error);
    request.onsuccess = () => {
      const db = request.result;
      const expired = db.transaction('cache', 'readwrite').objectStore('cache').index('savedAt')
        .openCursor(IDBKeyRange.upperBound(Date.now() - lifetime));
      expired.onsuccess = () => {
        if (expired.result) {
          expired.result.delete();
          expired.result.continue();
        }
      };
      resolve(db);
    };
  }).catch(error => {
    opening = undefined;
    throw error;
  });
}

function current(value) {
  return Number.isFinite(value?.savedAt) && value.savedAt > Date.now() - lifetime &&
    value.savedAt <= Date.now() + 60_000;
}

function validValue(kind, date, venue, value) {
  if (!current(value)) return false;
  try {
    if (JSON.stringify(value).length > 40_000) return false;
  } catch { return false; }
  if (kind === 'schedule') {
    const { schedule } = value;
    return schedule?.date === date && Array.isArray(schedule.venues) && schedule.venues.length <= 24 &&
      schedule.venues.every(code => venuePattern.test(code)) &&
      Array.isArray(schedule.statuses) && schedule.statuses.length <= 24;
  }
  return Array.isArray(value.entries) && value.entries.length <= 12 && value.entries.every(entry =>
    entry?.date === date && entry.venue === venue && Number.isInteger(entry.race) &&
    entry.race >= 1 && entry.race <= 12 && Number.isFinite(Date.parse(entry.retrievedAt)) &&
    Array.isArray(entry.boats) && entry.boats.length === 6 &&
    entry.source === 'https://www.boatrace.jp/owpc/pc/race/racelist?rno=' +
      entry.race + '&jcd=' + venue + '&hd=' + date.replaceAll('-', ''));
}

function mergeRoster(previous, incoming) {
  const entries = new Map(previous.entries.map(entry => [entry.race, entry]));
  for (const entry of incoming.entries) {
    const old = entries.get(entry.race);
    if (!old || Date.parse(entry.retrievedAt) >= Date.parse(old.retrievedAt)) entries.set(entry.race, entry);
  }
  const deadlines = incoming.timesAt >= previous.timesAt ? incoming : previous;
  return { ...deadlines, entries: [...entries.values()], savedAt: Math.max(previous.savedAt, incoming.savedAt) };
}

window.addEventListener('message', async event => {
  const request = event.data;
  const frame = document.getElementById('results-frame');
  if (event.origin !== childOrigin || !frame || event.source !== frame.contentWindow ||
      request?.type !== protocol || !datePattern.test(request.date)) return;
  const { action, requestId, kind, date, venue, value } = request;
  if (kind !== 'schedule' && (kind !== 'roster' || !venuePattern.test(venue))) return;
  if (action !== 'read' && (action !== 'write' || !validValue(kind, date, venue, value))) return;
  const key = kind + '|' + date + (kind === 'roster' ? '|' + venue : '');
  const reply = saved => event.source.postMessage({ type: protocol, requestId, value: saved }, childOrigin);
  try {
    const db = await openCache();
    const store = db.transaction('cache', action === 'write' ? 'readwrite' : 'readonly').objectStore('cache');
    const read = store.get(key);
    read.onsuccess = () => {
      const previous = current(read.result) ? read.result : null;
      if (action === 'read') reply(previous);
      else if (previous && kind === 'roster') store.put(mergeRoster(previous, value), key);
      else if (!previous || value.savedAt >= previous.savedAt) store.put(value, key);
    };
    if (action === 'read') read.onerror = () => reply(null);
  } catch {
    if (action === 'read') reply(null);
  }
});
