import { classificationVersion, classify, eligibleLaneOne, raceColor } from './abc-rules.js?v=grade-review-2';
import { accessDay } from './abc-storage.js?v=20261128-results';
import { mountRaceCards } from './abc-racecards.js?v=race-picker-3';
import { secondPlaceCriteria, selectAFormation, selectThirdBoat, thirdPlaceCriteria } from './abc-a-condition.mjs?v=20261203-condition-priority';
import { bFormations, bFormationOrders, formationOrders, reportFormation } from './abc-formation.mjs?v=20261203-b-outer';
import { finishRateColumns, finishRateRows, firstDate } from './abc-finish-rates.mjs?v=20261203';

const venues = '桐生 戸田 江戸川 平和島 多摩川 浜名湖 蒲郡 常滑 津 三国 びわこ 住之江 尼崎 鳴門 丸亀 児島 宮島 徳山 下関 若松 芦屋 福岡 唐津 大村'.split(' ');
const groups = { A: 'A 本命', B: 'B 中穴', C: 'C 穴' };
const colors = { '🔵': '🔵 1〜6R', '🟢': '🟢 7〜12R' };
const emptyDay = () => ({ entries: {}, results: {} });
const datePattern = /^20\d\d-\d\d-\d\d$/;
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Tokyo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
const yen = n => n.toLocaleString('ja-JP') + '円';
const pct = n => n === null ? '―' : n.toFixed(1) + '％';
const raceKey = (venue, race) => venue + ':' + race;
const venueName = venue => venues[Number(venue) - 1];
const raceName = (venue, race) => venueName(venue) + race + 'R';

const retainCriteria = Object.fromEntries(Object.entries(thirdPlaceCriteria).map(([value, label]) =>
  [value, label + 'を残す']));
const checkboxChoices = (name, choices, initial) => Object.entries(choices).map(([value, label]) =>
  `<label class="abc-formation-choice"><input type="checkbox" name="${name}" value="${value}"${value === initial ? ' checked' : ''}><span>${label}</span>${initial === undefined ? '<strong class="abc-condition-priority" hidden></strong>' : ''}</label>`).join('');
const priorityHint = 'タップした順に優先します。同値なら次の条件で決めます。';
const bPresetLabels = {
  ten: '10点　' + bFormations.ten.join(' ＋ '),
  twelve: '12点　' + bFormations.twelve.join(' ＋ '),
  custom: '艇番を入力する',
};

const extractMode = document.body.dataset.mode === 'extract';
const pageParams = new URL(location.href).searchParams;
const yodTheme = pageParams.get('layout') === 'yod';
const yodLayout = yodTheme && !extractMode;
if (yodTheme) document.body.classList.add('yod-races', extractMode ? 'yod-extract' : 'yod-schedule');

