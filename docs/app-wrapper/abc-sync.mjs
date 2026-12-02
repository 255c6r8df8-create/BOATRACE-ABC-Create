import { mergeDailyRecords, syncEndpoint, syncKeyName } from './abc-sync-data.mjs?v=20261129-management';

const child = new URL(syncEndpoint).origin;
const queueName = 'BOAT_LAB_SYNC_QUEUE_V1';
const tokenPattern = /^[0-9a-f]{64}$/;
const datePattern = /^20\d{2}-\d{2}-\d{2}$/;
const $ = id => document.getElementById(id);
const queue = new Set();
const adapter = window.abcDailySyncStorage;
const watched = adapter.watched;
let token = '';
const checked = new Map();
const inFlight = new Map();
const reconciled = new Set();
let previousFailure = false;
let running = false;
let offerUntil = 0;
try {
  const saved = localStorage.getItem(syncKeyName);
  if (tokenPattern.test(saved ?? '')) token = saved;
  for (const date of JSON.parse(localStorage.getItem(queueName) || '[]')) {
    if (datePattern.test(date)) queue.add(date);
  }
} catch {}

const status = message => { $('abc-sync-status').textContent = message; };
const buttonText = () => { $('abc-sync-open').textContent = token ? '端末同期 ✓' : '端末同期'; };
const persistQueue = () => {
  try { localStorage.setItem(queueName, JSON.stringify([...queue])); } catch {}
};

async function call(action, method, params, day, useToken = token) {
  const url = new URL(action, syncEndpoint);
  url.search = new URLSearchParams(params);
  const headers = {};
  if (useToken) headers.Authorization = 'Bearer ' + useToken;
  const payload = day ? JSON.stringify(day) : undefined;
  if (payload) headers['Content-Type'] = 'application/json';
  const response = await fetch(url, {
    method, headers, body: payload,
    keepalive: Boolean(payload && new TextEncoder().encode(payload).byteLength < 60_000),
    cache: 'no-store', signal: AbortSignal.timeout(8_000),
  });
  const body = await response.json();
  if (!response.ok) throw Error(body.error || '同期を完了できませんでした。');
  return body;
}

function showStatus() {
  buttonText();
  $('abc-sync-join').hidden = Boolean(token);
  $('abc-sync-invite').textContent = token ? '新しい連動コードを出す' : '同期を始める';
  if (!token) status('最初に記録がある端末で同期を始めます。もう一方の端末に連動コードを入力してください。');
}

function watch(date, writing) {
  if (!token) return;
  if (writing) {
    queue.add(date);
    persistQueue();
  }
  if (writing || Date.now() - (checked.get(date) ?? 0) >= 10_000) void synchronize(false, writing);
}

function syncDate(date, send) {
  const pending = inFlight.get(date);
  if (pending) return pending;
  const task = transferDay(date, send).finally(() => inFlight.delete(date));
  inFlight.set(date, task);
  return task;
}

async function prepare(date) {
  if (!token || !navigator.onLine || (reconciled.has(date) && Date.now() - (checked.get(date) ?? 0) < 10_000)) return;
  let timeout;
  const restore = async () => {
    if (!reconciled.has(date) && !queue.has(date)) {
      const local = await adapter.read(date);
      if (local && (Object.keys(local.entries).length || Object.keys(local.results).length)) {
        queue.add(date);
        persistQueue();
      }
    }
    await syncDate(date, queue.has(date));
  };
  try {
    await Promise.race([
      restore(),
      new Promise(resolve => { timeout = window.setTimeout(resolve, 950); }),
    ]);
  } catch {} finally {
    window.clearTimeout(timeout);
  }
}

