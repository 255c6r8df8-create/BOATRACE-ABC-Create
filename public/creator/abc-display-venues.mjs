const storageKey = 'BOATRACE_ABC_DISPLAY_VENUES_V1';
const venueCode = /^(?:0[1-9]|1\d|2[0-4])$/;
const valid = venues => Array.isArray(venues) && venues.length <= 24 &&
  venues.every(venue => typeof venue === 'string' && venueCode.test(venue));
const checked = inputs => Array.from(inputs).filter(input => input.checked).map(input => input.value);

function creatorSelection() {
  if (window.parent === window) return null;
  const frames = window.parent.frames;
  for (let index = 0; index < frames.length; index++) {
    try {
      const selector = frames[index].document.querySelector('body[data-mode="extract"] #abc-venues');
      if (selector?.childElementCount) return checked(selector.querySelectorAll('input'));
    } catch {}
  }
  return null;
}

export function bindDisplayVenues(container, render) {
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
  };
}
