function database() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('BOATRACE_ABC_20261127', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('days');
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  });
}

export async function accessDay(date, changes) {
  const db = await database();
  try {
    return await new Promise((resolve, reject) => {
      const tx = db.transaction('days', changes ? 'readwrite' : 'readonly');
      const store = tx.objectStore('days');
      const request = store.get(date);
      let day;
      request.onsuccess = () => {
        day = request.result ?? { entries: {}, results: {} };
        if (!changes) return;
        for (const [key, entry] of Object.entries(changes.entries ?? {})) {
          if (entry === null) delete day.entries[key];
          else if (!day.entries[key] || entry.retrievedAt >= day.entries[key].retrievedAt) day.entries[key] = entry;
        }
        for (const [key, result] of Object.entries(changes.results ?? {})) {
          if (!day.results[key] || result.retrievedAt >= day.results[key].retrievedAt) day.results[key] = result;
        }
        store.put(day, date);
      };
      tx.oncomplete = () => resolve(day);
      tx.onabort = () => reject(tx.error || Error('保存を完了できませんでした。'));
    });
  } finally {
    db.close();
  }
}
