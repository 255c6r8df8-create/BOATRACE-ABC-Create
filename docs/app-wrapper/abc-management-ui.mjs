import { additionalColumns, additionalRows, cumulativeColumns, cumulativeRows, dailyColumns, dailyRows, firstDate, recordsForDay } from './abc-management.mjs?v=20261129-hit-return';
import { mergeDailyRecords, syncEndpoint, syncKeyName } from './abc-sync-data.mjs?v=20261129-management';

import { finishRateColumns, finishRateRows } from './abc-finish-rates.mjs?v=20261203';
import { recommendationPrefix, selectedRaces } from './abc-recommendations-store.mjs?v=1';

const get = id => document.getElementById(id);
const params = new URL(window.location.href).searchParams;
const analysisMode = params.get('view') === 'analysis';
const report = params.get('report');
let recommendations = new Set();
const dayPicker = get('day');
const status = get('status');
const storage = window.abcDailySyncStorage;
const { calculate } = globalThis.ABCDaily;
const days = new Map();
const remoteVersions = new Map();
const legacyDays = new Map();
const appOrigin = 'https://boatrace-abc-app.pages.dev';
const workerOrigin = new URL(syncEndpoint).origin;
let legacyChanged = false;
let lookingForLegacy = false;
let recoveryFrame;
let recoveryPopup;
let selectedDate;
let running = false;
let showAdditional = false;

function renderTable(id, columns, rows) {
  const container = get(id);
  container.replaceChildren();
  if (!rows.length) {
    container.textContent = '表示できる記録はありません。';
    return;
  }
  const table = document.createElement('table');
  const header = table.createTHead().insertRow();
  for (const label of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = label;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const data of rows) {
    const row = body.insertRow();
    for (const value of data) row.insertCell().textContent = value ?? '';
  }
  container.append(table);
}

function renderCumulative(records = [...days.values()].flatMap(day => day.records)) {
  renderTable('cumulative-table', cumulativeColumns, cumulativeRows(records, calculate));
}

function refreshRecommendations() {
  try {
    const next = new Set(selectedRaces().map(({ date, key }) => date + '|' + key));
    const changed = next.size !== recommendations.size || [...next].some(id => !recommendations.has(id));
    recommendations = next;
    return changed;
  } catch {
    return false;
  }
}

function render() {
  if (analysisMode) {
    const records = [...days.values()].flatMap(day => day.records);
    renderCumulative(records);
    renderTable('finish-cumulative-table', finishRateColumns, records.length ? finishRateRows(records) : []);
    const marked = records.filter(({ date, key }) => recommendations.has(date + '|' + key));
    renderTable('recommendations-cumulative-table', cumulativeColumns, cumulativeRows(marked, calculate));
    return;
  }
  const dates = [...days.keys()].sort().reverse();
  const date = dates.includes(selectedDate) ? selectedDate : dates[0];
  if (dates.length !== dayPicker.options.length ||
      dates.some((value, index) => value !== dayPicker.options[index].value)) {
    dayPicker.replaceChildren(...dates.map(value => new Option(value, value)));
  }
  dayPicker.value = date || '';
  dayPicker.disabled = !dates.length;
  const rows = days.get(date)?.records ?? [];
  if (showAdditional) renderTable('additional-table', additionalColumns, additionalRows(rows));
  else {
    renderTable('daily-table', dailyColumns, dailyRows(date, rows, calculate));
    renderCumulative();
  }
}

function setStatus(message, isError = false) {
  if (status.textContent !== message) status.textContent = message;
  status.dataset.error = String(isError);
}

async function readSync(key, path, params) {
  const url = new URL(path, syncEndpoint);
  url.search = new URLSearchParams(params);
  const response = await fetch(url, {
    headers: { Authorization: 'Bearer ' + key },
    cache: 'no-store',
    signal: AbortSignal.timeout(8_000),
  });
  if (!response.ok) throw Error('同期データを読み込めませんでした。');
  return response.json();
}

async function loadLocal(date, remoteDay) {
  const day = await storage.read(date);
  const preferred = remoteDay ? mergeDailyRecords(day, remoteDay) : day;
  const legacyDay = legacyDays.get(date);
  const merged = legacyDay ? {
    entries: { ...legacyDay.entries, ...preferred?.entries },
    results: { ...legacyDay.results, ...preferred?.results },
  } : preferred;
  const previous = days.get(date);
  if (!remoteDay && (day?.savedAt ?? null) === (previous?.localVersion ?? null) &&
    legacyDay === previous?.legacyDay) return false;
  const records = recordsForDay(date, merged);
  if (records.length) days.set(date, { localVersion: day?.savedAt ?? null, legacyDay, records });
  else days.delete(date);
  return Boolean(previous || records.length);
}

async function loadCloud(key) {
  const { dates } = await readSync(key, 'dates', { since: firstDate });
  if (!Array.isArray(dates)) throw Error('同期日付を確認できません。');
  const pending = dates.filter(({ date, version }) =>
    /^20\d{2}-\d{2}-\d{2}$/.test(date) && date >= firstDate &&
    Number.isSafeInteger(version) && remoteVersions.get(date) !== version);
  while (pending.length) {
    const batch = pending.splice(0, 6);
    const settled = await Promise.allSettled(batch.map(async ({ date, version }) => {
      const { day } = await readSync(key, 'day', { date });
      if (!day) return false;
      await storage.apply(date, day, mergeDailyRecords);
      const changed = await loadLocal(date, day);
      remoteVersions.set(date, version);
      return changed;
    }));
    if (settled.some(result => result.status === 'fulfilled' && result.value)) render();
    if (settled.some(result => result.status === 'rejected')) throw Error('一部の同期データを読み込めませんでした。');
  }
}

