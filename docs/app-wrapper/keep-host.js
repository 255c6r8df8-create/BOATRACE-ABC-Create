(()=>{var _="https://boatrace-abc-results.pages.dev";function p(e){return!!e&&typeof e.id=="string"&&e.id.length>0&&e.id.length<150&&/^20\d{2}-\d{2}-\d{2}$/.test(e.date)&&typeof e.name=="string"&&e.name.length<1e3&&typeof e.html=="string"&&e.html.length>0&&e.html.length<=8e6&&typeof e.savedAt=="string"&&Number.isFinite(Date.parse(e.savedAt))}function S(e){return new Promise((s,c)=>{let t=e.open("BOAT_LAB_RESULTS_KEEP_V1",1);t.onupgradeneeded=()=>{t.result.createObjectStore("records",{keyPath:"id"}),t.result.createObjectStore("state",{keyPath:"key"})},t.onsuccess=()=>s(t.result),t.onerror=()=>c(t.error)})}function m(e,s,c=!0){return p(s)?new Promise((t,o)=>{let r=e.transaction(["records","state"],"readwrite");r.objectStore("records").put(s),c&&r.objectStore("state").put({key:"active",id:s.id}),r.oncomplete=()=>t(),r.onerror=()=>o(r.error),r.onabort=()=>o(r.error||Error("\u30A2\u30D7\u30EA\u672C\u4F53\u3078\u306E\u4FDD\u5B58\u304C\u4E2D\u65AD\u3055\u308C\u307E\u3057\u305F\u3002"))}):Promise.reject(Error("\u4FDD\u5B58\u5185\u5BB9\u304C\u4E0D\u6B63\u3067\u3059\u3002"))}function f(e,s){return new Promise((c,t)=>{let o=e.transaction(["records","state"],"readonly"),r=null;if(s){let a=o.objectStore("records").get(s);a.onsuccess=()=>{r=a.result||null}}let i=o.objectStore("state").get("active");i.onsuccess=()=>{if(s||!i.result)return;let a=o.objectStore("records").get(i.result.id);a.onsuccess=()=>{r=a.result||null}},o.oncomplete=()=>c(r),o.onerror=()=>t(o.error)})}function A(e){return new Promise((s,c)=>{let t=e.transaction("records","readonly"),o=[],r=t.objectStore("records").openCursor();r.onsuccess=()=>{let i=r.result;if(!i)return;let{id:a,date:u,name:n,savedAt:d}=i.value;o.push({id:a,date:u,name:n,savedAt:d}),i.continue()},t.oncomplete=()=>s(o),t.onerror=()=>c(t.error)})}function l({window:e,indexedDB:s,frames:c,origin:t=_}){let o=Promise.resolve(),r,i=()=>r??=S(s).catch(u=>{throw r=null,u}),a=u=>{if(u.origin!==t||!c().includes(u.source))return;let n=u.data;if(!n||!["ABC_RESULTS_KEEP_SAVE_V1","ABC_RESULTS_KEEP_READ_V1"].includes(n.type)||typeof n.requestId!="string")return;let d=E=>{try{u.source.postMessage({...E,requestId:n.requestId},t)}catch{}};o=o.catch(()=>{}).then(async()=>{try{let E=await i();n.type==="ABC_RESULTS_KEEP_SAVE_V1"?(await m(E,n.record,n.activate!==!1),d({type:"ABC_RESULTS_KEEP_SAVED_V1",ok:!0})):d({type:"ABC_RESULTS_KEEP_RESTORE_V1",ok:!0,record:await f(E,typeof n.id=="string"?n.id:void 0),history:await A(E)})}catch(E){d({type:n.type==="ABC_RESULTS_KEEP_SAVE_V1"?"ABC_RESULTS_KEEP_SAVED_V1":"ABC_RESULTS_KEEP_RESTORE_V1",ok:!1,error:E.message||"\u30A2\u30D7\u30EA\u672C\u4F53\u306E\u4FDD\u5B58\u9818\u57DF\u3092\u4F7F\u7528\u3067\u304D\u307E\u305B\u3093\u3002"})}})};return e.addEventListener("message",a),()=>e.removeEventListener("message",a)}l({window,indexedDB,frames:()=>["results-frame","creator-frame"].map(e=>document.getElementById(e)?.contentWindow).filter(Boolean)});})();

