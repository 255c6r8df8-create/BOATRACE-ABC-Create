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
    const saved = next.results[key];
    if (result.status === 'unconfirmed' && ['confirmed', 'cancelled'].includes(saved?.status)) continue;
    if (!saved || result.retrievedAt >= saved.retrievedAt) next.results[key] = result;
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

async function accessFrameDay(date, changes) {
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

const hostOrigin = 'https://boatrace-abc-app.pages.dev';
const hostType = 'ABC_DAILY_HOST_V1';

function requestHost(action, date, extra = {}) {
  return new Promise((resolve, reject) => {
    const requestId = crypto.randomUUID();
    const timer = setTimeout(() => finish(() => reject(Error('アプリ本体の保存領域に接続できません。'))), 3500);
    function finish(callback) {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      callback();
    }
    function receive(event) {
      const reply = event.data;
      if (event.source !== window.parent || event.origin !== hostOrigin ||
          reply?.type !== hostType || reply.requestId !== requestId) return;
      finish(() => reply.ok ? resolve(reply) : reject(Error(reply.error)));
    }
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: hostType, requestId, action, date, ...extra }, hostOrigin);
  });
}

export async function accessDay(date, changes) {
  if (window.parent === window || new URL(window.location.href).searchParams.get('app_storage') !== 'host-v1') {
    return accessFrameDay(date, changes);
  }

  try {
    let { day } = await requestHost('read', date);
    let frameDay;
    if (!day) {
      // Import the iframe's existing day only when the app has no copy.
      frameDay = await accessFrameDay(date).catch(() => null);
    }
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!changes && day) return day;
      const previous = day ?? frameDay ?? { entries: {}, results: {} };
      if (!changes && !previous.savedAt) return previous;
      const next = updateDay(previous, changes);
      const reply = await requestHost('save', date, { expected: day?.savedAt ?? null, day: next });
      if (!reply.conflict) {
        rememberDay(date, reply.day);
        return reply.day;
      }
      day = reply.day;
    }
    throw Error('保存データの更新が重なりました。');
  } catch (error) {
    if (changes) throw error;
    const fallback = await accessFrameDay(date);
    return { ...fallback, storageWarning: ' ／ アプリ本体の保存分を確認できません。' };
  }
}

// Used by analysis to discover old iframe records without writing to either store.
export async function localHistoryDates(since) {
  const validDate = date => /^20\d\d-\d\d-\d\d$/.test(date) && date >= since;
  const dates = new Set();
  try {
    const db = await database();
    try {
      const keys = await new Promise((resolve, reject) => {
        const request = db.transaction('days', 'readonly').objectStore('days').getAllKeys();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      for (const key of keys) if (typeof key === 'string' && validDate(key)) dates.add(key);
    } finally {
      db.close();
    }
  } catch {}
  const prefix = backupKey('');
  for (const name of ['sessionStorage', 'localStorage']) {
    try {
      const storage = globalThis[name];
      for (let i = 0; i < storage.length; i++) {
        const key = storage.key(i);
        if (key?.startsWith(prefix) && validDate(key.slice(prefix.length))) dates.add(key.slice(prefix.length));
      }
    } catch {}
  }
  return [...dates].sort();
}

export async function readLocalHistoryDay(date) {
  const backup = readBackup(date);
  return accessDatabase(date, null, backup).catch(() => backup);
}

export async function restoreMissingDay(date, saved) {
  if (!Number.isSafeInteger(saved?.savedAt) || saved.savedAt <= 0 ||
      !saved.entries || !saved.results ||
      (!Object.keys(saved.entries).length && !Object.keys(saved.results).length)) return false;
  const { day } = await requestHost('read', date);
  if (day) return false;
  // A null expected version preserves a day saved by another tab in the meantime.
  const reply = await requestHost('save', date, { expected: null, day: saved });
  return !reply.conflict;
}

// The current-day read imports that day. Recover the other saved days for cumulative analysis.
export async function restoreMissingLocalDays(since, currentDate) {
  if (window.parent === window ||
      new URL(window.location.href).searchParams.get('app_storage') !== 'host-v1') return;

  const dates = (await localHistoryDates(since)).filter(date => date !== currentDate);
  for (let index = 0; index < dates.length; index += 4) {
    await Promise.allSettled(dates.slice(index, index + 4).map(async date =>
      restoreMissingDay(date, await readLocalHistoryDay(date))));
  }
}
