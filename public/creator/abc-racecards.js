const raceNumbers = Array.from({ length: 12 }, (_, index) => index + 1);
const officialOrigin = 'https://www.boatrace.jp';
const venueCodes = Array.from({ length: 24 }, (_, index) => String(index + 1).padStart(2, '0'));
const cachePrefix = 'BOATRACE_RACECARDS_V1|';
const cacheLifetime = 3 * 86_400_000;
const gradeBadges = new Set(['SG', 'PG1', 'G1', 'G2', 'G3', '一般']);
const sessionMarks = new Map([
  ['morning', ['🌅', 'モーニング']],
  ['summer', ['☀️', 'サマータイム']],
  ['nighter', ['🌙', 'ナイター']],
  ['midnight', ['🌟', 'ミッドナイト']],
]);
const seriesMarks = new Map([
  ['rookie', ['☘️', 'ルーキーシリーズ']],
  ['allLadies', ['❤️', 'オールレディース']],
  ['venus', ['❤️', 'ヴィーナスシリーズ']],
  ['women', ['❤️', '女子レース']],
  ['masters', ['🏅', 'マスターズリーグ']],
]);
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const todayJapan = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const validEntry = (entry, date, venue, race) =>
  entry?.date === date && entry.venue === venue && entry.race === race &&
  entry.source === officialEntry(date, venue, race) && Array.isArray(entry.boats) && entry.boats.length === 6;

function readCache(date, venue) {
  const key = cachePrefix + date + '|' + venue;
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    if (saved && Date.now() - saved.savedAt < cacheLifetime) return saved;
    localStorage.removeItem(key);
  } catch {}
  return {};
}

function writeCache(view) {
  try {
    localStorage.setItem(cachePrefix + view.date + '|' + view.venue, JSON.stringify({
      entries: [...view.entries.values()], deadlines: view.deadlines, timesAt: view.timesAt, savedAt: Date.now(),
    }));
  } catch {}
}

function pruneCache() {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (!key?.startsWith(cachePrefix)) continue;
      const parts = key.slice(cachePrefix.length).split('|');
      readCache(parts[0], parts[1]);
    }
  } catch {}
}

function officialEntry(date, venue, race) {
  const query = new URLSearchParams({ rno: race, jcd: venue, hd: date.replaceAll('-', '') });
  return officialOrigin + '/owpc/pc/race/racelist?' + query;
}

