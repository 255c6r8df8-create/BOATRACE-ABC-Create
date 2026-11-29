import { additionalColumns, additionalRows, cumulativeColumns, cumulativeRows, dailyColumns, dailyRows, firstDate, recordsForDay } from './abc-management.mjs?v=20261129-hit-return';
import { mergeDailyRecords, syncEndpoint, syncKeyName } from './abc-sync-data.mjs?v=20261129-management';

const get = id => document.getElementById(id);
const analysisMode = new URL(window.location.href).searchParams.get('view') === 'analysis';
const dayPicker = get('day');
const status = get('status');
const storage = window.abcDailySyncStorage;
const { calculate } = globalThis.ABCDaily;
const days = new Map();
const remoteVersions = new Map();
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

function renderCumulative() {
  const records = [...days.values()].flatMap(day => day.records);
  renderTable('cumulative-table', cumulativeColumns, cumulativeRows(records, calculate));
}

function render() {
  if (analysisMode) {
    renderCumulative();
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
  const merged = remoteDay ? mergeDailyRecords(day, remoteDay) : day;
  const previous = days.get(date);
  if (!remoteDay && (day?.savedAt ?? null) === (previous?.localVersion ?? null)) return false;
  const records = recordsForDay(date, merged);
  if (records.length) days.set(date, { localVersion: day?.savedAt ?? null, records });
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
  try {
    const keys = (await storage.dates()).filter(date => date >= firstDate);
    const updated = await Promise.all(keys.map(date => loadLocal(date)));
    const activeTable = analysisMode ? 'cumulative-table' : showAdditional ? 'additional-table' : 'daily-table';
    if (updated.some(Boolean) || !get(activeTable).hasChildNodes()) render();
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
  }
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
  document.title = 'ABC分析｜ボート研究';
  get('page-title').textContent = 'ABC分析';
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
void refresh();
