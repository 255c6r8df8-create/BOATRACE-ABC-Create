const host = 'https://boatrace-abc-app.pages.dev';
const type = 'ABC_RECOMMENDATIONS_V1';
const datePattern = /^20\d\d-\d\d-\d\d$/;

function request(action, data) {
  return new Promise((resolve, reject) => {
    const id = crypto.randomUUID();
    const timer = setTimeout(() => {
      window.removeEventListener('message', receive);
      reject(new Error('おすすめと接続できませんでした。'));
    }, 3500);
    function receive(event) {
      const reply = event.data;
      if (event.origin !== host || event.source !== window.parent || reply?.type !== type || reply.id !== id) return;
      clearTimeout(timer);
      window.removeEventListener('message', receive);
      if (reply.ok) resolve(reply.keys);
      else reject(new Error('おすすめに保存できませんでした。'));
    }
    window.addEventListener('message', receive);
    window.parent.postMessage({ ...data, action, type, id }, host);
  });
}

export function createRecommendations(render, status) {
  const dates = new Map();
  const loading = new Set();
  const writing = new Set();

  function load(date, refresh = false) {
    if (!datePattern.test(date) || (!refresh && dates.has(date)) || loading.has(date)) return;
    loading.add(date);
    void request('read', { date }).then(keys => {
      dates.set(date, new Set(keys));
      status.textContent = '';
      render();
    }).catch(error => {
      status.textContent = error.message;
    }).finally(() => loading.delete(date));
  }

  function cell(date, key, name) {
    const input = document.createElement('input');
    const id = date + '|' + key;
    input.type = 'checkbox';
    input.dataset.recommendation = id;
    input.setAttribute('aria-label', name + 'をおすすめに表示');
    input.checked = dates.get(date)?.has(key) ?? false;
    input.disabled = !dates.has(date) || writing.has(id);
    input.addEventListener('change', async () => {
      writing.add(id);
      input.disabled = true;
      const checked = input.checked;
      try {
        await request('set', { date, key, checked });
        if (checked) dates.get(date).add(key);
        else dates.get(date).delete(key);
        status.textContent = '';
      } catch (error) {
        status.textContent = error.message;
      } finally {
        writing.delete(id);
        for (const current of document.querySelectorAll('#abc-races input[data-recommendation]')) {
          if (current.dataset.recommendation !== id) continue;
          current.checked = dates.get(date).has(key);
          current.disabled = false;
        }
      }
    });
    return { className: 'abc-recommendation-cell', content: [input] };
  }

  return { load, cell };
}