function scheduleBannerURL() {
  if (!yodLayout || pageParams.get('banner') !== '1' || !document.referrer) return null;
  const parent = new URL(document.referrer);
  if (parent.protocol !== 'https:' ||
    !/^(?:[a-z0-9-]+\.)?boatrace-abc-app\.pages\.dev$/.test(parent.hostname)) return null;
  return new URL('/yod-footer-wide.webp', parent.origin).href;
}
const bannerURL = scheduleBannerURL();
const main = document.getElementById('abc-app');
main.innerHTML = `<header><h1>${extractMode ? 'レース選択' : '本日のレース'}</h1>
  <a id="abc-other-view">${extractMode ? '本日のレース・集計' : 'レース選択'}</a></header>
  <section class="panel abc-race-controls">
    ${yodLayout ? '<div id="abc-date-shortcuts" aria-label="開催日を切り替える"><button type="button" data-offset="0"></button><button type="button" data-offset="1"></button></div>' : ''}
    <div class="abc-controls">
      ${yodLayout
        ? '<details class="yod-date-picker"><summary>日付指定</summary><label>開催日<input id="abc-date" type="date" required></label></details>'
        : '<label>開催日<input id="abc-date" type="date" required></label>'}
      ${extractMode ? '<label>レース<select id="abc-race"><option value="">全レース</option></select></label>' :
        '<label id="abc-card-venue-label" class="abc-card-venue-control">開催場<button id="abc-card-venue" type="button" aria-label="開催一覧を開く" aria-controls="abc-venue-panel" aria-expanded="true">開催一覧</button></label>'}
      <div class="abc-actions">
        ${extractMode ? '<button class="primary" id="abc-extract">ABCを抽出</button>' : ''}
        <button id="abc-reconcile">${extractMode ? '結果を照合' : '結果照会'}</button>
      </div>
    </div>
    ${extractMode ? '<p>1号艇の級別は、A・BがA1・A2、CがB1・B2です。</p><p id="abc-grade-pending" hidden>旧条件で抽出した当日のレースは「ABCを抽出」で級別を再確認できます。</p>' : ''}
    ${extractMode ? '<details><summary>開催場を指定（未選択は全開催場）</summary><div id="abc-venues" class="abc-venues"></div></details>' : ''}
    <p id="abc-status" role="status" aria-live="polite"></p>
    <details id="abc-issues" hidden><summary>取得できなかったレース</summary><ul></ul></details>
  </section>
  ${extractMode ? '' : `<div class="abc-view-switch" role="group" aria-label="表示内容">
    <button id="abc-view-card" type="button" aria-pressed="true" aria-controls="abc-card-panel">開催一覧</button>
    <button id="abc-view-summary" type="button" aria-pressed="false" aria-controls="abc-summary">集計</button>
  </div>
  <section id="abc-card-panel" aria-label="出走表">
    <section id="abc-venue-panel" aria-labelledby="abc-venue-heading">
      <h2 id="abc-venue-heading">開催一覧</h2>
      <div id="abc-venue-grid"></div>
      <p id="abc-venue-status" role="status"></p>
      <button id="abc-venue-retry" type="button" hidden>開催情報を再取得</button>
      ${bannerURL ? '<div id="yod-schedule-banner" hidden><img class="yod-banner-fill" alt="" aria-hidden="true"><img class="yod-banner-art" alt="ターンで競り合うボートレースの5艇"></div>' : ''}
    </section>
    <div id="abc-card-content" hidden>
      ${yodLayout ? '<div id="abc-card-races" class="yod-race-picker" role="group" aria-label="表示するレース"></div>' : ''}
      <button id="abc-next-race" type="button" hidden></button>
      <p id="abc-card-status" role="status"></p>
      <button id="abc-card-retry" type="button" hidden>出走表を再取得</button>
      <div id="abc-card-list"></div>
    </div>
  </section>
  <div id="abc-summary" hidden>
  <section class="panel" aria-labelledby="abc-formation-title">
    <h2 id="abc-formation-title">ABCの買い目検証</h2>
    <form id="abc-formation">
      <label>区分<select id="abc-formation-group"><option value="A">A 本命</option><option value="B">B 中穴</option><option value="C" selected>C 穴</option></select></label>
      <fieldset id="abc-formation-period">
        <legend>集計期間</legend>
        <div class="abc-formation-period-options">
          <label><input type="radio" name="formation-period" value="today"><span>当日（今日）</span></label>
          <label><input type="radio" name="formation-period" value="all" checked><span>11月27日以降の累計</span></label>
        </div>
      </fieldset>
      <fieldset id="abc-a-condition" hidden disabled>
        <legend>1着は1号艇固定</legend>
        <small>${priorityHint}</small>
        <fieldset>
          <legend>2着の条件（2号艇と3号艇を比較）</legend>
          ${checkboxChoices('a-second', secondPlaceCriteria)}
        </fieldset>
        <fieldset>
          <legend>3着に残す条件（5号艇と6号艇を比較）</legend>
          ${checkboxChoices('a-third', retainCriteria)}
        </fieldset>
      </fieldset>
      <fieldset id="abc-b-formation" hidden disabled>
        <legend>Bの買い目</legend>
        ${checkboxChoices('b-preset', bPresetLabels, 'ten')}
      </fieldset>
      <fieldset id="abc-b-third" hidden disabled>
        <legend>12点の3着に残す条件（5号艇と6号艇を比較）</legend>
        <small>${priorityHint}</small>
        ${checkboxChoices('b-third', retainCriteria)}
      </fieldset>
      <label><span id="abc-formation-label">買い目（4艇を内側から順に1〜4）</span><input id="abc-formation-input" value="123-1234-1234" maxlength="20" inputmode="text" autocapitalize="off" required></label>
      <button id="abc-formation-submit" type="submit">11月27日以降を集計</button>
    </form>
    <p id="abc-formation-status" role="status" aria-live="polite"></p>
    <div id="abc-formation-report" class="abc-table-wrap"></div>
  </section>`}
  <section class="panel">
    <h2>ABCレース一覧 <span id="abc-count"></span></h2>
    <div class="abc-filters">
      <label>分類 <select id="abc-group"><option value="">ABCカテゴリー別</option><option value="A">A 本命</option><option value="B">B 中穴</option><option value="C">C 穴</option></select></label>
      <label>色 <select id="abc-color"><option value="">両方</option><option value="🔵">🔵 1〜6R</option><option value="🟢">🟢 7〜12R</option></select></label>
    </div>
    ${extractMode ? '' : `<div id="abc-race-columns" class="abc-race-columns" role="group" aria-label="一覧に表示する列">
      <button type="button" data-columns="results" aria-pressed="true" aria-controls="abc-races">結果</button>
      <button type="button" data-columns="bets" aria-pressed="false" aria-controls="abc-races">買い目</button>
    </div>`}
    <div id="abc-races" data-columns="results"></div>
  </section>
  ${extractMode ? '' : `<section id="abc-finish-summary" class="panel" hidden>
    <h2>着順の日別集計</h2>
    <div id="abc-finish-table" class="abc-table-wrap"></div>
    <p class="abc-muted">Cはパターンの4艇に1〜3着がすべて含まれるレースを数えます。</p>
  </section>`}
  <section id="category-totals" class="panel"><h2>ABCの日別集計</h2><div id="abc-daily-totals" class="abc-table-wrap"></div></section>
  <section id="color-totals" class="panel"><h2>色別集計</h2><div id="abc-color-totals" class="abc-table-wrap"></div>
    <p class="abc-muted">各買い目を1点100円とした集計です。的中率は照合済みの有効レースで計算します。</p>
  </section>${extractMode ? '' : '</div>'}`;

const $ = id => document.getElementById(id);
if (bannerURL) {
  const banner = $('yod-schedule-banner');
  const art = banner.querySelector('.yod-banner-art');
  art.addEventListener('load', () => {
    banner.hidden = false;
    document.body.classList.add('yod-schedule-with-banner');
  }, { once: true });
  banner.querySelector('.yod-banner-fill').src = bannerURL;
  art.src = bannerURL;
}
const dateInput = $('abc-date');
const note = message => { $('abc-status').textContent = message; };
const channel = typeof BroadcastChannel === 'function' ? new BroadcastChannel('boatrace-abc-days') : null;
let day = emptyDay();
let busy = false;
let refreshAfterAction = false;
let readId = 0;
let loading = false;
const checkedDates = new Set();
const gradeReviewKey = 'BOATRACE_ABC_GRADE_REVIEW_V1';
const gradeReviews = new Map();
try {
  for (const [key, allowed] of JSON.parse(localStorage.getItem(gradeReviewKey) ?? '[]')) {
    if (typeof key === 'string' && key.slice(0, 10) >= today() && typeof allowed === 'boolean') {
      gradeReviews.set(key, allowed);
    }
  }
} catch {}

