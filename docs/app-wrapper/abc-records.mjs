import { mergeDailyRecords } from './abc-sync-data.mjs?v=20261129-management';

const format = 'BOAT_LAB_ABC_BACKUP_V1';
const storage = window.abcDailySyncStorage;
const status = document.getElementById('abc-transfer-status');
const datePattern = /^20\d{2}-\d{2}-\d{2}$/;
const raceKey = /^(0[1-9]|1\d|2[0-4]):(1[0-2]|[1-9])$/;
const isRecord = value => value && typeof value === 'object' && !Array.isArray(value);
const isDate = value => typeof value === 'string' && datePattern.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

function validEntry([key, row], date) {
  if (!raceKey.test(key) || !isRecord(row) || key !== row.venue + ':' + row.race) return false;
  const source = 'https://www.boatrace.jp/owpc/pc/race/racelist?rno=' + row.race +
    '&jcd=' + row.venue + '&hd=' + date.replaceAll('-', '');
  const selection = row.selection;
  return (!row.source || row.source === source) && (selection == null || (
    ['A', 'B', 'C'].includes(selection.group) && typeof selection.pattern === 'string' &&
    Array.isArray(selection.forms) && selection.forms.every(form => typeof form === 'string') &&
    Array.isArray(selection.tickets) && selection.tickets.every(ticket => typeof ticket === 'string')
  ));
}

function validResult([key, row]) {
  if (!raceKey.test(key) || !isRecord(row)) return false;
  if (row.status === 'cancelled' || row.status === 'unconfirmed') return true;
  const isBoat = value => Number.isInteger(value) && value >= 1 && value <= 6;
  return row.status === 'confirmed' && Array.isArray(row.order) && row.order.length === 3 &&
    row.order.every(isBoat) && Array.isArray(row.refunds) && row.refunds.every(isBoat) &&
    Number.isFinite(row.payout);
}

function validDay(date, day) {
  return isDate(date) && isRecord(day?.entries) && isRecord(day?.results) &&
    Object.entries(day.entries).every(entry => validEntry(entry, date)) &&
    Object.entries(day.results).every(validResult);
}

function setStatus(message, error = false) {
  status.dataset.error = String(error);
  status.textContent = message;
}

document.getElementById('abc-export').addEventListener('click', async event => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const dates = (await storage.dates()).sort();
    const records = [];
    for (const date of dates) {
      const day = await storage.read(date);
      if (day) records.push([date, day]);
    }
    if (!records.length) throw Error('この端末に書き出せる記録がありません。');
    const blob = new Blob([JSON.stringify({ format, records })], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'boat-research-abc-' + dates.at(-1) + '.json';
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1_000);
    setStatus(records.length + '日分を書き出しました。');
  } catch (error) {
    setStatus(error.message || '記録を書き出せませんでした。', true);
  } finally {
    button.disabled = false;
  }
});

document.getElementById('abc-import').addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const button = form.querySelector('button');
  button.disabled = true;
  let processed = 0;
  try {
    const file = document.getElementById('abc-file').files[0];
    if (!file) throw Error('保存記録ファイルを選んでください。');
    let backup;
    try { backup = JSON.parse(await file.text()); } catch { throw Error('保存記録ファイルを読み取れません。'); }
    const records = backup?.records;
    if (backup?.format !== format || !Array.isArray(records) || !records.length ||
        !records.every(record => Array.isArray(record) && record.length === 2 && validDay(...record)) ||
        new Set(records.map(([date]) => date)).size !== records.length) {
      throw Error('ボート研究から書き出した保存記録ファイルを選んでください。');
    }
    let changed = 0;
    for (const [date, day] of records) {
      if (await storage.apply(date, day, mergeDailyRecords)) changed++;
      processed++;
    }
    setStatus(records.length + '日分を確認し、' + changed + '日分の記録を追加・更新しました。');
    form.reset();
  } catch (error) {
    setStatus((processed ? processed + '日分まで処理しました。 ' : '') + (error.message || '記録を取り込めませんでした。'), true);
  } finally {
    button.disabled = false;
  }
});
