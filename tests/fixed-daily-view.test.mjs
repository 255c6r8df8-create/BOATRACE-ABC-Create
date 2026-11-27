import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';
class Element{constructor(tag){this.tag=tag;this.children=[];this.dataset={};this.value='';this._text='';}set textContent(s){this._text=String(s);this.children=[];}get textContent(){return this._text+this.children.map(c=>c.textContent).join(' ');}append(...children){this.children.push(...children);}replaceChildren(...children){this._text='';this.children=children;}cloneNode(){const e=new Element(this.tag);e._text=this._text;e.dataset={...this.dataset};e.children=this.children.map(c=>c.cloneNode(true));return e;}click(){}}
const ids=Object.fromEntries(['fixed-saved-date','fixed-update-results','fixed-download','fixed-reload','fixed-daily-status','fixed-daily-lists','fixed-actual-summary','fixed-category-stats','fixed-race-count','fixed-group','fixed-import','fixed-import-file','fixed-import-other','fixed-readable-date'].map(x=>[x,new Element('div')]));
const date='2026-11-13',rows=[['K','蒲郡',2,'15:49'],['A','戸田',1,'10:45'],['E','戸田',1,'10:45'],['K','平和島',9,'14:33']].map(([group,venue,race_number,deadline])=>({key:venue+'|'+race_number,group,record:{venue,race_number,deadline},patterns:['test'],axis:1,points:4,forms:['1-34-25'],tickets:['1-3-2','1-3-5','1-4-2','1-4-5']}));const snapshot={date,revision:3,input:{races:rows.map(r=>r.record)},model:{rows,held:[]}};const immutable=JSON.stringify(snapshot);ids['fixed-saved-date'].value=date;
function request(result){const q={result};queueMicrotask(()=>q.onsuccess?.());return q;}let stored=[snapshot];const db={close(){},transaction(){const tx={objectStore(){return {getAll(){const q=request([...stored]);setTimeout(()=>tx.oncomplete?.(),0);return q;},add(r){assert.ok(!stored.some(x=>x.id===r.id));stored.push(r);}};}};return tx;}};
const env={URL,queueMicrotask,setTimeout,clearTimeout,Intl,console,document:{getElementById:id=>ids[id],createElement:tag=>new Element(tag)},location:{href:'https://example.org/creator/fixed-daily.html'},localStorage:{getItem:()=>null},indexedDB:{open(){return request(db);}},ABCFixedBaseModel:{currentModel:s=>s.model,verifySnapshot(s){assert.equal(s,snapshot);}},Blob};env.globalThis=env;vm.createContext(env);for(const f of ['daily.js','fixed-daily-layout.js','fixed-base-results.js'])vm.runInContext(fs.readFileSync('public/creator/'+f,'utf8'),env);await new Promise(r=>setTimeout(r,10));
assert.match(ids['fixed-race-count'].textContent,/3R/);const table=ids['fixed-daily-lists'].children[0].children[0],tbody=table.children[1];assert.equal(table.tag,'table');assert.equal(tbody.children.length,4);assert.deepEqual(tbody.children.map(r=>r.dataset.raceKey),['戸田|1','戸田|1','平和島|9','蒲郡|2']);assert.ok(tbody.children.every(r=>r.children[3].textContent.includes('1-34-25')));const totals=ids['fixed-category-stats'].textContent;assert.ok(totals.includes('的中率')&&totals.includes('回収率')&&totals.includes('返還'));assert.ok(!totals.includes('NaN'));assert.ok(!ids['fixed-actual-summary'].textContent.includes('NaN'));assert.equal(JSON.stringify(snapshot),immutable);
ids['fixed-group'].value='K';ids['fixed-group'].onchange();assert.equal(ids['fixed-daily-lists'].children[0].children[0].children[1].children.length,2);assert.equal(JSON.stringify(snapshot),immutable);console.log('Daily DOM: chronological compact tables, visible bets, separate category and actual financial tables, group filtering, immutable snapshots OK');