// Fixed-base snapshots are kept in the app's own origin, outside the embedded view.
(()=>{'use strict';const CHILD='https://boatrace-abc-create.255c6r8df8.workers.dev',TYPE='ABC_FIXED_BASE_HOST_V1';let sequence=Promise.resolve();
function valid(r){return r&&r.format==='BOATRACE_FIXED_BASE_SNAPSHOT_V1'&&r.ruleVersion==='FIXED_BASE_20261112'&&/^20\d\d-\d\d-\d\d$/.test(r.date)&&r.input?.race_date===r.date&&Array.isArray(r.input.races)&&r.input.races.length<=288&&r.model&&Number.isInteger(r.revision)&&r.revision>0&&Number.isFinite(Date.parse(r.savedAt))&&JSON.stringify(r).length<=12000000;}
function database(){return new Promise((resolve,reject)=>{const q=indexedDB.open('BOAT_LAB_FIXED_BASE_HOST_V1',1);q.onupgradeneeded=()=>q.result.createObjectStore('records',{keyPath:'hostKey'});q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
function all(db){return new Promise((resolve,reject)=>{const q=db.transaction('records').objectStore('records').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function save(db,record){if(!valid(record))throw Error('固定ベースの形式が不正です');const existing=await all(db),body=JSON.stringify(record);if(existing.some(x=>JSON.stringify(x.record)===body))return;const hostKey=record.date+'|'+Date.now()+'|'+Math.random().toString(36).slice(2);await new Promise((resolve,reject)=>{const tx=db.transaction('records','readwrite');tx.objectStore('records').add({hostKey,record});tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('本体保存が中断されました'));});const check=await all(db);if(!check.some(x=>x.hostKey===hostKey&&JSON.stringify(x.record)===body))throw Error('本体保存後の再読込を確認できません');}
window.addEventListener('message',e=>{if(e.origin!==CHILD||!['results-frame','creator-frame'].some(id=>document.getElementById(id)?.contentWindow===e.source))return;const m=e.data;if(m?.type!==TYPE||typeof m.requestId!=='string'||m.requestId.length>150||!['read','save'].includes(m.action))return;const reply=v=>e.source.postMessage({type:TYPE,requestId:m.requestId,...v},CHILD);sequence=sequence.catch(()=>{}).then(async()=>{let db;try{db=await database();if(m.action==='save'){await save(db,m.record);reply({ok:true});}else reply({ok:true,records:(await all(db)).map(x=>x.record)});}catch(error){reply({ok:false,error:error.message});}finally{db?.close();}});});})();

(() => {
  const origin = 'https://boatrace-abc-create.255c6r8df8.workers.dev';
  const type = 'ABC_DAILY_HOST_V1';

  function openDatabase() {
    return new Promise((resolve, reject) => {
      const request = indexedDB.open('BOAT_LAB_ABC_DAILY_V1', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('days');
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  }

  function accessDay(db, message) {
    return new Promise((resolve, reject) => {
      const writing = message.action === 'save';
      const transaction = db.transaction('days', writing ? 'readwrite' : 'readonly');
      const days = transaction.objectStore('days');
      const request = days.get(message.date);
      let reply;
      request.onsuccess = () => {
        const day = request.result ?? null;
        if (!writing || (day?.savedAt ?? null) !== message.expected) {
          reply = { day, conflict: writing };
          return;
        }
        days.put(message.day, message.date);
        reply = { day: message.day };
      };
      transaction.oncomplete = () => resolve(reply);
      transaction.onabort = () => reject(transaction.error || Error('アプリ本体への保存が中断されました。'));
    });
  }

  async function withDays(mode, operation) {
    const db = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = db.transaction('days', mode);
        let result;
        operation(transaction.objectStore('days'), value => { result = value; });
        transaction.oncomplete = () => resolve(result);
        transaction.onabort = () => reject(transaction.error || Error('記録の読み書きが中断されました。'));
      });
    } finally {
      db.close();
    }
  }

  const watched = new Map();
  window.abcDailySyncStorage = {
    watched,
    read(date) {
      return withDays('readonly', (days, done) => {
        const request = days.get(date);
        request.onsuccess = () => done(request.result ?? null);
      });
    },
    dates() {
      return withDays('readonly', (days, done) => {
        const request = days.getAllKeys();
        request.onsuccess = () => done(request.result.filter(date => typeof date === 'string' && /^20\d\d-\d\d-\d\d$/.test(date)));
      });
    },
    apply(date, incoming, merge) {
      return withDays('readwrite', (days, done) => {
        const request = days.get(date);
        request.onsuccess = () => {
          const local = request.result;
          const { entries, results, changed } = merge(local, incoming);
          if (changed) days.put({ entries, results, savedAt: Math.max(Date.now(), (local?.savedAt ?? 0) + 1) }, date);
          done(changed);
        };
      });
    },
  };

  function validDay(day, expected) {
    return day && Object.getPrototypeOf(day.entries ?? {}) === Object.prototype &&
      Object.getPrototypeOf(day.results ?? {}) === Object.prototype &&
      day.entries && day.results && Number.isSafeInteger(day.savedAt) &&
      day.savedAt > (expected ?? 0) && JSON.stringify(day).length <= 8_000_000;
  }

  window.addEventListener('message', async event => {
    if (event.origin !== origin ||
        !['creator-frame', 'results-frame'].some(id => document.getElementById(id)?.contentWindow === event.source)) return;
    const message = event.data;
    if (message?.type !== type || typeof message.requestId !== 'string' ||
        !/^20\d\d-\d\d-\d\d$/.test(message.date) || !['read', 'save'].includes(message.action)) return;
    const reply = payload => event.source.postMessage({ type, requestId: message.requestId, ...payload }, origin);
    let db;
    try {
      if (message.action === 'save' && !validDay(message.day, message.expected)) throw Error('保存形式が不正です。');
      watched.set(event.source, message.date);
      if (message.action === 'read') await window.abcDailySync?.prepare?.(message.date);
      db = await openDatabase();
      const result = await accessDay(db, message);
      window.abcDailySync?.watch(message.date, message.action === 'save' && !result.conflict);
      reply({ ok: true, ...result });
    } catch (error) {
      reply({ ok: false, error: error.message });
    } finally {
      db?.close();
    }
  });
})();
