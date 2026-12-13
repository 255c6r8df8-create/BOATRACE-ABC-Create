import { venueName } from './abc-management.mjs?v=abc-recommendations';

const worker = 'https://boatrace-abc-create.255c6r8df8.workers.dev';
const type = 'ABC_RECOMMENDATIONS_V1';
const prefix = 'BOAT_LAB_RECOMMENDATION_V1|';
const datePattern = /^20\d\d-\d\d-\d\d$/;
const racePattern = /^(0[1-9]|1\d|2[0-4]):([1-9]|1[0-2])$/;
const panel = document.getElementById('recommendations-panel');
const list = document.getElementById('recommendations-list');
const status = document.getElementById('recommendations-status');
let revision = 0;

function selectedRaces() {
  const races = [];
  for (let i = 0; i < localStorage.length; i++) {
    const name = localStorage.key(i);
    if (!name?.startsWith(prefix) || localStorage.getItem(name) !== '1') continue;
    const [date, key] = name.slice(prefix.length).split('|');
    if (datePattern.test(date) && racePattern.test(key)) races.push({ date, key });
  }
  return races;
}

function setChecked(date, key, checked) {
  const name = prefix + date + '|' + key;
  if (checked) localStorage.setItem(name, '1');
  else localStorage.removeItem(name);
}

const columns = ['おすすめ', '締切', '場・R', 'パターン', '照合', '結果', '配当', '買い目（艇番）'];

function raceRow(table, { date, key, entry, result }) {
  const [venue, race] = key.split(':');
  const name = venueName(venue) + race + 'R';
  const row = table.insertRow();
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.checked = true;
  input.setAttribute('aria-label', name + 'をおすすめに表示');
  input.addEventListener('change', () => {
    try {
      setChecked(date, key, input.checked);
      void render();
    } catch {
      input.checked = true;
      status.textContent = 'おすすめを更新できませんでした。';
    }
  });
  row.insertCell().append(input);
  row.insertCell().textContent = entry?.deadline || '―';
  const link = document.createElement('a');
  link.href = 'https://www.boatrace.jp/owpc/pc/race/racelist?' +
    new URLSearchParams({ rno: race, jcd: venue, hd: date.replaceAll('-', '') });
  link.target = '_blank';
  link.rel = 'noopener noreferrer';
  link.textContent = name;
  row.insertCell().append(link);
  const selection = entry?.selection;
  const confirmed = result?.status === 'confirmed';
  const decision = result?.status === 'cancelled' ? '中止' : selection ?
    globalThis.ABCDaily.calculate(
      { [key]: selection.tickets.map(bet => ({ bet, amount: 100 })) },
      result ? { [key]: result } : {}
    ).rows[0]?.status ?? '―' : '―';
  row.insertCell().textContent = selection?.pattern ?? '―';
  const outcome = row.insertCell();
  outcome.textContent = decision;
  if (decision === '的中') outcome.className = 'abc-hit';
  row.insertCell().textContent = confirmed ? result.order.join('-') : '―';
  row.insertCell().textContent = confirmed ? result.payout.toLocaleString('ja-JP') + '円' : '―';
  const bets = row.insertCell();
  bets.className = 'abc-forms';
  bets.textContent = selection ? selection.forms.join(' ／ ') + '（' + selection.tickets.length + '点）' : '―';
}

function raceTable(date, entries) {
  const section = document.createElement('section');
  section.className = 'recommendation-day';
  const heading = document.createElement('h3');
  heading.textContent = date.replaceAll('-', '/');
  const table = document.createElement('table');
  table.className = 'abc-race-table';
  const header = table.createTHead().insertRow();
  for (const title of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = title;
    header.append(cell);
  }
  const body = table.createTBody();
  for (const entry of entries) raceRow(body, entry);
  const scroll = document.createElement('div');
  scroll.className = 'abc-table-wrap';
  scroll.append(table);
  section.append(heading, scroll);
  return section;
}

async function render() {
  const current = ++revision;
  if (panel.hidden) return;
  try {
    const marks = selectedRaces();
    const dates = [...new Set(marks.map(mark => mark.date))];
    const days = new Map(await Promise.all(dates.map(async date => [date, await window.abcDailySyncStorage.read(date)])));
    if (current !== revision) return;
    const byDate = new Map(dates.sort().map(date => [date, []]));
    for (const { date, key } of marks) {
      const saved = days.get(date);
      byDate.get(date).push({ date, key, entry: saved?.entries[key], result: saved?.results[key] });
    }
    const tables = [];
    for (const [date, entries] of byDate) {
      entries.sort((a, b) => (a.entry?.deadline || '99:99').localeCompare(b.entry?.deadline || '99:99') ||
        a.key.localeCompare(b.key, 'ja', { numeric: true }));
      tables.push(raceTable(date, entries));
    }
    list.replaceChildren(...tables);
    status.textContent = marks.length ? '' : 'チェックしたレースはありません。';
  } catch {
    if (current === revision) status.textContent = 'おすすめを読み込めませんでした。';
  }
}

window.addEventListener('message', event => {
  if (event.origin !== worker || event.source !== document.getElementById('results-frame').contentWindow) return;
  const message = event.data;
  if (message?.type !== type || typeof message.id !== 'string' ||
      !datePattern.test(message.date) || !['read', 'set'].includes(message.action)) return;
  const { id, action, date, key, checked } = message;
  const reply = data => event.source.postMessage({ type, id, ...data }, worker);
  try {
    if (action === 'read') {
      reply({ ok: true, keys: selectedRaces().filter(race => race.date === date).map(race => race.key) });
      return;
    }
    if (!racePattern.test(key) || typeof checked !== 'boolean') {
      reply({ ok: false });
      return;
    }
    setChecked(date, key, checked);
    reply({ ok: true });
    void render();
  } catch {
    reply({ ok: false });
  }
});
window.addEventListener('hashchange', render);
window.addEventListener('storage', event => {
  if (event.key?.startsWith(prefix)) void render();
});
void render();