ids['fixed-group'].value='__grouped';ids['fixed-group'].onchange();const sections=ids['fixed-daily-lists'].children;assert.equal(sections.length,6);assert.equal(sections.map(s=>s.dataset.dailyCategory).join(''),'ABCDEK');const asection=sections[0];assert.ok(asection.textContent.includes('A一覧'));assert.ok(!asection.textContent.includes('的中率'));assert.ok(ids['fixed-category-stats'].textContent.includes('的中率'));assert.equal(asection.children[1].children[0].children[0].children.map(c=>c.textContent).includes('分類'),false);assert.ok(sections[5].textContent.includes('1-34-25'));assert.equal(JSON.stringify(snapshot),immutable);console.log('A/B/C/D/E/K lists precede separate totals, with complete visible bets');

assert.ok(!ids['fixed-category-stats'].textContent.includes('B-K-002'));assert.ok(!ids['fixed-category-stats'].textContent.includes('B-K-003'));const html=fs.readFileSync('public/creator/legacy-fixed-daily.html','utf8');assert.ok(html.indexOf('id="fixed-daily-lists"')<html.indexOf('id="category-totals"'));assert.ok(html.indexOf('id="category-totals"')<html.indexOf('id="actual-totals"'));assert.ok(sections.every(section=>!section.textContent.includes('回収率')));
rows.push({...rows[0],patterns:['B-K-002'],forms:['1-25-34'],tickets:['1-2-3','1-2-4','1-5-3','1-5-4']});ids['fixed-group'].onchange();assert.ok(!ids['fixed-category-stats'].textContent.includes('B-K-002'));assert.ok(ids['fixed-category-stats'].textContent.includes('1-25-34'));assert.ok(!ids['fixed-category-stats'].textContent.includes('NaN'));assert.equal(ids['fixed-category-stats'].children.length,6);rows.pop();assert.equal(JSON.stringify(snapshot),immutable);

ids['fixed-import-file'].files=[{name:'bad.json',size:7,text:async()=>'{broken'}];await ids['fixed-import-file'].onchange();assert.ok(ids['fixed-daily-status'].textContent.includes('復元停止'));assert.equal(JSON.stringify(snapshot),immutable);

env.ABCFixedBaseModel.verifySnapshot=s=>{assert.ok(s.date&&s.input?.races&&s.model);return s;};env.ABCFixedBaseModel.writeBackup=()=>({ok:true});env.ABCFixedBaseModel.readBackup=()=>null;
const imported=JSON.parse(JSON.stringify(snapshot));imported.date='2026-11-14';ids['fixed-import-file'].files=[{name:'saved.json',size:1000,text:async()=>JSON.stringify(imported)}];await ids['fixed-import-file'].onchange();assert.equal(stored.length,2);assert.equal(ids['fixed-saved-date'].value,'2026-11-14');assert.ok(ids['fixed-daily-status'].textContent.includes('原本 4Rを復元'));assert.equal(JSON.stringify(snapshot),immutable);
await ids['fixed-import-file'].onchange();assert.equal(stored.length,2,'Repeated imports do not overwrite or duplicate the same saved input');
stored=[];await ids['fixed-reload'].onclick();assert.equal(ids['fixed-saved-date'].value,'');assert.ok(ids['fixed-daily-status'].textContent.includes('0件'));env.ABCFixedBaseModel.readBackup=()=>snapshot;await ids['fixed-reload'].onclick();assert.equal(ids['fixed-saved-date'].value,date);assert.equal(ids['fixed-race-count'].textContent,'3R');console.log('Empty storage state, explicit initial date, backup fallback, import persistence and duplicate-import prevention OK');

assert.equal(ids['fixed-readable-date'].textContent,'2026年11月13日');assert.equal(ids['fixed-import'].hidden,true);assert.equal(ids['fixed-import-other'].disabled,false);console.log('Full Japanese date is displayed separately and recovery input stays hidden after restoring');