const raceCards = extractMode ? null : mountRaceCards({
  venueButton: $('abc-card-venue'),
  venuePanel: $('abc-venue-panel'),
  venueGrid: $('abc-venue-grid'),
  venueStatus: $('abc-venue-status'),
  venueRetry: $('abc-venue-retry'),
  raceContent: $('abc-card-content'),
  status: $('abc-card-status'),
  retry: $('abc-card-retry'),
  list: $('abc-card-list'),
  nextRace: $('abc-next-race'),
  raceChooser: $('abc-card-races'),
  api,
  venueName,
  table,
});

if (raceCards) {
  const showSummary = summary => {
    $('abc-view-card').setAttribute('aria-pressed', String(!summary));
    $('abc-view-summary').setAttribute('aria-pressed', String(summary));
    $('abc-card-panel').hidden = summary;
    $('abc-card-venue-label').hidden = summary;
    $('abc-summary').hidden = !summary;
    if (summary) checkPendingResults();
    else {
      raceCards.updateDate(dateInput.value);
      raceCards.openList();
    }
  };
  $('abc-view-card').addEventListener('click', () => showSummary(false));
  $('abc-view-summary').addEventListener('click', () => showSummary(true));

  const returnToVenues = () => {
    showSummary(false);
    window.scrollTo(0, 0);
  };
  window.addEventListener('pageshow', event => {
    if (event.persisted) returnToVenues();
  });
  if (window.parent !== window && typeof IntersectionObserver === 'function') {
    let visible;
    new IntersectionObserver(entries => {
      for (const entry of entries) {
        if (entry.isIntersecting && visible === false) returnToVenues();
        visible = entry.isIntersecting;
      }
    }).observe(document.documentElement);
  }

  const columnButtons = $('abc-race-columns').querySelectorAll('button');
  for (const button of columnButtons) {
    button.addEventListener('click', () => {
      $('abc-races').dataset.columns = button.dataset.columns;
      for (const option of columnButtons) option.setAttribute('aria-pressed', String(option === button));
    });
  }
}

if (extractMode) {
  for (let race = 1; race <= 12; race++) $('abc-race').add(new Option(race + 'R', String(race)));
  venues.forEach((venue, index) => {
    const label = document.createElement('label');
    const check = document.createElement('input');
    check.type = 'checkbox';
    check.value = String(index + 1).padStart(2, '0');
    label.append(check, venue);
    $('abc-venues').append(label);
  });
}

function setIssues(issues) {
  const panel = $('abc-issues');
  panel.hidden = !issues.length;
  const list = panel.querySelector('ul');
  list.replaceChildren(...issues.map(issue => {
    const item = document.createElement('li');
    item.textContent = issue;
    return item;
  }));
}

function table(columns, rows) {
  const node = document.createElement('table');
  const heading = node.createTHead().insertRow();
  for (const column of columns) {
    const cell = document.createElement('th');
    cell.scope = 'col';
    cell.textContent = column;
    heading.append(cell);
  }
  const body = node.createTBody();
  for (const row of rows) {
    const tr = body.insertRow();
    for (const value of row) {
      const td = tr.insertCell();
      if (typeof value === 'object') {
        td.className = value.className || '';
        td.append(...value.content);
      } else td.textContent = value;
    }
  }
  return node;
}

function closedRace(row, date, now) {
  const status = day.results[raceKey(row.venue, row.race)]?.status;
  return status === 'confirmed' || status === 'cancelled' ||
    (row.deadline && Date.parse(date + 'T' + row.deadline + ':00+09:00') <= now);
}

function reviewKey(row, date) {
  return date + '|' + raceKey(row.venue, row.race) + '|' + row.retrievedAt;
}

function needsGradeReview(row, date) {
  return row.selection && row.classificationVersion !== classificationVersion &&
    !gradeReviews.has(reviewKey(row, date));
}

function eligibleDay() {
  const date = dateInput.value;
  if (date < today()) return day;
  const entries = Object.fromEntries(Object.entries(day.entries).map(([key, row]) => [
    key,
    row.selection && row.classificationVersion !== classificationVersion &&
      gradeReviews.get(reviewKey(row, date)) !== true ? { ...row, selection: null } : row,
  ]));
  return { ...day, entries };
}