async function refresh() {
  if (running || document.hidden) return;
  running = true;
  legacyChanged = false;
  try {
    const keys = [...new Set([...await storage.dates(), ...legacyDays.keys()])].filter(date => date >= firstDate);
    const updated = await Promise.all(keys.map(date => loadLocal(date)));
    const activeTable = analysisMode ? 'cumulative-table' : showAdditional ? 'additional-table' : 'daily-table';
    const recommendationsChanged = analysisMode && refreshRecommendations();
    if (recommendationsChanged || updated.some(Boolean) || !get(activeTable).hasChildNodes()) render();
    let key;
    try { key = localStorage.getItem(syncKeyName); } catch {}
    if (/^[0-9a-f]{64}$/.test(key ?? '')) await loadCloud(key);
    setStatus(days.size
      ? '2026年11月27日以降の保存済み記録 ' + days.size + '日分'
      : '2026年11月27日以降の保存済み記録はまだありません。');
  } catch (error) {
    setStatus(error.message + (days.size ? ' 読み込み済みの記録を表示しています。' : ''), true);
  } finally {
    running = false;
    if (legacyChanged) void refresh();
  }
}

function startHistoryRecovery() {
  if (location.origin !== appOrigin) {
    const link = get('production-history-link');
    link.href = appOrigin + '/management.html' + (analysisMode ? '?view=analysis' : '');
    get('production-history').hidden = false;
    const notice = get('history-note');
    notice.textContent = 'このURLでは、公開アプリとは別の端末内記録を表示しています。';
    notice.hidden = false;
    return;
  }
  const notice = get('history-note');
  const retry = get('history-retry');
  const url = new URL('/creator/abc-local-history.html', workerOrigin);
  url.searchParams.set('since', firstDate);

  let timer;
  function startRecovery() {
    lookingForLegacy = true;
    notice.textContent = 'この端末の以前の保存領域を確認しています…';
    notice.hidden = false;
    retry.hidden = true;
    timer = setTimeout(finishRecovery, 8_000);
  }
  function finishRecovery() {
    if (!lookingForLegacy) return;
    lookingForLegacy = false;
    clearTimeout(timer);
    recoveryFrame?.remove();
    recoveryFrame = undefined;
    recoveryPopup = undefined;
    notice.textContent = legacyDays.size
      ? 'この端末の以前の保存領域からも記録を読み込みました。'
      : 'この画面で読み込める旧記録は見つかりませんでした。';
    retry.hidden = Boolean(legacyDays.size);
    void refresh();
  }
  window.addEventListener('message', event => {
    if (!lookingForLegacy || event.origin !== workerOrigin ||
      (event.source !== recoveryFrame?.contentWindow && event.source !== recoveryPopup) ||
      event.data?.type !== 'ABC_LOCAL_HISTORY_V1') return;
    if (event.data.ready && event.source === recoveryPopup) {
      recoveryPopup.postMessage({ type: 'ABC_LOCAL_HISTORY_V1', action: 'read' }, workerOrigin);
      return;
    }
    if (event.data.done) { finishRecovery(); return; }
    const { date, day } = event.data;
    if (typeof date !== 'string' || !/^20\d\d-\d\d-\d\d$/.test(date) ||
      date < firstDate || !day?.entries || !day?.results) return;
    legacyDays.set(date, day);
    legacyChanged = true;
  });
  retry.addEventListener('click', () => {
    recoveryPopup = window.open(url.href, 'abc-local-history');
    if (!recoveryPopup) {
      notice.textContent = '別画面を開けませんでした。ポップアップを許可して、もう一度お試しください。';
      return;
    }
    startRecovery();
  });

  const frame = document.createElement('iframe');
  frame.title = '端末内の旧記録を確認';
  frame.hidden = true;
  frame.referrerPolicy = 'origin';
  frame.setAttribute('sandbox', 'allow-scripts allow-same-origin');
  recoveryFrame = frame;
  frame.src = url;
  startRecovery();
  document.body.append(frame);
}

function setView(additional) {
  showAdditional = additional;
  get('daily').hidden = additional;
  get('additional').hidden = !additional;
  get('daily-button').setAttribute('aria-pressed', String(!additional));
  get('additional-button').setAttribute('aria-pressed', String(additional));
  render();
}

if (analysisMode) {
  const finish = report === 'finish';
  const recommended = report === 'recommendations';
  const title = finish ? '着順の累計' : recommended ? 'おすすめの累計' : 'ABC分析';
  document.title = title + '｜ボート研究';
  get('page-title').textContent = title;
  get('daily').hidden = finish || recommended;
  get('analysis-finish').hidden = !finish;
  get('analysis-recommendations').hidden = !recommended;
  window.addEventListener('storage', event => {
    if (event.key?.startsWith(recommendationPrefix)) void refresh();
  });
  const backLink = get('back-link');
  backLink.href = './#item-4';
  backLink.textContent = '〈 分析に戻る';
  get('management-tabs').hidden = true;
  get('date-filter').hidden = true;
  get('daily-report').hidden = true;
} else {
  get('daily-button').addEventListener('click', () => setView(false));
  get('additional-button').addEventListener('click', () => setView(true));
  dayPicker.addEventListener('change', () => { selectedDate = dayPicker.value; render(); });
}
window.addEventListener('online', () => void refresh());
window.addEventListener('pageshow', () => void refresh());
document.addEventListener('visibilitychange', () => void refresh());
window.setInterval(() => void refresh(), 10_000);
startHistoryRecovery();
void refresh();
