function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('BOATRACE_ABC_20261127', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('days');
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(Error('端末の保存領域に接続できません。'));
    }, 3500);
    request.onerror = () => {
      clearTimeout(timer);
      reject(request.error);
    };
    request.onsuccess = () => {
      clearTimeout(timer);
      if (expired) request.result.close();
      else resolve(request.result);
    };
  });
}

const backupKey = date => 'BOATRACE_ABC_DAY_V1|' + date;
const memory = new Map();

function readBackup(date) {
  let latest = memory.get(date);
  for (const name of ['sessionStorage', 'localStorage']) {
    try {
      const day = JSON.parse(globalThis[name].getItem(backupKey(date)));
      if (day?.entries && day?.results && Number.isFinite(day.savedAt) &&
          (!latest || day.savedAt > latest.savedAt)) latest = day;
    } catch {}
  }
  return latest;
}

function rememberDay(date, day) {
  memory.set(date, structuredClone(day));
  let stored = false;
  for (const name of ['sessionStorage', 'localStorage']) {
    try {
      globalThis[name].setItem(backupKey(date), JSON.stringify(day));
      stored = true;
    } catch {}
  }
  return stored;
}

function updateDay(day, changes) {
  if (!changes) return day;
  const next = { entries: { ...day.entries }, results: { ...day.results },
    savedAt: Math.max(Date.now(), (day.savedAt || 0) + 1) };
  for (const [key, entry] of Object.entries(changes.entries ?? {})) {
    if (entry === null) delete next.entries[key];
    else if (!next.entries[key] || entry.retrievedAt >= next.entries[key].retrievedAt) next.entries[key] = entry;
  }
  for (const [key, result] of Object.entries(changes.results ?? {})) {
    if (!next.results[key] || result.retrievedAt >= next.results[key].retrievedAt) next.results[key] = result;
  }
  return next;
}

async function accessDatabase(date, changes, backup) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('days', changes ? 'readwrite' : 'readonly');
      const store = tx.objectStore('days');
      const request = store.get(date);
      let day;
      request.onsuccess = () => {
        const saved = request.result;
        const prior = backup && (!saved || backup.savedAt > (saved.savedAt || 0))
          ? backup : saved;
        day = updateDay(prior ?? { entries: {}, results: {} }, changes);
        if (changes) store.put(day, date);
      };
      tx.oncomplete = () => resolve(day);
      tx.onabort = () => reject(tx.error || Error('保存を完了できませんでした。'));
    });
  } finally {
    db.close();
  }
}

export async function accessDay(date, changes) {
  const backup = readBackup(date);
  let day;
  try {
    day = await accessDatabase(date, changes, backup);
  } catch (error) {
    if (!changes && !backup) throw error;
    day = updateDay(backup ?? { entries: {}, results: {} }, changes);
    const stored = rememberDay(date, day);
    return { ...day, storageWarning: stored
      ? ' ／ 予備保存を使用しました。' : ' ／ この画面を開いている間だけ保持できます。' };
  }
  if (day.savedAt || Object.keys(day.entries).length || Object.keys(day.results).length) {
    rememberDay(date, { ...day, savedAt: day.savedAt || 0 });
  }
  return day;
}