function render() {
  const selectedDay = eligibleDay();
  const gradeNotice = $('abc-grade-pending');
  if (gradeNotice) gradeNotice.hidden = dateInput.value < today() ||
    !Object.values(day.entries).some(row => needsGradeReview(row, dateInput.value));
  const races = Object.values(selectedDay.entries).filter(row => row.selection)
    .sort((a, b) => (a.deadline || '99:99').localeCompare(b.deadline || '99:99') ||
      a.venue.localeCompare(b.venue) || a.race - b.race);
  if ($('abc-extract')) $('abc-extract').disabled = busy || loading;
  $('abc-reconcile').disabled = busy || loading || !races.length;
  dateInput.disabled = busy;
  const cancelled = row => day.results[raceKey(row.venue, row.race)]?.status === 'cancelled';
  const active = races.filter(row => !cancelled(row));
  const bets = Object.fromEntries(active.map(row => [raceKey(row.venue, row.race),
    row.selection.tickets.map(bet => ({ bet, amount: 100 }))]));
  const resolved = globalThis.ABCDaily.calculate(bets, day.results);
  const outcome = new Map(resolved.rows.map(row => [row.key, row]));
  if (raceCards) {
    if (!$('abc-card-panel').hidden) raceCards.updateDate(dateInput.value);
    raceCards.updateSelections(dateInput.value, selectedDay, outcome);
  }
  const group = $('abc-group').value;
  const color = $('abc-color').value;
  const shown = races.filter(row => (!group || row.selection.group === group) && (!color || raceColor(row.race) === color));
  const countLabel = rows => {
    const cancelledCount = rows.filter(cancelled).length;
    return (rows.length - cancelledCount) + 'R' + (cancelledCount ? '（中止 ' + cancelledCount + 'R）' : '');
  };
  $('abc-count').textContent = shown.length === races.length ?
    countLabel(races) : countLabel(shown) + ' / ' + countLabel(races);

  function raceRow(row) {
    const key = raceKey(row.venue, row.race);
    const result = day.results[key];
    const status = cancelled(row) ? '中止' : outcome.get(key).status;
    const link = document.createElement('a');
    link.textContent = raceName(row.venue, row.race);
    link.href = row.source;
    link.target = '_blank';
    link.rel = 'noopener noreferrer';
    const lead = [row.deadline || '―', { content: [link] }, raceColor(row.race)];
    const pattern = row.selection.pattern;
    const forms = { className: 'abc-forms', content: [row.selection.forms.join(' ／ ') + '（' + row.selection.tickets.length + '点）'] };
    const decision = { className: status === '的中' ? 'abc-hit' : '', content: [status] };
    const finish = result?.status === 'confirmed' ? result.order.join('-') : '―';
    const payout = result?.status === 'confirmed' ? yen(result.payout) : '―';
    return extractMode ? [...lead, pattern, forms, decision, finish, payout] :
      [...lead, decision, pattern, finish, payout, forms];
  }

  const columns = extractMode ?
    ['締切', '場・R', '色', 'パターン', '買い目（艇番）', '照合', '結果', '配当'] :
    ['締切', '場・R', '色', '照合', 'パターン', '結果', '配当', '買い目（艇番）'];
  const list = $('abc-races');
  list.replaceChildren();
  for (const [category, label] of Object.entries(groups)) {
    if (group && group !== category) continue;
    const rows = shown.filter(row => row.selection.group === category);
    const section = document.createElement('section');
    section.className = 'abc-race-group';
    const heading = document.createElement('h3');
    heading.textContent = label + ' ' + countLabel(rows);
    section.append(heading);
    if (rows.length) {
      const scroll = document.createElement('div');
      scroll.className = 'abc-table-wrap';
      const raceTable = table(columns, rows.map(raceRow));
      raceTable.className = 'abc-race-table';
      scroll.append(raceTable);
      section.append(scroll);
    } else {
      const empty = document.createElement('p');
      empty.textContent = '該当レースなし';
      section.append(empty);
    }
    list.append(section);
  }
  if (!races.length && !extractMode) list.append('レース選択でABCを抽出してください。');

  function totals(labels, keyOf) {
    return table(['区分', '抽出', '照合済', '的中', '的中率', '的中時回収率', '的中払戻', '返還'],
      Object.entries(labels).map(([key, label]) => {
        const selected = active.filter(row => keyOf(row) === key).map(row => outcome.get(raceKey(row.venue, row.race)));
        const settled = selected.filter(row => row.status !== '未確定');
        const decided = settled.filter(row => row.active > 0);
        const hits = decided.filter(row => row.hit);
        const payout = hits.reduce((sum, row) => sum + row.winningPayout, 0);
        const stake = hits.reduce((sum, row) => sum + row.spent, 0);
        const refund = settled.reduce((sum, row) => sum + row.refund, 0);
        return [label, selected.length, settled.length, hits.length,
          pct(decided.length ? hits.length / decided.length * 100 : null),
          pct(stake ? payout / stake * 100 : null), yen(payout), yen(refund)];
      }));
  }
  if (!extractMode) {
    const date = dateInput.value;
    $('abc-finish-summary').hidden = !date || date < firstDate;
    const records = races.map(row => ({ date, row, result: day.results[raceKey(row.venue, row.race)] }));
    const rates = table(finishRateColumns, finishRateRows(records));
    rates.className = 'abc-finish-table';
    $('abc-finish-table').replaceChildren(rates);
  }
  $('abc-daily-totals').replaceChildren(totals(groups, row => row.selection.group));
  $('abc-color-totals').replaceChildren(totals(colors, row => raceColor(row.race)));
}

async function loadDate(fromAction = false) {
  const date = dateInput.value;
  const token = ++readId;
  const url = new URL(extractMode ? 'fixed-daily.html' : 'index.html', location.href);
  url.searchParams.set('date', date);
  const storageMode = new URL(location.href).searchParams.get('app_storage');
  if (storageMode) url.searchParams.set('app_storage', storageMode);
  if (yodTheme) url.searchParams.set('layout', 'yod');
  $('abc-other-view').href = url;
  if (!fromAction) {
    loading = true;
    day = emptyDay();
    setIssues([]);
    note('');
    render();
  }
  try {
    const saved = await accessDay(date);
    if (readId === token && (!busy || !fromAction)) {
      day = saved;
      if (saved.storageWarning) note(saved.storageWarning.replace(/^ ／ /, ''));
    }
  } catch (error) {
    if (readId === token) note('保存データを読み込めません。' + error.message);
  } finally {
    if (readId === token) {
      loading = false;
      render();
      if (!fromAction) checkPendingResults();
    }
  }
}

async function api(path, params) {
  const response = await fetch('/api/' + path + '?' + new URLSearchParams(params), {
    cache: 'no-store',
    signal: AbortSignal.timeout(65_000),
  });
  const data = await response.json();
  if (!response.ok) throw Error(data.error || '公式情報を取得できません。');
  return data;
}

async function pool(items, limit, run) {
  let cursor = 0;
  await Promise.all(Array.from({ length: Math.min(items.length, limit) }, async () => {
    while (cursor < items.length) await run(items[cursor++]);
  }));
}

const formationGroup = $('abc-formation-group');
const formationPeriod = $('abc-formation-period');
const formationIsToday = () => formationPeriod.querySelector('input:checked').value === 'today';
const bFormation = $('abc-b-formation');
const bThird = $('abc-b-third');
const aCondition = $('abc-a-condition');
const checkedChoices = name => [...$('abc-formation').querySelectorAll(`input[name="${name}"]:checked`)]
  .map(input => input.value);
const conditionPriority = { 'a-second': [], 'a-third': [], 'b-third': [] };

