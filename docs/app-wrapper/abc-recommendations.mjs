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

function raceCard(date, key, entry) {
  const [venue, race] = key.split(':');
  const card = document.createElement('a');
  card.className = 'management-link';
  card.href = 'https://www.boatrace.jp/owpc/pc/race/racelist?' +
    new URLSearchParams({ rno: race, jcd: venue, hd: date.replaceAll('-', '') });
  card.target = '_blank';
  card.rel = 'noopener noreferrer';
  const title = document.createElement('strong');
  title.textContent = venueName(venue) + race + 'R';
  const schedule = document.createElement('span');
  schedule.textContent = date.replaceAll('-', '/') + (entry?.deadline ? '　締切 ' + entry.deadline : '');
  card.append(title, schedule);
  if (entry?.selection) {
    const bets = document.createElement('span');
    bets.textContent = entry.selection.group + entry.selection.pattern + '　買い目 ' + entry.selection.forms.join(' ／ ');
    card.append(bets);
  }
  return card;
}

async function render() {
  const current = ++revision;
  if (panel.hidden) return;
  try {
    const marks = selectedRaces();
    const dates = [...new Set(marks.map(mark => mark.date))];
    const days = new Map(await Promise.all(dates.map(async date => [date, await window.abcDailySyncStorage.read(date)])));
    if (current !== revision) return;
    const entries = marks.map(({ date, key }) => ({ date, key, entry: days.get(date)?.entries[key] }));
    entries.sort((a, b) => b.date.localeCompare(a.date) ||
      (a.entry?.deadline || '99:99').localeCompare(b.entry?.deadline || '99:99') ||
      a.key.localeCompare(b.key, 'ja', { numeric: true }));
    list.replaceChildren(...entries.map(({ date, key, entry }) => raceCard(date, key, entry)));
    status.textContent = entries.length ? '' : 'チェックしたレースはありません。';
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
    const name = prefix + date + '|' + key;
    if (checked) localStorage.setItem(name, '1');
    else localStorage.removeItem(name);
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