async function transferDay(date, send) {
  const local = send ? await adapter.read(date) : null;
  const body = send && local ?
    await call('day', 'PUT', { date }, { entries: local.entries, results: local.results }) :
    await call('day', 'GET', { date });
  checked.set(date, Date.now());
  if (send) reconciled.add(date);
  if (body.day && await adapter.apply(date, body.day, mergeDailyRecords)) {
    for (const [frame, watching] of watched) {
      if (watching === date) frame.postMessage({ type: 'ABC_DAILY_SYNC_V1', date }, child);
    }
  }
  if (send && local && (await adapter.read(date))?.savedAt !== local.savedAt) {
    // The local transaction may have merged a newer save while this request was in flight.
    return;
  }
  if (send) queue.delete(date);
}

async function synchronize(refresh = false, flush = false) {
  if (!token || !adapter || running || (!flush && document.visibilityState === 'hidden') || !navigator.onLine) return;
  running = true;
  let failed = false;
  try {
    const visibleDates = [...new Set([...watched].filter(([frame]) =>
      ['creator-frame', 'results-frame'].some(id => !$(id).hidden && $(id).contentWindow === frame))
      .map(([, date]) => date))].filter(date => refresh || Date.now() - (checked.get(date) ?? 0) >= 10_000);
    const dates = [...new Set(flush ? [...queue, ...visibleDates] : [...visibleDates, ...queue])].slice(0, 8);
    for (const date of dates) {
      try {
        await syncDate(date, queue.has(date));
      } catch (error) {
        failed = true;
        status('同期できませんでした。端末の記録は保存されています。 ' + error.message);
      }
    }
    if (!failed && (dates.length || !previousFailure)) {
      status(queue.size ? '保存済みの記録を同期中です。' : '端末は連動済みです。');
    }
    previousFailure = failed || (!dates.length && previousFailure);
  } finally {
    persistQueue();
    running = false;
  }
  if (!failed && queue.size) window.setTimeout(() => void synchronize(), 300);
}

async function connect(newToken) {
  if (!tokenPattern.test(newToken)) throw Error('端末の連動情報を確認できません。');
  const storedDates = await adapter.dates();
  for (const date of storedDates.sort().reverse()) queue.add(date);
  localStorage.setItem(queueName, JSON.stringify([...queue]));
  localStorage.setItem(syncKeyName, newToken);
  token = newToken;
  reconciled.clear();
  checked.clear();
  showStatus();
  void synchronize();
}

$('abc-sync-open').addEventListener('click', () => {
  showStatus();
  $('abc-sync-dialog').showModal();
  void synchronize();
});
$('abc-sync-invite').addEventListener('click', async event => {
  const control = event.currentTarget;
  control.disabled = true;
  try {
    const data = await call('invite', 'POST');
    if (!token) await connect(data.token);
    if (!/^\d{12}$/.test(data.code)) throw Error('連動コードを取得できません。');
    offerUntil = Date.now() + 300_000;
    $('abc-sync-code').textContent = data.code.match(/.{4}/g).join(' ');
    $('abc-sync-offer').hidden = false;
  } catch (error) {
    status(error.message);
  } finally {
    control.disabled = false;
  }
});
$('abc-sync-join').addEventListener('submit', async event => {
  event.preventDefault();
  const code = $('abc-sync-entry').value.replaceAll(/\s/g, '');
  if (!/^\d{12}$/.test(code)) {
    status('もう一方の端末に表示された12桁を入力してください。');
    return;
  }
  const button = event.currentTarget.querySelector('button');
  button.disabled = true;
  try {
    const data = await call('redeem', 'POST', undefined, { code }, '');
    await connect(data.token);
    $('abc-sync-entry').value = '';
  } catch (error) {
    status(error.message);
  } finally {
    button.disabled = false;
  }
});
window.addEventListener('online', () => void synchronize(true));
window.addEventListener('pagehide', () => { if (queue.size) void synchronize(false, true); });
document.addEventListener('visibilitychange', () => void synchronize(true));
window.setInterval(() => {
  if (offerUntil && Date.now() > offerUntil) $('abc-sync-offer').hidden = true;
  void synchronize(true);
}, 10_000);
showStatus();

window.abcDailySync = { watch, prepare };
void synchronize();
