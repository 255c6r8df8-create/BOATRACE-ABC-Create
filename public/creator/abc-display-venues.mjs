const storageKey = 'BOATRACE_ABC_DISPLAY_VENUES_V1';
const venueCode = /^(?:0[1-9]|1\d|2[0-4])$/;
const valid = venues => Array.isArray(venues) && venues.length <= 24 &&
  venues.every(venue => typeof venue === 'string' && venueCode.test(venue));

export function bindDisplayVenues(container, render) {
  const inputs = Array.from(container?.querySelectorAll('input') ?? []);
  const selected = new Set();
  const reflect = () => {
    for (const input of inputs) input.checked = selected.has(input.value);
  };
  const apply = venues => {
    if (!valid(venues) || venues.length === selected.size && venues.every(venue => selected.has(venue))) return;
    selected.clear();
    for (const venue of venues) selected.add(venue);
    reflect();
    render();
  };
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey));
    if (valid(saved)) for (const venue of saved) selected.add(venue);
  } catch {}
  reflect();

  let channel;
  try { channel = new BroadcastChannel(storageKey); } catch {}
  channel?.addEventListener('message', event => {
    if (event.data === 'read' && container) channel.postMessage([...selected]);
    else apply(event.data);
  });
  window.addEventListener('storage', event => {
    if (event.key !== storageKey) return;
    try { apply(JSON.parse(event.newValue) ?? []); } catch {}
  });
  container?.addEventListener('change', () => {
    const venues = inputs.filter(input => input.checked).map(input => input.value);
    apply(venues);
    try { localStorage.setItem(storageKey, JSON.stringify(venues)); } catch {}
    channel?.postMessage(venues);
  });
  if (!container) channel?.postMessage('read');
  return selected;
}
