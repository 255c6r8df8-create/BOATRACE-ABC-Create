const childOrigin = 'https://boatrace-abc-create.255c6r8df8.workers.dev';
const type = 'ABC_DISPLAY_VENUES_HOST_V1';
const key = 'BOAT_LAB_DISPLAY_VENUES_V1';
const valid = venues => Array.isArray(venues) && venues.length <= 24 &&
  venues.every(venue => typeof venue === 'string' && /^(?:0[1-9]|1\d|2[0-4])$/.test(venue));
const frames = () => ['creator-frame', 'results-frame']
  .map(id => document.getElementById(id)?.contentWindow).filter(Boolean);
let state = { revision: 0, venues: null };

function restore() {
  const saved = JSON.parse(localStorage.getItem(key));
  if (valid(saved?.venues) && Number.isSafeInteger(saved.revision) && saved.revision >= state.revision) state = saved;
}

window.addEventListener('message', event => {
  const message = event.data;
  if (event.origin !== childOrigin || !frames().includes(event.source) || message?.type !== type) return;
  const reading = message.action === 'read';
  const writer = document.getElementById('creator-frame')?.contentWindow;
  if (!reading && (event.source !== writer || !['write', 'seed'].includes(message.action) || !valid(message.venues))) return;
  try {
    restore();
    if (!reading && (message.action === 'write' || state.venues === null)) {
      const next = { revision: state.revision + 1, venues: [...new Set(message.venues)] };
      localStorage.setItem(key, JSON.stringify(next));
      state = next;
    }
  } catch {
    event.source.postMessage({ type, requestId: message.requestId, unavailable: true }, childOrigin);
    return;
  }
  for (const frame of reading ? [event.source] : frames()) {
    frame.postMessage({ type, ...state, requestId: frame === event.source ? message.requestId : null }, childOrigin);
  }
});

window.addEventListener('storage', event => {
  if (event.key !== key) return;
  try {
    restore();
    for (const frame of frames()) frame.postMessage({ type, ...state }, childOrigin);
  } catch {}
});
