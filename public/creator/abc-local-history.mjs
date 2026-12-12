import { localHistoryDates, readLocalHistoryDay } from './abc-storage.js?v=history-read-1';

const appOrigin = 'https://boatrace-abc-app.pages.dev';
const type = 'ABC_LOCAL_HISTORY_V1';
const params = new URL(location.href).searchParams;
const since = params.get('since');
const until = params.get('before');
const openerOrigin = params.get('mode') === 'restore' ? location.origin : appOrigin;
const status = document.getElementById('history-state');
const validSince = /^20\d\d-\d\d-\d\d$/.test(since ?? '');

async function sendHistory(target, origin) {
  let count = 0;
  try {
    for (const date of await localHistoryDates(since)) {
      if (until && date >= until) continue;
      const day = await readLocalHistoryDay(date);
      if (!day?.entries || !day?.results) continue;
      target.postMessage({ type, date, day }, origin);
      count++;
    }
  } finally {
    target.postMessage({ type, done: true }, origin);
    if (count) {
      status.textContent = origin === appOrigin ? '旧記録を累計画面に読み込みました。元の画面に戻れます。'
        : '過去の記録を元の画面に送りました。元の画面で結果を確認してください。';
    } else {
      status.textContent = 'この画面から読み込める旧記録はありませんでした。';
    }
  }
}

if (validSince && window.parent !== window && document.referrer &&
    new URL(document.referrer).origin === appOrigin) {
  void sendHistory(window.parent, appOrigin);
} else if (validSince && window.opener) {
  const parent = window.opener;
  function receive(event) {
    if (event.source !== parent || event.origin !== openerOrigin ||
      event.data?.type !== type || event.data?.action !== 'read') return;
    window.removeEventListener('message', receive);
    void sendHistory(parent, openerOrigin);
  }
  window.addEventListener('message', receive);
  parent.postMessage({ type, ready: true }, openerOrigin);
} else {
  status.textContent = 'ボート研究の累計画面から開いてください。';
}
