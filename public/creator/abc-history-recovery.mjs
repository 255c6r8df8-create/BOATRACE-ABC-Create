import { restoreMissingDay } from './abc-storage.js?v=safari-cumulative';

const type = 'ABC_LOCAL_HISTORY_V1';
const datePattern = /^20\d\d-\d\d-\d\d$/;

export function bindPastHistory(button, status, since, getToday) {
  const origin = location.origin;
  button.addEventListener('click', () => {
    const before = getToday();
    const url = new URL('abc-local-history.html', location.href);
    url.search = new URLSearchParams({ mode: 'restore', since, before });
    const popup = window.open(url.href, '_blank');
    if (!popup) {
      status.textContent = '別画面を開けませんでした。Safariのポップアップ設定をご確認ください。';
      return;
    }

    button.disabled = true;
    status.textContent = '過去の保存記録を探しています。';
    const days = new Map();
    const timer = setTimeout(() => {
      window.removeEventListener('message', receive);
      button.disabled = false;
      status.textContent = '別画面から記録を受け取れませんでした。';
    }, 30_000);
    window.addEventListener('message', receive);

    async function receive(event) {
      if (event.source !== popup || event.origin !== origin || event.data?.type !== type) return;
      const { ready, done, date, day } = event.data;
      if (ready) {
        popup.postMessage({ type, action: 'read' }, origin);
        return;
      }
      if (!done) {
        if (typeof date === 'string' && datePattern.test(date) && date >= since && date < before && day) {
          days.set(date, day);
        }
        return;
      }

      clearTimeout(timer);
      window.removeEventListener('message', receive);
      const records = [...days.entries()];
      let restored = 0;
      let failed = 0;
      status.textContent = '見つかった過去の記録を確認しています。';
      for (let index = 0; index < records.length; index += 4) {
        const batch = records.slice(index, index + 4);
        const results = await Promise.allSettled(batch.map(([date, saved]) => restoreMissingDay(date, saved)));
        for (const result of results) {
          if (result.status === 'rejected') failed++;
          else if (result.value) restored++;
        }
      }
      button.disabled = false;
      if (!records.length) {
        status.textContent = 'Safariの別画面には、対象期間の過去の記録が見つかりませんでした。';
      } else {
        status.textContent = '過去の記録を' + records.length + '日分確認し、' + restored +
          '日分を累計に追加しました。' + (failed ? ' 取り込めなかった記録は' + failed + '日分です。' : '');
      }
    }
  });
}