function updateConditionPriority(input) {
  const previous = conditionPriority[input.name];
  const checked = checkedChoices(input.name);
  const ordered = previous.filter(value => checked.includes(value));
  for (const value of checked) {
    if (!ordered.includes(value)) ordered.push(value);
  }
  conditionPriority[input.name] = ordered;
  for (const choice of $('abc-formation').querySelectorAll(`input[name="${input.name}"]`)) {
    const rank = ordered.indexOf(choice.value) + 1;
    const badge = choice.closest('label').querySelector('.abc-condition-priority');
    badge.textContent = rank ? rank + '位' : '';
    badge.hidden = !rank;
  }
}


function updateFormationFields(group) {
  const input = $('abc-formation-input');
  const presets = group === 'B' ? checkedChoices('b-preset') : [];
  aCondition.hidden = aCondition.disabled = group !== 'A';
  bFormation.hidden = bFormation.disabled = group !== 'B';
  bThird.hidden = bThird.disabled = !presets.includes('twelve');
  input.closest('label').hidden = input.disabled = group !== 'C' && !presets.includes('custom');
}

function clearFormationReport() {
  $('abc-formation-status').textContent = '';
  $('abc-formation-report').replaceChildren();
}

formationPeriod?.addEventListener('change', () => {
  $('abc-formation-submit').textContent = formationIsToday() ? '当日を集計' : '11月27日以降を集計';
  clearFormationReport();
});

$('abc-formation')?.addEventListener('change', event => {
  if (event.target.name === 'b-preset') updateFormationFields('B');
  if (Object.hasOwn(conditionPriority, event.target.name)) updateConditionPriority(event.target);
  if (event.target.type === 'checkbox' || event.target.id === 'abc-formation-input') clearFormationReport();
});
const formationDrafts = { B: '', C: '123-1234-1234' };
let lastFormationGroup = 'C';
formationGroup?.addEventListener('change', () => {
  const input = $('abc-formation-input');
  if (lastFormationGroup !== 'A') formationDrafts[lastFormationGroup] = input.value;
  lastFormationGroup = formationGroup.value;
  updateFormationFields(lastFormationGroup);
  input.value = formationDrafts[lastFormationGroup] ?? '';
  input.placeholder = lastFormationGroup === 'B' ? '例 1-234-2345' : '例 123-1234-1234';
  $('abc-formation-label').textContent = lastFormationGroup === 'C' ?
    '買い目（4艇を内側から順に1〜4）' : '買い目（実際の艇番1〜6）';
  clearFormationReport();
});

async function loadConditionalFormations(days, group, configurations) {
  const criteria = configurations.flatMap(({ secondCriteria, thirdCriteria }) => [...secondCriteria, ...thirdCriteria]);
  const needsAbility = criteria.includes('officialAbility');
  if (needsAbility) await import('./fixed-base-b6.js?v=20261125-ab');
  const ability = needsAbility ? globalThis.ABCFixedBaseB6 : null;
  const jobs = [];

  function record(config, id, boats, fromSaved = false) {
    let selected;
    if (group === 'A') {
      selected = selectAFormation(config.secondCriteria, config.thirdCriteria, boats);
    } else {
      const third = selectThirdBoat(config.thirdCriteria, boats);
      selected = third.status === 'selected' ?
        { status: 'selected', orders: bFormationOrders('twelve', third.lane) } : third;
    }
    if (fromSaved && selected.status === 'missing') return false;
    if (selected.status === 'selected') config.selections.set(id, selected.orders);
    else config.skipped[selected.status]++;
    return true;
  }

  for (const config of configurations) {
    config.selections = new Map();
    config.skipped = { missing: 0, tied: 0 };
  }
  for (const [date, day] of days) {
    const byVenue = new Map();
    for (const [key, row] of Object.entries(day.entries)) {
      if (row.selection?.group !== group || (group === 'A' && row.selection.pattern !== '1234') ||
          day.results[key]?.status !== 'confirmed') continue;
      const id = date + '|' + key;
      const ranked = Array.isArray(row.selection.ranked) ? row.selection.ranked : [];
      const boats = ranked.map(({ lane, rate }) => ({ lane, nationalTwo: rate }));
      const pending = configurations.filter(config => !record(config, id, boats, true));
      if (!pending.length) continue;
      const wanted = byVenue.get(row.venue) ?? [];
      wanted.push({ id, race: row.race, pending });
      byVenue.set(row.venue, wanted);
    }
    for (const [venue, wanted] of byVenue) jobs.push({ date, venue, wanted });
  }

  await pool(jobs, 4, async ({ date, venue, wanted }) => {
    const params = { date, venue, races: wanted.map(row => row.race).join(',') };
    if (criteria.includes('motorTwo')) params.view = 'motor';
    const data = await api('sns-entry', params).catch(() => null);
    const entries = data?.date === date && data.venue === venue && Array.isArray(data.entries) ?
      new Map(data.entries.map(entry => [entry.race, entry])) : new Map();
    for (const { race, id, pending } of wanted) {
      const entry = entries.get(race);
      let boats = !entry?.error && entry?.date === date && entry.venue === venue &&
        Array.isArray(entry.boats) ? entry.boats : [];
      if (ability) {
        boats = boats.map(boat => ({
          ...boat, officialAbility: ability.abilityFor(boat.registration, date),
        }));
      }
      for (const config of pending) record(config, id, boats);
    }
  });
}

