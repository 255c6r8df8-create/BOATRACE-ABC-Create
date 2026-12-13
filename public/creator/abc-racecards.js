import { readHostRaceCache, writeHostRaceCache } from './abc-race-cache.mjs?v=resume-race-view';

const raceNumbers = Array.from({ length: 12 }, (_, index) => index + 1);
const officialOrigin = 'https://www.boatrace.jp';
const venueCodes = Array.from({ length: 24 }, (_, index) => String(index + 1).padStart(2, '0'));
const cachePrefix = 'BOATRACE_RACECARDS_V1|';
const scheduleCachePrefix = 'BOATRACE_VENUE_SCHEDULE_V1|';
const scheduleRefreshAfter = 45_000;
const recentSchedules = new Map();
const pendingSchedules = new Map();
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
const decisionStyles = new Map([['的中', 'hit'], ['不的中', 'miss'], ['全額返還', 'refund']]);
const timePattern = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const todayJapan = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const matchesRace = (entry, date, venue, race) =>
  entry?.date === date && entry.venue === venue && entry.race === race &&
  entry.source === officialEntry(date, venue, race);
const validEntry = (entry, date, venue, race) =>
  matchesRace(entry, date, venue, race) && Array.isArray(entry.boats) && entry.boats.length === 6;

function validSchedule(schedule, date) {
  return schedule?.date === date && Array.isArray(schedule.venues) &&
    schedule.venues.every(venue => venueCodes.includes(venue)) && Array.isArray(schedule.statuses);
}

function readSchedule(date) {
  const recent = recentSchedules.get(date);
  if (recent && Date.now() - recent.savedAt < cacheLifetime) return recent;
  try {
    const key = scheduleCachePrefix + date;
    const stored = JSON.parse(localStorage.getItem(key));
    if (validSchedule(stored?.schedule, date) && Date.now() - stored.savedAt < cacheLifetime) return stored;
    localStorage.removeItem(key);
  } catch {}
}

function storeSchedule(schedule) {
  const savedAt = Date.now();
  const retrievedAt = Date.parse(schedule.retrievedAt);
  const stored = { schedule, savedAt: Number.isFinite(retrievedAt) ? Math.min(savedAt, retrievedAt) : savedAt };
  rememberSchedule(stored);
  writeHostRaceCache('schedule', schedule.date, undefined, stored);
  try {
    localStorage.setItem(scheduleCachePrefix + schedule.date, JSON.stringify(stored));
  } catch {}
  return stored;
}

function rememberSchedule(stored) {
  const { schedule } = stored;
  recentSchedules.delete(schedule.date);
  recentSchedules.set(schedule.date, stored);
  if (recentSchedules.size > 6) recentSchedules.delete(recentSchedules.keys().next().value);
}

export function getVenueSchedule(api, date) {
  const stored = readSchedule(date);
  if (stored && Date.now() - stored.savedAt < scheduleRefreshAfter) return Promise.resolve(stored);
  let pending = pendingSchedules.get(date);
  if (!pending) {
    pending = api('schedule', { date }).then(schedule => {
      if (!validSchedule(schedule, date)) throw Error('開催情報が不正です。');
      return storeSchedule(schedule);
    }).finally(() => pendingSchedules.delete(date));
    pendingSchedules.set(date, pending);
  }
  return pending;
}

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
  const stored = { entries: [...view.entries.values()], deadlines: view.deadlines, timesAt: view.timesAt, savedAt: Date.now() };
  writeHostRaceCache('roster', view.date, view.venue, stored);
  try {
    localStorage.setItem(cachePrefix + view.date + '|' + view.venue, JSON.stringify(stored));
  } catch {}
}

