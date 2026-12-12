import { localHistoryDates, readLocalHistoryDay } from './abc-storage.js?v=history-read-1';

const appOrigin = 'https://boatrace-abc-app.pages.dev';
const type = 'ABC_LOCAL_HISTORY_V1';
const since = new URL(location.href).searchParams.get('since');
const status = document.getElementById('history-state');
const validSince = /^20\d\d-\d\d-\d\d$/.test(since ?? '');

async function sendHistory(target) {
  let count = 0;
  try {
    for (const date of await localHistoryDates(since)) {
      const day = await readLocalHistoryDay(date);
      if (!day?.entries || !day?.results) continue;
      target.postMessage({ type, date, day }, appOrigin);
      count++;
    }
  } finally {
    target.postMessage({ type, done: true }, appOrigin);
    status.textContent = count ? '旧記録を累計画面に読み込みました。元の画面に戻れます。'
      : 'この画面から読み込める旧記録はありませんでした。';
  }
}

if (validSince && window.parent !== window && document.referrer &&
    new URL(document.referrer).origin === appOrigin) {
  void sendHistory(window.parent);
} else if (validSince && window.opener) {
  const parent = window.opener;
  function receive(event) {
    if (event.source !== parent || event.origin !== appOrigin ||
      event.data?.type !== type || event.data?.action !== 'read') return;
    window.removeEventListener('message', receive);
    void sendHistory(parent);
  }
  window.addEventListener('message', receive);
  parent.postMessage({ type, ready: true }, appOrigin);
} else {
  status.textContent = 'ボート研究の累計画面から開いてください。';
}