$('abc-formation')?.addEventListener('submit', async event => {
  event.preventDefault();
  const button = $('abc-formation-submit');
  const input = $('abc-formation-input');
  const status = $('abc-formation-status');
  const output = $('abc-formation-report');
  output.replaceChildren();
  const group = formationGroup.value;
  const todayOnly = formationIsToday();
  const configurations = [];
  const describePriority = (criteria, labels) => criteria.map(criterion => labels[criterion]).join(' → ');
  const conditionalConfig = (title, secondCriteria, thirdCriteria, points) => ({
    title: title + '／3着に ' + describePriority(thirdCriteria, retainCriteria),
    secondCriteria, thirdCriteria, points,
  });
  try {
    if (group === 'A') {
      const seconds = conditionPriority['a-second'];
      const thirds = conditionPriority['a-third'];
      if (!seconds.length) throw Error('2着の条件を1つ以上選んでください。');
      if (!thirds.length) throw Error('3着に残す条件を1つ以上選んでください。');
      configurations.push(conditionalConfig('2着 ' + describePriority(seconds, secondPlaceCriteria), seconds, thirds, 3));
    } else if (group === 'B') {
      const presets = checkedChoices('b-preset');
      if (!presets.length) throw Error('Bの買い目を1つ以上選んでください。');
      if (presets.includes('ten')) {
        configurations.push({ title: bPresetLabels.ten, orders: bFormationOrders('ten') });
      }
      if (presets.includes('twelve')) {
        const thirds = conditionPriority['b-third'];
        if (!thirds.length) throw Error('12点の3着に残す条件を1つ以上選んでください。');
        configurations.push(conditionalConfig('B 12点', [], thirds, 12));
      }
    }
    if (!input.disabled) {
      const form = input.value.normalize('NFKC').trim();
      configurations.push({ title: form, orders: formationOrders(form, group) });
    }
  } catch (error) {
    status.textContent = error.message;
    return;
  }

  button.disabled = true;
  input.disabled = true;
  formationGroup.disabled = true;
  formationPeriod.disabled = true;
  bFormation.disabled = true;
  bThird.disabled = true;
  aCondition.disabled = true;
  status.textContent = '保存済みのレースを読み込んでいます…';
  try {
    const end = today();
    const start = todayOnly ? end : firstDate;
    const dates = [];
    for (let time = Date.parse(start); time <= Date.parse(end); time += 86400000) {
      dates.push(new Date(time).toISOString().slice(0, 10));
    }
    const days = new Map();
    await pool(dates, 4, async date => {
      const saved = await accessDay(date);
      if (saved.storageWarning?.includes('アプリ本体の保存分')) throw Error('一部の保存記録を確認できませんでした。');
      days.set(date, saved);
    });
    const conditional = configurations.filter(config => config.thirdCriteria);
    if (conditional.length) {
      status.textContent = group === 'A' ? '2・3号艇と5・6号艇の比較に必要な出走表を確認しています…' :
        '5・6号艇の比較に必要な出走表を確認しています…';
      await loadConditionalFormations(days, group, conditional);
    }
    const reports = configurations.map(config => {
      const orderSource = config.orders ?? (id => config.selections.get(id));
      const { races, hits, hitPayout, hitStake } = reportFormation(days, group, orderSource, globalThis.ABCDaily.calculate);
      return {
        ...config, races,
        hitRate: pct(races ? hits / races * 100 : null) + '（' + hits + ' / ' + races + 'R）',
        hitReturn: pct(hitStake ? hitPayout / hitStake * 100 : null),
        payout: yen(hitPayout),
        stake: yen(hitStake),
      };
    });
    const scope = group === 'C' ? 'Cの4艇内決着' : group + 'の結果確定';
    let period = start + '〜' + end + 'の保存分。';
    if (todayOnly) {
      const current = days.get(end);
      const selected = Object.entries(current.entries).filter(([, row]) => row.selection?.group === group);
      if (!selected.length) {
        status.textContent = end + 'の' + group + 'の保存済みレースはありません。';
        return;
      }
      const pending = selected.filter(([key]) =>
        !['confirmed', 'cancelled'].includes(current.results[key]?.status)).length;
      period = end + 'の保存分。' + group + 'の保存済み ' + selected.length + 'R、結果待ち・未確定 ' + pending + 'R。';
    }
    const [first] = reports;
    const description = report => report.title + '（1R ' + (report.points ?? report.orders.length) + '点）';
    const exclusions = report => report.skipped
      ? '同値 ' + report.skipped.tied + 'R、データ不足 ' + report.skipped.missing + 'R。'
      : '';
    let metrics;
    if (reports.length === 1) {
      metrics = table(['指標', '集計結果'], [
        ['的中率', first.hitRate],
        ['的中時回収率', first.hitReturn],
        ['的中したレースの払戻', first.payout],
        ['的中したレースの投資', first.stake],
      ]);
      metrics.className = 'abc-finish-table';
      const target = first.skipped ? '対象' : scope;
      status.textContent = description(first) + '／' + target + ' ' + first.races + 'R。' + exclusions(first) + period;
    } else {
      metrics = table(['条件', '的中率', '的中時回収率'], reports.map(report => [
        [description(report), exclusions(report)].filter(Boolean).join('\n'),
        report.hitRate.replace('（', '\n（'),
        [report.hitReturn, '払戻 ' + report.payout, '投資 ' + report.stake].join('\n'),
      ]));
      metrics.className = 'abc-finish-table abc-formation-comparison';
      status.textContent = reports.length + '条件を集計しました。' + period;
    }
    output.append(metrics);
  } catch (error) {
    status.textContent = error.message || '保存済みの記録を集計できませんでした。';
  } finally {
    formationGroup.disabled = false;
    formationPeriod.disabled = false;
    updateFormationFields(group);
    button.disabled = false;
    if (!busy) void loadDate(true);
  }
});

async function save(date, changes) {
  try {
    day = await accessDay(date, changes);
    channel?.postMessage(date);
    return day.storageWarning || '';
  } catch (error) {
    for (const [key, entry] of Object.entries(changes.entries || {})) {
      if (entry) day.entries[key] = entry;
      else delete day.entries[key];
    }
    Object.assign(day.results, changes.results);
    return ' ／ 端末に保存できませんでした。' + error.message;
  }
}