function pruneCache() {
  try {
    for (let index = localStorage.length - 1; index >= 0; index--) {
      const key = localStorage.key(index);
      if (key?.startsWith(scheduleCachePrefix)) {
        readSchedule(key.slice(scheduleCachePrefix.length));
        continue;
      }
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

export function mountRaceCards({ venueButton, venuePanel, venueGrid, venueStatus, venueRetry, raceContent, status, retry, list, nextRace, yodLayout, api, venueName, table }) {
  let date = '';
  let schedule;
  let selectedVenue;
  let snapshot = { entries: {}, results: {} };
  let snapshotDate = '';
  let snapshotOutcomes = new Map();
  let activeView;
  let scheduleRequest;
  let scheduleCheckedAt = 0;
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

  function updateSelections(day, saved, outcomes = snapshotOutcomes) {
    snapshot = saved;
    snapshotOutcomes = outcomes;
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
      const stage = activeView?.stages.get(card.race) ?? activeView?.entries.get(card.race)?.stage;
      card.stage.hidden = stage !== '準優勝戦' && stage !== '優勝戦';
      card.stage.textContent = card.stage.hidden ? '' : stage;
      const decision = selection && !cancelled && result?.status === 'confirmed' ? outcomes.get(key)?.status : '';
      const style = decisionStyles.get(decision);
      card.decision.hidden = !style;
      card.decision.dataset.decision = style || '';
      card.decision.textContent = style ? decision : '';
      if (card.officialResult) {
        const body = element('div', 'yod-official-outcome');
        if (result?.status === 'confirmed' && !cancelled) {
          const order = element('div', 'yod-order');
          order.setAttribute('aria-label', '着順 ' + result.order.join('、'));
          result.order.forEach((lane, index) => {
            const place = element('div', 'yod-place');
            place.append(element('span', 'yod-place-label', index + 1 + '着'),
              element('strong', 'abc-lane abc-lane-' + lane, lane));
            order.append(place);
          });
          const payout = element('div', 'yod-payout');
          payout.append(element('span', '', '3連単配当'),
            element('strong', '', result.payout.toLocaleString('ja-JP') + '円'));
          body.append(order, payout);
        } else {
          body.append(element('p', 'abc-entry-unavailable', cancelled ? '中止' : '結果未取得'));
        }
        card.officialResult.replaceChildren(element('h3', '', '公式結果'), body);
      }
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
    const decision = element('span', 'abc-entry-decision');
    decision.hidden = true;
    const deadline = element('span', 'abc-entry-deadline');
    const stage = element('strong', '');
    stage.hidden = true;
    heading.append(element('h2', 'abc-entry-number', race + 'R'), deadline, stage, badge, decision);
    card.append(heading);
    const officialResult = yodLayout ? element('section', 'yod-official-result') : null;
    if (officialResult) card.append(officialResult, element('h3', 'yod-roster-title', '出走表'));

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
    selection.append(title, forms);
    if (!officialResult) selection.append(result);
    card.append(link, selection);
    cards.set(venue + ':' + race, { node: card, info, race, badge, decision, selection, title, forms, result, deadline, stage, cancelled, officialResult });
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

  async function readSharedEntries(view) {
    const wanted = view.wanted.filter(race => !view.entries.has(race));
    if (!wanted.length) return;
    try {
      const data = await api('sns-entry', { date: view.date, venue: view.venue, races: wanted.join(','), view: 'cached' }, 1500);
      if (data.date !== view.date || data.venue !== view.venue || !Array.isArray(data.entries)) return;
      const updated = [];
      for (const entry of data.entries) {
        if (wanted.includes(entry?.race) && !view.entries.has(entry.race) && validEntry(entry, view.date, view.venue, entry.race)) {
          view.entries.set(entry.race, entry);
          updated.push(entry.race);
        }
      }
      if (updated.length) {
        writeCache(view);
        updateCards(view, updated);
      }
    } catch {}
  }

  async function refreshBatch(view, batch) {
    try {
      const data = await api('sns-entry', { date: view.date, venue: view.venue, races: batch.join(','), view: 'cards' });
      if (data.date !== view.date || data.venue !== view.venue || !Array.isArray(data.entries)) {
        throw Error('出走表の日付・場が一致しません。');
      }
      for (const entry of data.entries) {
        if (!batch.includes(entry?.race) || !matchesRace(entry, view.date, view.venue, entry.race)) continue;
        if (Array.isArray(entry.boats) && entry.boats.length === 6) {
          view.stages.delete(entry.race);
          view.entries.set(entry.race, entry);
        } else if (entry.stage) {
          view.stages.set(entry.race, entry.stage);
        }
      }
      writeCache(view);
    } catch {}
    for (const race of batch) if (!view.entries.has(race)) view.failed.add(race);
    updateCards(view, batch);
  }

  async function refreshEntries(view) {
    const unsettled = view.wanted.filter(race => {
      const entry = view.entries.get(race);
      const deadline = deadlineFor(view, race);
      const ended = deadline && Date.parse(view.date + 'T' + deadline + ':00+09:00') <= Date.now();
      return !entry || !Object.hasOwn(entry, 'stage') || (!ended && view.date >= todayJapan() &&
        Date.now() - (Date.parse(entry.retrievedAt) || 0) > 5 * 60_000);
    });
    if (!unsettled.length) return;
    const remaining = new Set(unsettled);
    let firstBatch = true;
    while (activeView === view && remaining.size) {
      const priorities = [...upcoming(view).map(item => item.race), ...view.wanted];
      const batch = [...new Set(priorities)].filter(race => remaining.has(race)).slice(0, 4);
      for (const race of batch) remaining.delete(race);
      if (yodLayout && firstBatch && batch.length > 1 && !view.entries.has(batch[0])) {
        await Promise.all([refreshBatch(view, batch.slice(0, 1)), refreshBatch(view, batch.slice(1))]);
      } else {
        await refreshBatch(view, batch);
      }
      firstBatch = false;
    }
  }

  async function restoreVenueCache(view) {
    if (view.wanted.every(race => view.entries.has(race))) return;
    const saved = await readHostRaceCache('roster', view.date, view.venue);
    if (!Array.isArray(saved?.entries)) return;
    const restored = [];
    for (const entry of saved.entries) {
      if (!view.wanted.includes(entry?.race) || view.entries.has(entry.race) ||
          !validEntry(entry, view.date, view.venue, entry.race)) continue;
      view.entries.set(entry.race, entry);
      restored.push(entry.race);
    }
    if (saved.timesAt > view.timesAt) {
      view.deadlines = { ...view.deadlines, ...saved.deadlines };
      view.timesAt = saved.timesAt;
    }
    if (restored.length) updateCards(view, restored);
  }

  function loadVenue() {
    const venue = selectedVenue;
    const cancelledFrom = schedule.statuses.find(row => row.venue === venue)?.cancelledFrom;
    let view = cache.get(venue);
    if (!view || view.cancelledFrom !== cancelledFrom) {
      const saved = readCache(date, venue);
      view = {
        date, venue,
        cancelledFrom,
        wanted: raceNumbers.filter(race => !cancelledFrom || race < cancelledFrom),
        entries: new Map((Array.isArray(saved.entries) ? saved.entries : [])
          .filter(entry => validEntry(entry, date, venue, entry?.race)).map(entry => [entry.race, entry])),
        stages: new Map(),
        deadlines: saved.deadlines || {},
        timesAt: saved.timesAt || 0,
        failed: new Set(),
        loading: false,
      };
      cache.set(venue, view);
      if (view.entries.size) writeHostRaceCache('roster', date, venue, saved);
    }
    activeView = view;
    if (!view.loading) view.failed.clear();
    cards.clear();
    list.replaceChildren(...raceNumbers.map(race => raceCard(view, race)));
    setMessage(view.wanted.some(race => !view.entries.has(race)) ? '出走表を取得中…' : '');
    updateSelections(snapshotDate, snapshot);
    if (view.loading) return;

    view.loading = true;
    void restoreVenueCache(view).then(async () => {
      if (activeView !== view) return;
      view.timesRequest ??= refreshTimes(view).finally(() => { view.timesRequest = undefined; });
      await readSharedEntries(view);
      if (activeView === view) return refreshEntries(view);
    }).finally(() => {
      view.loading = false;
      if (activeView !== view) return;
      const missing = view.wanted.filter(race => !view.entries.has(race));
      updateCards(view, missing);
      setMessage(missing.length ? missing.length + 'Rの出走表を取得できませんでした。' : '',
        missing.length ? loadVenue : undefined);
    });
  }

  function showSchedule(response) {
    const previous = schedule;
    schedule = response;
    const focusedVenue = venueGrid.contains(document.activeElement) ? document.activeElement.dataset.venue : null;
    const wasSelected = selectedVenue;
    if (selectedVenue && !response.venues.includes(selectedVenue)) {
      selectedVenue = undefined;
      activeView = undefined;
      updateNextRace();
      toggleVenueList(true);
    }
    venueGrid.replaceChildren(...venueCodes.map(venueTile));
    if (focusedVenue) refocusVenue(focusedVenue);
    venueButton.disabled = false;
    updateVenueButton();
    if (!venuePanel.hidden) return;
    const cancelledBefore = previous?.statuses.find(row => row.venue === wasSelected)?.cancelledFrom;
    const cancelledNow = response.statuses.find(row => row.venue === selectedVenue)?.cancelledFrom;
    if (selectedVenue && cancelledBefore !== cancelledNow) loadVenue();
  }

  function refocusVenue(venue) {
    venueGrid.querySelector('[data-venue="' + venue + '"]:not(:disabled)')?.focus({ preventScroll: true });
  }

  async function loadSchedule() {
    if (scheduleRequest || !/^20\d\d-\d\d-\d\d$/.test(date)) return;
    const day = date;
    const request = Symbol();
    scheduleRequest = request;
    if (!schedule) venueStatus.textContent = '開催情報を確認中…';
    venueRetry.hidden = true;
    try {
      if (!schedule) {
        const saved = await readHostRaceCache('schedule', day);
        if (scheduleRequest !== request) return;
        if (saved && validSchedule(saved.schedule, day)) {
          rememberSchedule(saved);
          scheduleCheckedAt = saved.savedAt;
          showSchedule(saved.schedule);
          venueStatus.textContent = saved.schedule.venues.length ? '' : 'この日の開催場はありません。';
        }
      }
      const { schedule: response, savedAt } = await getVenueSchedule(api, day);
      if (scheduleRequest !== request) return;
      scheduleCheckedAt = savedAt;
      showSchedule(response);
      venueStatus.textContent = response.venues.length ? '' : 'この日の開催場はありません。';
      if (day === todayJapan() && response.venues.length) {
        const nextDay = new Date(Date.parse(day + 'T00:00:00Z') + 86_400_000).toISOString().slice(0, 10);
        void getVenueSchedule(api, nextDay).catch(() => {});
      }
    } catch {
      if (scheduleRequest !== request) return;
      venueStatus.textContent = schedule ? '保存した開催情報を表示中です。' : '開催情報を取得できませんでした。';
      venueRetry.hidden = false;
    } finally {
      if (scheduleRequest === request) scheduleRequest = undefined;
    }
  }

  function openList() {
    toggleVenueList(true);
    if (Date.now() - scheduleCheckedAt >= scheduleRefreshAfter) void loadSchedule();
  }

  function updateDate(nextDate) {
    if (nextDate === date) return;
    date = nextDate;
    scheduleRequest = undefined;
    scheduleCheckedAt = 0;
    cache.clear();
    cards.clear();
    schedule = undefined;
    activeView = undefined;
    updateNextRace();
    selectedVenue = undefined;
    updateVenueButton();
    venueButton.disabled = false;
    toggleVenueList(true);
    list.replaceChildren();
    venueRetry.hidden = true;
    venueStatus.textContent = '';
    if (!/^20\d\d-\d\d-\d\d$/.test(date)) {
      venueGrid.replaceChildren();
      venueStatus.textContent = '開催日を選んでください。';
      return;
    }
    const saved = readSchedule(date);
    if (saved) {
      showSchedule(saved.schedule);
      writeHostRaceCache('schedule', date, undefined, saved);
    } else venueGrid.replaceChildren(...venueCodes.map(venueTile));
    void loadSchedule();
  }

  function updateVenueButton() {
    const name = selectedVenue ? venueName(selectedVenue) : '';
    venueButton.textContent = name || '開催一覧';
    venueButton.setAttribute('aria-label', name ? '開催場 ' + name + '。開催一覧' : '開催一覧');
  }

  function toggleVenueList(open) {
    venuePanel.hidden = !open;
    raceContent.hidden = open;
    venueButton.setAttribute('aria-expanded', String(open));
  }

  function venueTile(venue) {
    const tile = element('button', 'abc-venue-tile', yodLayout ? undefined : venueName(venue));
    if (yodLayout) tile.append(element('span', 'yod-venue-name', venueName(venue)));
    tile.type = 'button';
    tile.dataset.venue = venue;
    tile.setAttribute('aria-pressed', String(venue === selectedVenue));
    const meeting = schedule?.statuses.find(row => row.venue === venue);
    const cancellation = meeting?.cancelledFrom;
    tile.disabled = !schedule?.venues.includes(venue);
    if (tile.disabled && schedule) tile.append(element('span', 'abc-venue-note', '開催なし'));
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
      const meta = yodLayout ? element('span', 'yod-venue-meta') : tile;
      if (badges.childElementCount) meta.append(badges);
      if (meeting?.meetingDay) meta.append(element('span', 'abc-venue-day', meeting.meetingDay));
      if (yodLayout && meta.childElementCount) tile.append(meta);
      if (cancellation) {
        tile.append(element('span', 'abc-venue-note', cancellation === 1 ? '開催中止' : cancellation + 'R以降中止'));
      }
    }
    tile.addEventListener('click', () => {
      selectedVenue = venue;
      updateVenueButton();
      for (const option of venueGrid.children) {
        option.setAttribute('aria-pressed', String(option.dataset.venue === venue));
      }
      toggleVenueList(false);
      venueButton.focus();
      loadVenue();
    });
    return tile;
  }

  venueButton.addEventListener('click', () => {
    const open = venuePanel.hidden;
    if (open) {
      openList();
      if (selectedVenue) refocusVenue(selectedVenue);
    } else if (selectedVenue) toggleVenueList(false);
  });
  venuePanel.addEventListener('keydown', event => {
    if (event.key !== 'Escape' || !selectedVenue) return;
    toggleVenueList(false);
    venueButton.focus();
  });
  retry.addEventListener('click', () => void retryAction?.());
  venueRetry.addEventListener('click', () => void loadSchedule());
  return { updateDate, updateSelections, openList };
}
