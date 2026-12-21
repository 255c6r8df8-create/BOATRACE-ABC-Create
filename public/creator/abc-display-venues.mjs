const storageKey = 'BOATRACE_ABC_DISPLAY_VENUES_V1';
const venueCode = /^(?:0[1-9]|1\d|2[0-4])$/;
const valid = venues => Array.isArray(venues) && venues.length <= 24 &&
  venues.every(venue => typeof venue === 'string' && venueCode.test(venue));
const checked = inputs => Array.from(inputs).filter(input => input.checked).map(input => input.value);
const hostOrigin = 'https://boatrace-abc-app.pages.dev';
const hostType = 'ABC_DISPLAY_VENUES_HOST_V1';

function bindHostedVenues(container, render) {
  const inputs = Array.from(container?.querySelectorAll('input') ?? []);
  let selected = null;
  let revision = -1;
  let waitingForSave;
  let notice = '表示場の指定を確認中…';
  let legacy;
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (valid(saved)) legacy = saved;
  } catch {}
  for (const input of inputs) input.disabled = true;

  const send = (action, venues, requestId) =>
    window.parent.postMessage({ type: hostType, action, venues, requestId }, hostOrigin);
  function save(action, venues) {
    waitingForSave = crypto.randomUUID();
    send(action, venues, waitingForSave);
  }

  window.addEventListener('message', event => {
    const message = event.data;
    if (event.source !== window.parent || event.origin !== hostOrigin || message?.type !== hostType) return;
    if (waitingForSave && message.requestId !== waitingForSave) return;
    if (message.unavailable) {
      waitingForSave = undefined;
      notice = '表示場の指定をアプリ本体に保存または読み込みできませんでした。';
      render();
      return;
    }
    if (!Number.isSafeInteger(message.revision) || message.revision < revision ||
        (message.venues !== null && !valid(message.venues))) return;
    if (message.revision === revision && selected && !waitingForSave && !notice) return;
    waitingForSave = undefined;
    revision = message.revision;
    selected = new Set(message.venues ?? legacy ?? []);
    notice = '';
    for (const input of inputs) {
      input.checked = selected.has(input.value);
      input.disabled = false;
    }
    if (message.venues === null && container && legacy) save('seed', legacy);
    render();
  });
  container?.addEventListener('change', () => {
    const venues = checked(inputs);
    selected = new Set(venues);
    save('write', venues);
    render();
  });
  send('read');
  // The iframe can load before its host's deferred script runs.
  setTimeout(() => { if (revision < 0) send('read'); }, 400);
  return {
    current() {
      const live = container ? null : creatorSelection();
      return live === null ? selected : new Set(live);
    },
    refreshFromCreator() {
      send('read');
      if (!container && creatorSelection() !== null) render();
    },
    status: () => notice,
  };
}

function creatorSelection() {
  if (window.parent === window) return null;
  const frames = window.parent.frames;
  for (let index = 0; index < frames.length; index++) {
    try {
      const selector = frames[index].document.querySelector('body[data-mode="extract"] #abc-venues');
      const inputs = Array.from(selector?.querySelectorAll('input') ?? []);
      if (inputs.some(input => !input.disabled)) return checked(inputs);
    } catch {}
  }
  return null;
}

export function bindDisplayVenues(container, render) {
  if (document.getElementById('abc-display-venues-status') && window.parent !== window &&
      new URL(location.href).searchParams.get('venue_filter_host') === '1') {
    return bindHostedVenues(container, render);
  }
  const inputs = Array.from(container?.querySelectorAll('input') ?? []);
  const selected = new Set();
  let readCreator = false;
  const replace = venues => {
    if (!valid(venues) || (venues.length === selected.size && venues.every(venue => selected.has(venue)))) return false;
    selected.clear();
    for (const venue of venues) selected.add(venue);
    return true;
  };
  try {
    replace(JSON.parse(localStorage.getItem(storageKey)));
  } catch {}
  for (const input of inputs) input.checked = selected.has(input.value);

  function refreshSelection(fallback) {
    if (container) return false;
    const live = creatorSelection();
    if (valid(live)) {
      readCreator = true;
      return replace(live);
    }
    return !readCreator && replace(fallback);
  }

  let channel;
  try { channel = new BroadcastChannel(storageKey); } catch {}
  channel?.addEventListener('message', event => {
    if (event.data === 'read' && container) channel.postMessage(checked(inputs));
    else if (refreshSelection(event.data)) render();
  });
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    try {
      if (refreshSelection(JSON.parse(event.newValue) ?? [])) render();
    } catch {}
  });
  container?.addEventListener('change', () => {
    const venues = checked(inputs);
    if (replace(venues)) render();
    try { localStorage.setItem(storageKey, JSON.stringify(venues)); } catch {}
    channel?.postMessage(venues);
  });
  if (!container) channel?.postMessage('read');

  return {
    current() {
      refreshSelection();
      return selected;
    },
    refreshFromCreator() {
      if (refreshSelection()) render();
    },
    status: () => '',
  };
}
