const hostOrigin = 'https://boatrace-abc-app.pages.dev';
const protocol = 'ABC_RACE_CACHE_V1';
const params = new URL(location.href).searchParams;
const enabled = window.parent !== window && params.get('app_storage') === 'host-v1';
const readTimeout = params.get('race_cache') === '1' ? 2500 : 350;

export function readHostRaceCache(kind, date, venue) {
  if (!enabled) return Promise.resolve(null);
  return new Promise(resolve => {
    const requestId = crypto.randomUUID();
    const timer = setTimeout(() => finish(null), readTimeout);
    function finish(value) {
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      resolve(value);
    }
    function receive(event) {
      if (event.source !== window.parent || event.origin !== hostOrigin ||
          event.data?.type !== protocol || event.data.requestId !== requestId) return;
      finish(event.data.value ?? null);
    }
    window.addEventListener('message', receive);
    window.parent.postMessage({ type: protocol, action: 'read', requestId, kind, date, venue }, hostOrigin);
  });
}

export function writeHostRaceCache(kind, date, venue, value) {
  if (enabled) window.parent.postMessage({ type: protocol, action: 'write', kind, date, venue, value }, hostOrigin);
}