async function extract(date) {
  const selectedVenues = new Set([...document.querySelectorAll('#abc-venues input:checked')].map(input => input.value));
  const selectedRace = Number($('abc-race').value);
  note('公式開催情報を取得中');
  const schedule = await api('schedule', { date });
  if (schedule.date !== date || !Array.isArray(schedule.statuses) || !Array.isArray(schedule.venues) ||
      !schedule.venues.length || schedule.venues.some(venue => !venueName(venue))) throw Error('公式開催情報を確認できません。');

  const issues = [];
  const changes = {};
  const jobs = [];
  const now = Date.now();
  const historical = date < today();
  let reused = 0;
  for (const venue of schedule.venues) {
    if (selectedVenues.size && !selectedVenues.has(venue)) continue;
    const status = schedule.statuses.find(row => row.venue === venue);
    if (!status || status.blocked) {
      issues.push(venueName(venue) + '：' + (status?.reason || '開催状況を確認できません。'));
      continue;
    }
    const wanted = [];
    for (let race = 1; race <= 12; race++) {
      if (selectedRace && race !== selectedRace) continue;
      const key = raceKey(venue, race);
      if (status.cancelledFrom && race >= status.cancelledFrom) continue;
      const entry = day.entries[key];
      const officialTime = Date.parse(entry?.sourceRetrievedAt ?? entry?.retrievedAt);
      if (entry && (historical || (closedRace(entry, date, now) && !needsGradeReview(entry, date)) ||
          (entry.classificationVersion === classificationVersion && officialTime > now - 60_000))) {
        reused++;
        continue;
      }
      wanted.push(race);
    }
    if (wanted.length) jobs.push({ venue, wanted });
  }
  const total = jobs.reduce((sum, job) => sum + job.wanted.length, 0);
  let done = 0;
  note('公式出走表を取得中 ' + done + ' / ' + total + 'R');
  await pool(jobs, 5, async ({ venue, wanted }) => {
    let entries, failure;
    try {
      const batch = await api('sns-entry', { date, venue, races: wanted.join(','), view: 'abc' });
      if (batch.date !== date || batch.venue !== venue || !Array.isArray(batch.entries)) throw Error('出走表の日付・場が一致しません。');
      entries = new Map(batch.entries.map(entry => [entry.race, entry]));
    } catch (error) {
      failure = error.message;
    }
    for (const race of wanted) {
      try {
        const entry = entries?.get(race);
        if (!entry || entry.error) throw Error(entry?.error || failure || '出走表を確認できません。');
        const source = 'https://www.boatrace.jp/owpc/pc/race/racelist?rno=' + race + '&jcd=' + venue + '&hd=' + date.replaceAll('-', '');
        if (entry.date !== date || entry.venue !== venue || entry.source !== source ||
            !Number.isFinite(Date.parse(entry.retrievedAt))) throw Error('出走表の出典を確認できません。');
        const key = raceKey(venue, race);
        const previous = day.entries[key];
        const upgrading = previous && previous.classificationVersion !== classificationVersion;
        if (previous && (historical || closedRace(previous, date, Date.now()) || closedRace(entry, date, Date.now()))) {
          if (!historical && needsGradeReview(previous, date)) {
            const laneOne = entry.boats?.find(boat => boat.lane === 1);
            gradeReviews.set(reviewKey(previous, date), eligibleLaneOne(previous.selection.group, laneOne?.grade));
            try { localStorage.setItem(gradeReviewKey, JSON.stringify([...gradeReviews].slice(-600))); } catch {}
          }
          continue;
        }
        const officialTime = Date.parse(entry.retrievedAt);
        const previousOfficialTime = Date.parse(previous?.sourceRetrievedAt ?? previous?.retrievedAt);
        if (upgrading && officialTime < previousOfficialTime) {
          throw Error('前回より古い出走表のため、級別を再確認できませんでした。');
        }
        // A rules-only refresh of the same cached roster must also win in device sync.
        const retrievedAt = upgrading
          ? new Date(Math.max(officialTime, (Date.parse(previous.retrievedAt) || 0) + 1)).toISOString()
          : entry.retrievedAt;
        changes[key] = { venue, race, source, retrievedAt, sourceRetrievedAt: entry.retrievedAt,
          deadline: entry.deadline, classificationVersion, selection: classify(entry.boats) };
      } catch (error) {
        issues.push(raceName(venue, race) + '：' + error.message);
      }
    }
    done += wanted.length;
    note('公式出走表を取得中 ' + done + ' / ' + total + 'R');
  });
  const warning = await save(date, { entries: changes });
  const selected = Object.values(eligibleDay().entries).filter(row => row.selection);
  const cancelled = selected.filter(row => day.results[raceKey(row.venue, row.race)]?.status === 'cancelled').length;
  note('ABC抽出 ' + (selected.length - cancelled) + 'R' + (cancelled ? ' ／ 中止 ' + cancelled + 'R' : '') +
    (reused ? ' ／ 出走表再利用 ' + reused + 'R' : '') +
    (issues.length ? ' ／ 確認できなかった項目 ' + issues.length + '件' : '') + warning);
  setIssues(issues);
}

function validResult(result) {
  return result.status === 'confirmed' && Array.isArray(result.order) &&
    result.order.length === 3 && new Set(result.order).size === 3 &&
    result.order.every(boat => Number.isInteger(boat) && boat >= 1 && boat <= 6) &&
    Number.isSafeInteger(result.payout) && result.payout > 0 && Array.isArray(result.refunds) &&
    new Set(result.refunds).size === result.refunds.length &&
    result.refunds.every(boat => Number.isInteger(boat) && boat >= 1 && boat <= 6 && !result.order.includes(boat));
}

