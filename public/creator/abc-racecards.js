const raceNumbers = Array.from({ length: 12 }, (_, index) => index + 1);
const officialOrigin = 'https://www.boatrace.jp';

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

export function mountRaceCards({ venueButton, venuePanel, venueGrid, raceContent, status, retry, list, api, venueName, table }) {
  let date = '';
  let schedule;
  let selectedVenue;
  let snapshot = { entries: {}, results: {} };
  let request = 0;
  let retryAction;
  const cache = new Map();
  const cards = new Map();

  function updateSelections(day, saved) {
    snapshot = saved;
    for (const [key, card] of cards) {
      const selection = day === date ? snapshot.entries[key]?.selection : null;
      const result = day === date ? snapshot.results[key] : null;
      const label = selection ? selection.group + selection.pattern : '';
      card.badge.textContent = label;
      card.badge.hidden = !selection;
      card.selection.hidden = !selection;
      const cancelled = card.cancelled || result?.status === 'cancelled';
      card.deadline.textContent = cancelled ? '中止' : card.deadlineText;
      if (!selection) continue;
      card.title.textContent = label + ' 買い目（' + selection.tickets.length + '点）';
      card.forms.textContent = selection.forms.join(' ／ ');
      card.result.textContent = cancelled ? '中止' : result?.status === 'confirmed'
        ? '結果 ' + result.order.join('-') + ' ／ 払戻 ' + result.payout.toLocaleString('ja-JP') + '円'
        : '結果未取得';
    }
  }

  function setMessage(message, action) {
    status.textContent = message;
    retry.hidden = !action;
    retryAction = action;
  }

  function raceCard(venue, race, entry, raceStatus) {
    const card = element('article', 'abc-entry-card');
    const cancelled = raceStatus?.cancelledFrom && race >= raceStatus.cancelledFrom;
    const heading = element('div', 'abc-entry-heading');
    const badge = element('span', 'abc-entry-badge');
    badge.hidden = true;
    const deadlineText = entry?.deadline ? '締切 ' + entry.deadline : '締切 ―';
    const deadline = element('span', 'abc-entry-deadline', deadlineText);
    heading.append(element('h2', 'abc-entry-number', race + 'R'), deadline, badge);
    card.append(heading);

    const boats = entry?.boats;
    if (!cancelled && Array.isArray(boats) && boats.length === 6) {
      const rows = [...boats].sort((a, b) => a.lane - b.lane).map(boat => [
        { className: 'abc-lane abc-lane-' + boat.lane, content: [boat.lane] },
        { className: 'abc-racer', content: [document.createTextNode(boat.name), element('span', 'abc-racer-grade', boat.grade)] },
        boat.nationalTwo == null ? '―' : Number(boat.nationalTwo).toFixed(2) + '%',
        boat.averageST == null ? '―' : Number(boat.averageST).toFixed(2),
      ]);
      const roster = table(['枠', '選手名・級別', '全国2連対率', '平均ST'], rows);
      roster.className = 'abc-entry-roster';
      roster.setAttribute('aria-label', race + 'Rの選手情報');
      card.append(roster);
    } else if (!cancelled) {
      card.append(element('p', 'abc-entry-unavailable', '選手情報を表示できません。'));
    }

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
    cards.set(venue + ':' + race, { badge, selection, title, forms, result, deadline, deadlineText, cancelled });
    return card;
  }

  async function loadVenue() {
    const current = ++request;
    const venue = selectedVenue;
    const day = date;
    const raceStatus = schedule.statuses.find(row => row.venue === venue);
    const wanted = raceNumbers.filter(race => !raceStatus?.cancelledFrom || race < raceStatus.cancelledFrom);
    cards.clear();
    list.replaceChildren();
    setMessage('出走表を取得中…');
    let byRace = cache.get(venue);
    if (!byRace) {
      try {
        const response = wanted.length ? await api('sns-entry', { date: day, venue, races: wanted.join(',') }) :
          { date: day, venue, entries: [] };
        if (current !== request) return;
        if (response.date !== day || response.venue !== venue || !Array.isArray(response.entries)) {
          throw Error('出走表の日付・場が一致しません。');
        }
        byRace = new Map(response.entries
          .filter(row => row.date === day && row.venue === venue && wanted.includes(row.race) &&
            row.source === officialEntry(day, venue, row.race))
          .map(row => [row.race, row]));
        if (wanted.every(race => byRace.get(race)?.boats?.length === 6)) cache.set(venue, byRace);
      } catch {
        if (current !== request) return;
        byRace = new Map();
      }
    }
    const missing = wanted.filter(race => byRace.get(race)?.boats?.length !== 6).length;
    setMessage(missing ? missing + 'Rの出走表を取得できませんでした。' : '', missing ? loadVenue : undefined);
    list.replaceChildren(...raceNumbers.map(race => raceCard(venue, race, byRace.get(race), raceStatus)));
    updateSelections(day, snapshot);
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
      venueGrid.replaceChildren(...schedule.venues.map(venueTile));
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
    const cancellation = schedule.statuses.find(row => row.venue === venue)?.cancelledFrom;
    if (cancellation) {
      tile.append(element('span', 'abc-venue-note', cancellation === 1 ? '開催中止' : cancellation + 'R以降中止'));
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