// A damaged record must not prevent intact saved days from being displayed.
stored=[snapshot,{bad:true}];env.ABCFixedBaseModel.verifySnapshot=s=>{if(s.bad)throw Error('damaged');return s;};env.ABCFixedBaseModel.readBackup=()=>null;await ids['fixed-reload'].onclick();assert.equal(ids['fixed-saved-date'].value,date);assert.equal(ids['fixed-race-count'].textContent,'3R');assert.match(ids['fixed-daily-status'].textContent,/1件の読取を保留/);assert.equal(stored.length,2,'Unreadable originals are never deleted');
// When IndexedDB fails, a verified independent backup is still available.
const open=env.indexedDB.open;env.indexedDB.open=()=>{const q={error:Error('storage unavailable')};queueMicrotask(()=>q.onerror?.());return q;};env.ABCFixedBaseModel.readBackup=()=>snapshot;await ids['fixed-reload'].onclick();assert.equal(ids['fixed-saved-date'].value,date);assert.equal(ids['fixed-race-count'].textContent,'3R');assert.match(ids['fixed-daily-status'].textContent,/予備保存から表示/);env.indexedDB.open=open;
console.log('Intact days survive a damaged record; IndexedDB read failure falls back to independent backup without deleting originals');

env.URLSearchParams=URLSearchParams;
env.AbortSignal=AbortSignal;
for(const race_number of [3,4,5,6,7]){
 const item={...rows[0],key:'蒲郡|'+race_number,record:{...rows[0].record,race_number}};
 rows.push(item);
}
const pending=new Map();
let requested=0,maxPending=0;
env.fetch=(url,options)=>new Promise(resolve=>{
 assert.ok(options.signal instanceof AbortSignal);
 const query=new URL(url,env.location.href).searchParams;
 const venue=query.get('venue'),race=Number(query.get('race')),key=venue+'|'+race;
 assert.ok(!pending.has(key),'Request each race once even when in several categories');
 const result={date,venue,race,source:'https://www.boatrace.jp/owpc/pc/race/raceresult?rno='+race+'&jcd='+venue+'&hd=20261113',retrievedAt:'2026-11-13T12:00:00Z',status:'confirmed',order:[1,3,2],payout:1230,refunds:[]};
 pending.set(key,(patch={},ok=true)=>{
  pending.delete(key);
  resolve({ok,json:async()=>({...result,...patch})});
 });
 requested++;
 maxPending=Math.max(maxPending,pending.size);
});
const tick=()=>new Promise(resolve=>setTimeout(resolve,0));
const matching=ids['fixed-update-results'].onclick();
assert.equal(requested,6);
assert.equal(ids['fixed-update-results'].disabled,true);
assert.match(ids['fixed-daily-status'].textContent,/0 \/ 8R/);
const slow='07|2';
pending.get('02|1')();
await tick();
assert.equal(requested,7,'A completed request frees a slot while the first race is still waiting');
await new Promise(resolve=>setTimeout(resolve,170));
assert.match(ids['fixed-daily-lists'].textContent,/1-3-2/,'A confirmed result is displayed before the remaining races finish');
assert.ok(pending.has(slow));
pending.get('04|9')({status:'unconfirmed',reason:'結果待ち'});
await tick();
assert.equal(requested,8);
assert.match(ids['fixed-daily-status'].textContent,/2 \/ 8R/,'Unconfirmed results count toward progress');
pending.get('07|3')({error:'取得失敗'},false);
for(const complete of pending.values())complete();
await matching;
assert.match(ids['fixed-daily-status'].textContent,/確定結果 6R ／結果待ち・未確定 1R ／取得失敗 1R/);
assert.equal(ids['fixed-update-results'].disabled,false);
assert.equal(maxPending,6);
assert.equal(JSON.stringify(snapshot).includes('1230'),false,'Official results do not overwrite saved originals');
console.log('Result matching limits concurrency, advances past a slow request, renders progressively, and reports missing results');