async function reconcile(date) {
  const rows = Object.values(eligibleDay().entries).filter(row => row.selection);
  if (!rows.length) return;
  note('公式結果一覧と払戻を取得中');
  checkedDates.add(date);
  const races = rows.map(row => raceKey(row.venue, row.race)).join(',');
  const summary = await api('abc-results', { date, races });
  if (summary.date !== date || !summary.regular || !summary.details ||
      !Number.isFinite(Date.parse(summary.retrievedAt))) throw Error('公式払戻一覧を確認できません。');
  const updates = {};
  const pendingDetails = [];
  const issues = (summary.unavailableVenues || []).map(venue => venueName(venue) + '：公式結果一覧を確認できませんでした。');
  if (summary.payoutUnavailable) issues.push('公式払戻一覧を確認できませんでした。');
  for (const row of rows) {
    const { venue, race } = row;
    const key = raceKey(venue, race);
    const regular = summary.regular[key];
    const cancellation = summary.cancelled?.[key];
    const old = day.results[key];
    if (regular && regular.venue === venue && regular.race === race) {
      const result = { ...regular, status: 'confirmed', refunds: [], retrievedAt: summary.retrievedAt };
      if (!validResult(result)) throw Error('公式払戻一覧の組番・配当を確認できません。');
      updates[key] = result;
    } else if (cancellation?.venue === venue && cancellation.race === race) {
      updates[key] = { ...cancellation, date, status: 'cancelled', retrievedAt: summary.retrievedAt };
    } else if (summary.details[key]?.venue === venue && summary.details[key]?.race === race &&
        old?.status !== 'cancelled' &&
        !(old?.status === 'confirmed' && old.refunds?.length && !globalThis.ABCDaily.needsResultRefresh(old, Date.now()))) {
      pendingDetails.push(row);
    }
  }
  let warning = Object.keys(updates).length ? await save(date, { results: updates }) : '';
  render();
  const detailUpdates = {};
  if (pendingDetails.length) note('返還などの確認 ' + pendingDetails.length + 'R');
  await pool(pendingDetails, 6, async ({ venue, race }) => {
    try {
      const result = await api('result', { date, venue, race });
      if (result.date !== date || result.venue !== venue || result.race !== race ||
          !Number.isFinite(Date.parse(result.retrievedAt))) throw Error('結果の日付・場・Rが一致しません。');
      if (validResult(result)) {
        detailUpdates[raceKey(venue, race)] = result;
      } else if (result.status !== 'unconfirmed' || typeof result.reason !== 'string') {
        throw Error('公式結果を確認できません。');
      }
    } catch (error) {
      issues.push(raceName(venue, race) + '：' + error.message);
    }
  });
  if (Object.keys(detailUpdates).length) warning = await save(date, { results: detailUpdates }) || warning;
  const confirmed = rows.filter(row => day.results[raceKey(row.venue, row.race)]?.status === 'confirmed').length;
  const cancelled = rows.filter(row => day.results[raceKey(row.venue, row.race)]?.status === 'cancelled').length;
  note('照合済 ' + confirmed + 'R ／ 中止 ' + cancelled + 'R ／ 結果待ち・未確定 ' + (rows.length - confirmed - cancelled) + 'R' +
    (issues.length ? ' ／ 確認できなかった項目 ' + issues.length + '件' : '') + warning);
  setIssues(issues);
}

function checkPendingResults() {
  const date = dateInput.value;
  if (extractMode || $('abc-summary').hidden || loading || busy || checkedDates.has(date)) return;
  const pending = Object.entries(eligibleDay().entries).some(([key, row]) =>
    row.selection && !['confirmed', 'cancelled'].includes(day.results[key]?.status));
  if (pending) void run(reconcile);
}

async function run(action) {
  if (busy || loading || !dateInput.reportValidity() || !datePattern.test(dateInput.value)) return;
  busy = true;
  readId++;
  setIssues([]);
  render();
  try {
    await action(dateInput.value);
  } catch (error) {
    note(error.message || '処理を完了できませんでした。');
  } finally {
    busy = false;
    render();
    if (refreshAfterAction) {
      refreshAfterAction = false;
      void loadDate(true);
    }
  }
}

const requested = new URL(location.href).searchParams.get('date');
dateInput.value = datePattern.test(requested) ? requested : today();
if (!dateInput.value) dateInput.value = today();
dateInput.addEventListener('change', () => loadDate());
if (yodLayout) {
  const buttons = [...$('abc-date-shortcuts').querySelectorAll('button')];
  const dateFor = offset => {
    const date = new Date(today() + 'T00:00:00Z');
    date.setUTCDate(date.getUTCDate() + offset);
    return date.toISOString().slice(0, 10);
  };
  const refreshDateShortcuts = () => {
    for (const button of buttons) {
      const offset = Number(button.dataset.offset);
      const date = dateFor(offset);
      const shortDate = date.slice(5).split('-').map(Number).join('/');
      button.textContent = (offset ? '翌日' : '当日') + '（' + shortDate + '）';
      button.setAttribute('aria-pressed', String(dateInput.value === date));
    }
  };
  for (const button of buttons) {
    button.addEventListener('click', () => {
      dateInput.value = dateFor(Number(button.dataset.offset));
      dateInput.dispatchEvent(new Event('change', { bubbles: true }));
    });
  }
  dateInput.addEventListener('change', refreshDateShortcuts);
  refreshDateShortcuts();
}
$('abc-group').addEventListener('change', render);
$('abc-color').addEventListener('change', render);
$('abc-extract')?.addEventListener('click', () => run(extract));
$('abc-reconcile').addEventListener('click', () => run(reconcile));
channel?.addEventListener('message', event => {
  if (!busy && event.data === dateInput.value) void loadDate(true);
});
window.addEventListener('message', event => {
  if (event.source !== window.parent || event.origin !== 'https://boatrace-abc-app.pages.dev' ||
      event.data?.type !== 'ABC_DAILY_SYNC_V1' || event.data.date !== dateInput.value) return;
  if (busy) refreshAfterAction = true;
  else void loadDate(true);
});
window.addEventListener('focus', () => { if (!busy) void loadDate(true); });
void loadDate();