function element(tag, className, text) {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

export function mountRaceCards({ venueButton, venuePanel, venueGrid, raceContent, status, retry, list, nextRace, api, venueName, table }) {
  let date = '';
  let schedule;
  let selectedVenue;
  let snapshot = { entries: {}, results: {} };
  let snapshotDate = '';
  let activeView;
  let request = 0;
  let retryAction;
  const cache = new Map();
  const cards = new Map();
  pruneCache();

  function deadlineFor(view, race) {
    const entry = view?.entries.get(race);
    const verifiedTime = view?.deadlines[race];
    if (timePattern.test(entry?.deadline) && Date.parse(entry.retrievedAt) >= view.timesAt) return entry.deadline;
    if (timePattern.test(verifiedTime)) return verifiedTime;
    if (timePattern.test(entry?.deadline)) return entry.deadline;
    const stored = view?.date === snapshotDate ? snapshot.entries[view.venue + ':' + race]?.deadline : null;
    return timePattern.test(stored) ? stored : '';
  }

  function upcoming(view) {
    const now = Date.now();
    return view.wanted.map(race => {
      const time = deadlineFor(view, race);
      return { race, time, deadline: Date.parse(view.date + 'T' + time + ':00+09:00') };
    }).filter(item => item.deadline > now &&
      (view.date !== snapshotDate || snapshot.results[view.venue + ':' + item.race]?.status !== 'cancelled'))
      .sort((a, b) => a.deadline - b.deadline);
  }

  function updateNextRace() {
    const next = activeView && upcoming(activeView)[0];
    nextRace.hidden = !next;
    if (!next) return;
    nextRace.textContent = '次の締切 ' + next.race + 'R ' + next.time;
    nextRace.dataset.race = next.race;
  }

  nextRace.addEventListener('click', () => {
    const card = cards.get(selectedVenue + ':' + nextRace.dataset.race)?.node;
    card?.scrollIntoView({ block: 'start' });
  });
  window.setInterval(updateNextRace, 15_000);

  function updateSelections(day, saved) {
    snapshot = saved;
    snapshotDate = day;
    for (const [key, card] of cards) {
      const selection = day === date ? snapshot.entries[key]?.selection : null;
      const result = day === date ? snapshot.results[key] : null;
      const label = selection ? selection.group + selection.pattern : '';
      card.badge.textContent = label;
      card.badge.hidden = !selection;
      card.selection.hidden = !selection;
      const cancelled = card.cancelled || result?.status === 'cancelled';
      const time = deadlineFor(activeView, card.race);
      card.deadline.textContent = cancelled ? '中止' : '締切 ' + (time || '―');
      if (!selection) continue;
      card.title.textContent = label + ' 買い目（' + selection.tickets.length + '点）';
      card.forms.textContent = selection.forms.join(' ／ ');
      card.result.textContent = cancelled ? '中止' : result?.status === 'confirmed'
        ? '結果 ' + result.order.join('-') + ' ／ 払戻 ' + result.payout.toLocaleString('ja-JP') + '円'
        : '結果未取得';
    }
    updateNextRace();
  }

  function setMessage(message, action) {
    status.textContent = message;
    retry.hidden = !action;
    retryAction = action;
  }

  function displayRoster(view, race, info) {
    if (!view.wanted.includes(race)) return;
    const entry = view.entries.get(race);
    const boats = entry?.boats;
    if (Array.isArray(boats) && boats.length === 6) {
      const rows = [...boats].sort((a, b) => a.lane - b.lane).map(boat => [
        { className: 'abc-lane abc-lane-' + boat.lane, content: [boat.lane] },
        { className: 'abc-racer', content: [document.createTextNode(boat.name), element('span', 'abc-racer-grade', boat.grade)] },
        boat.nationalTwo == null ? '―' : Number(boat.nationalTwo).toFixed(2) + '%',
        boat.averageST == null ? '―' : Number(boat.averageST).toFixed(2),
      ]);
      const roster = table(['枠', '選手名・級別', '全国2連対率', '平均ST'], rows);
      roster.className = 'abc-entry-roster';
      roster.setAttribute('aria-label', race + 'Rの選手情報');
      info.replaceChildren(roster);
    } else {
      info.replaceChildren(element('p', 'abc-entry-unavailable',
        view.loading && !view.failed.has(race) ? '選手情報を取得中…' : '選手情報を表示できません。'));
    }

  }

  function raceCard(view, race) {
    const { venue } = view;
    const card = element('article', 'abc-entry-card');
    const cancelled = !view.wanted.includes(race);
    const heading = element('div', 'abc-entry-heading');
    const badge = element('span', 'abc-entry-badge');
    badge.hidden = true;
    const deadline = element('span', 'abc-entry-deadline');
    heading.append(element('h2', 'abc-entry-number', race + 'R'), deadline, badge);
    card.append(heading);

    const info = element('div', 'abc-entry-info');
    displayRoster(view, race, info);
    card.append(info);
    const link = element('a', 'abc-official-entry', '公式出走表を開く');
    link.href = officialEntry(date, venue, race);
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const selection = element('div', 'abc-entry-selection');
    selection.hidden = true;
    const title = element('strong', 'abc-entry-selection-title');
    const forms = element('div', 'abc-entry-forms');
    const result = element('div', 'abc-entry-result');
    selection.append(title, forms, result);
    card.append(link, selection);
    cards.set(venue + ':' + race, { node: card, info, race, badge, selection, title, forms, result, deadline, cancelled });
    return card;
  }

  function updateCards(view, races) {
    if (view !== activeView) return;
    for (const race of races) {
      const card = cards.get(view.venue + ':' + race);
      if (card) displayRoster(view, race, card.info);
    }
    updateSelections(snapshotDate, snapshot);
  }

  async function refreshTimes(view) {
    const today = todayJapan();
    if (!view.wanted.length || (Object.keys(view.deadlines).length &&
        (view.date < today || Date.now() - view.timesAt < 60_000))) return;
    try {
      const data = await api('schedule', { date: view.date, venue: view.venue });
      if (data.date !== view.date || data.venue !== view.venue) return;
      view.deadlines = { ...view.deadlines, ...data.deadlines };
      view.timesAt = Date.now();
      writeCache(view);
      if (activeView === view) updateSelections(snapshotDate, snapshot);
    } catch {}
  }

  async function refreshEntries(view, times) {
    const unsettled = view.wanted.filter(race => {
      const entry = view.entries.get(race);
      return !entry || (view.date >= todayJapan() &&
        Date.now() - (Date.parse(entry.retrievedAt) || 0) > 5 * 60_000);
    });
    if (!unsettled.length) return;
    if (!Object.keys(view.deadlines).length) {
      await Promise.race([times, new Promise(resolve => window.setTimeout(resolve, 900))]);
    }
    const remaining = new Set(unsettled);
    while (activeView === view && remaining.size) {
      const priorities = [...upcoming(view).map(item => item.race), ...view.wanted];
      const batch = [...new Set(priorities)].filter(race => remaining.has(race)).slice(0, 4);
      for (const race of batch) remaining.delete(race);
      try {
        const data = await api('sns-entry', { date: view.date, venue: view.venue, races: batch.join(',') });
        if (data.date !== view.date || data.venue !== view.venue || !Array.isArray(data.entries)) {
          throw Error('出走表の日付・場が一致しません。');
        }
        for (const entry of data.entries) {
          if (batch.includes(entry?.race) && validEntry(entry, view.date, view.venue, entry.race)) {
            view.entries.set(entry.race, entry);
          }
        }
        writeCache(view);
      } catch {}
      for (const race of batch) if (!view.entries.has(race)) view.failed.add(race);
      updateCards(view, batch);
    }
  }

  function loadVenue() {
    const venue = selectedVenue;
    const raceStatus = schedule.statuses.find(row => row.venue === venue);
    let view = cache.get(venue);
    if (!view) {
      const saved = readCache(date, venue);
      view = {
        date, venue,
        wanted: raceNumbers.filter(race => !raceStatus?.cancelledFrom || race < raceStatus.cancelledFrom),
        entries: new Map((Array.isArray(saved.entries) ? saved.entries : [])
          .filter(entry => validEntry(entry, date, venue, entry?.race)).map(entry => [entry.race, entry])),
        deadlines: saved.deadlines || {},
        timesAt: saved.timesAt || 0,
        failed: new Set(),
        loading: false,
      };
      cache.set(venue, view);
    }
    activeView = view;
    if (!view.loading) {
      view.loading = true;
      view.failed.clear();
      view.timesRequest ??= refreshTimes(view).finally(() => { view.timesRequest = undefined; });
      const times = view.timesRequest;
      void refreshEntries(view, times).finally(() => {
        view.loading = false;
        if (activeView !== view) return;
        const missing = view.wanted.filter(race => !view.entries.has(race));
        updateCards(view, missing);
        setMessage(missing.length ? missing.length + 'Rの出走表を取得できませんでした。' : '',
          missing.length ? loadVenue : undefined);
      });
    }
    cards.clear();
    list.replaceChildren(...raceNumbers.map(race => raceCard(view, race)));
    setMessage(view.wanted.some(race => !view.entries.has(race)) ? '出走表を取得中…' : '');
    updateSelections(snapshotDate, snapshot);
  }

  async function loadSchedule() {
    const day = date;
    const current = ++request;
    setMessage('開催場を取得中…');
    try {
      const response = await api('schedule', { date: day });
      if (current !== request) return;
      if (response.date !== day || !Array.isArray(response.venues) || !Array.isArray(response.statuses) ||
          response.venues.some(venue => !venueName(venue))) throw Error('開催情報が不正です。');
      schedule = response;
      selectedVenue = schedule.venues[0];
      venueButton.disabled = !selectedVenue;
      updateVenueButton();
      venueGrid.replaceChildren(...venueCodes.map(venueTile));
      if (!selectedVenue) setMessage('この日の開催場はありません。');
      else void loadVenue();
    } catch {
      if (current === request) setMessage('開催場を取得できませんでした。', loadSchedule);
    }
  }

  function updateDate(nextDate) {
    if (nextDate === date) return;
    date = nextDate;
    request++;
    cache.clear();
    cards.clear();
    schedule = undefined;
    activeView = undefined;
    updateNextRace();
    selectedVenue = undefined;
    venueGrid.replaceChildren();
    updateVenueButton();
    venueButton.disabled = true;
    toggleVenueList(false);
    list.replaceChildren();
    if (/^20\d\d-\d\d-\d\d$/.test(date)) void loadSchedule();
    else setMessage('開催日を選んでください。');
  }

  function updateVenueButton() {
    const name = selectedVenue ? venueName(selectedVenue) : '';
    venueButton.textContent = name || '―';
    venueButton.setAttribute('aria-label', name ? '開催場 ' + name + '。開催一覧' : '開催一覧');
  }

  function toggleVenueList(open) {
    venuePanel.hidden = !open;
    raceContent.hidden = open;
    venueButton.setAttribute('aria-expanded', String(open));
  }

  function venueTile(venue) {
    const tile = element('button', 'abc-venue-tile', venueName(venue));
    tile.type = 'button';
    tile.dataset.venue = venue;
    tile.setAttribute('aria-pressed', String(venue === selectedVenue));
    const meeting = schedule.statuses.find(row => row.venue === venue);
    const cancellation = meeting?.cancelledFrom;
    tile.disabled = !schedule.venues.includes(venue);
    if (tile.disabled) tile.append(element('span', 'abc-venue-note', '開催なし'));
    else {
      const badges = element('span', 'abc-venue-badges');
      if (gradeBadges.has(meeting?.grade)) {
        const grade = element('span', 'abc-venue-grade', meeting.grade);
        grade.dataset.grade = meeting.grade;
        badges.append(grade);
      }
      for (const mark of [seriesMarks.get(meeting?.series), sessionMarks.get(meeting?.session)]) {
        if (!mark) continue;
        const [symbol, label] = mark;
        const icon = element('span', 'abc-venue-mark', symbol);
        icon.setAttribute('role', 'img');
        icon.setAttribute('aria-label', label);
        icon.title = label;
        badges.append(icon);
      }
      if (badges.childElementCount) tile.append(badges);
      if (cancellation) {
        tile.append(element('span', 'abc-venue-note', cancellation === 1 ? '開催中止' : cancellation + 'R以降中止'));
      }
    }
    tile.addEventListener('click', () => {
      const changed = venue !== selectedVenue;
      selectedVenue = venue;
      updateVenueButton();
      for (const option of venueGrid.children) {
        option.setAttribute('aria-pressed', String(option.dataset.venue === venue));
      }
      toggleVenueList(false);
      venueButton.focus();
      if (changed) void loadVenue();
    });
    return tile;
  }

  venueButton.addEventListener('click', () => {
    const open = venuePanel.hidden;
    toggleVenueList(open);
    if (open) venueGrid.querySelector('[aria-pressed="true"]')?.focus();
  });
  venuePanel.addEventListener('keydown', event => {
    if (event.key !== 'Escape') return;
    toggleVenueList(false);
    venueButton.focus();
  });
  retry.addEventListener('click', () => void retryAction?.());
  return { updateDate, updateSelections };
}
