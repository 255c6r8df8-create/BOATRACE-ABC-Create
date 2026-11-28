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

export function mountRaceCards({ venueSelect, status, retry, list, api, venueName, table }) {
  let date = '';
  let schedule;
  let entries = {};
  let request = 0;
  let retryAction;
  const cache = new Map();
  const badges = new Map();

  function updateSelections(day, rows) {
    entries = rows;
    for (const [key, badge] of badges) {
      const selection = day === date ? entries[key]?.selection : null;
      badge.textContent = selection ? selection.group + selection.pattern : '';
      badge.hidden = !badge.textContent;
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
    badges.set(venue + ':' + race, badge);
    heading.append(
      element('h2', 'abc-entry-number', race + 'R'),
      element('span', 'abc-entry-deadline', cancelled ? '中止' : entry?.deadline ? '締切 ' + entry.deadline : '締切 ―'),
      badge,
    );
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
    card.append(link);
    return card;
  }

  async function loadVenue() {
    const current = ++request;
    const venue = venueSelect.value;
    const day = date;
    const raceStatus = schedule.statuses.find(row => row.venue === venue);
    const wanted = raceNumbers.filter(race => !raceStatus?.cancelledFrom || race < raceStatus.cancelledFrom);
    badges.clear();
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
    updateSelections(day, entries);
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
      venueSelect.replaceChildren(...schedule.venues.map(venue => new Option(venueName(venue), venue)));
      venueSelect.disabled = !schedule.venues.length;
      if (venueSelect.disabled) setMessage('この日の開催場はありません。');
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
    badges.clear();
    venueSelect.replaceChildren();
    venueSelect.disabled = true;
    list.replaceChildren();
    if (/^20\d\d-\d\d-\d\d$/.test(date)) void loadSchedule();
    else setMessage('開催日を選んでください。');
  }

  venueSelect.addEventListener('change', () => void loadVenue());
  retry.addEventListener('click', () => void retryAction?.());
  return { updateDate, updateSelections };
}
