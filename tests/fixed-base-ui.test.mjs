import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';

class Element {
  constructor(tag) { this.tag=tag; this.children=[]; this.dataset={}; this.textContent=''; }
  append(...children) { this.children.push(...children); }
  before(node) { panel=node; }
  replaceChildren() { this.children=[]; }
  setAttribute() {}
  focus() {}
  scrollIntoView() { this.scrolled=true; }
}
function find(node,predicate) {
  if(predicate(node))return node;
  for(const child of node.children){const match=find(child,predicate);if(match)return match;}
}
let panel;
const elements={'list-host':new Element('div'),intake:new Element('div')};
const date='2026-11-26';
elements.date={value:date};
const now=Date.parse(date+'T08:00:00+09:00');
const races=[1,2].map(race_number=>({venue:'宮島',race_number,deadline:'12:30',race_date:date}));
const registration=['3072','2878','3024','3054','3081','2538'];
const day={date,input:{race_date:date,races},members:Object.fromEntries(races.map(r=>['宮島|'+r.race_number,
  registration.map(registration_number=>({registration_number}))]))};
const profiles=races.map((race,index)=>({schema:1,date,venue:'17',race:race.race_number,
  retrievedAt:new Date(now).toISOString(),source:'https://www.boatrace.jp/owpc/pc/race/racelist?rno='+race.race_number+'&jcd=17&hd=20261126',
  boats:(index?[60,36,52,12,44,20]:[20.01,60,54,50,40,30]).map((nationalTwo,i)=>({lane:i+1,
    registration:registration[i],name:'選手'+i,grade:'B1',nationalTwo:String(nationalTwo),nationalWin:'5.00',averageST:'0.18'}))}));
const requested=[];
let failSecond=true;
let stored=[];
function request(result){
  const query={result};
  queueMicrotask(()=>query.onsuccess());
  return query;
}
const mirrored=[];
let hostRecords=[];
const backupStorage=new Map();
const database={
  close(){},
  transaction(){
    const tx={};
    const store={
      index:()=>({getAll(){
        const query=request([...stored]);
        queueMicrotask(()=>tx.oncomplete?.());
        return query;
      }}),
      add(record){stored.push(record);}
    };
    tx.objectStore=()=>store;
    return tx;
  }
};
const env={URL,URLSearchParams,Date:class extends Date { static now(){return now;} },
  document:{createElement:tag=>new Element(tag),querySelector:()=>null,
    getElementById:id=>elements[id]||(panel&&find(panel,node=>node.id===id))},
  ABCFixedBaseHost:{async read(){return {ok:true,records:hostRecords};},async save(record){mirrored.push(record);return {ok:true};}},
  localStorage:{setItem:(key,value)=>backupStorage.set(key,value),getItem:key=>backupStorage.get(key)??null},
  ABC_PDF_PROFILE:{supported:()=>({'17':'宮島'})},
  indexedDB:{open:()=>request(database)},
  fetch:async path=>{
    const url=new URL(path,'https://example.org');
    assert.equal(url.pathname,'/api/sns-entry');
    assert.equal(url.searchParams.get('date'),date);
    assert.equal(url.searchParams.get('venue'),'17');
    const races=url.searchParams.get('races');
    if(!races){return {ok:true,json:async()=>profiles[Number(url.searchParams.get('race'))-1]};}
    requested.push(races);
    return {ok:true,json:async()=>({date,venue:'17',entries:races.split(',').map(number=>
      number==='2'&&failSecond?{race:2,error:'一時的に取得できません'}:profiles[Number(number)-1])})};
  }
};
vm.createContext(env);
const html=readFileSync('public/creator/legacy-index.html','utf8');
assert.match(html,/新規一覧｜A8点（2条件・3条件）・B6点/);
const scripts=[...html.matchAll(/<script src="([^"?]+)(?:\?[^" ]*)?" defer><\/script>/g)].map(match=>match[1]);
const flow=scripts.filter(path=>['vendor/candidate-engine.js','fixed-base.js','fixed-base-b6.js','fixed-base-model.js','fixed-base-ui.js'].includes(path));
assert.deepEqual(flow,['vendor/candidate-engine.js','fixed-base.js','fixed-base-b6.js','fixed-base-model.js','fixed-base-ui.js']);
for(const file of flow)vm.runInContext(readFileSync('public/creator/'+file,'utf8'),env);
let activeDay=day;
const view=env.ABCFixedBaseView.create({getDay:()=>activeDay,getShownRecord:()=>null,
  restore(){if(activeDay)throw Error('作成中の未保存入力があります');activeDay=day;},refresh:()=>view.render()});
view.render();
await new Promise(resolve=>setImmediate(resolve));
const selectCondition=value=>{
  const select=env.document.getElementById('fixed-a8-conditions');
  assert.equal(select.disabled,false);
  select.value=String(value);
  select.onchange();
};
const group=name=>find(panel,node=>node.dataset.fixedGroup===name);
const textOf=node=>node.textContent+' '+node.children.map(textOf).join(' ');
selectCondition(2);
const loadAll=()=>find(panel,node=>node.textContent==='全レースの判定データを自動取得').onclick();
await loadAll();
assert.deepEqual(requested,['1,2']);
assert.match(textOf(group('A')),/宮島1R.*8点/);
assert.match(textOf(group('B')),/B一覧\s+1R.*宮島1R.*6点/);
assert.match(env.document.getElementById('fixed-status').textContent,/未取得 宮島\|2/);
failSecond=false;
await loadAll();
assert.deepEqual(requested,['1,2','2'],'Only the unsuccessful race should be requested again');
assert.match(textOf(group('A')),/宮島1R.*8点/);
assert.match(textOf(group('B')),/B一覧\s+2R.*宮島1R.*6点.*宮島2R.*6点/);
selectCondition(3);
assert.match(textOf(group('A')),/A一覧\s+0R/);
assert.match(textOf(group('B')),/B一覧\s+2R.*宮島1R.*6点.*宮島2R.*6点/);
assert.deepEqual(requested,['1,2','2'],'Switching A conditions uses the original pre-race data');
selectCondition(2);
assert.match(textOf(group('A')),/宮島1R.*8点/);

const priorModel=env.ABCFixedBaseModel;
const priorInputs=Object.fromEntries(profiles.map(profile=>['宮島|'+profile.race,{official:profile}]));
stored=[priorModel.createSnapshot(day,priorInputs,null,now,{a8Conditions:2})];
view.reset();
view.render();
await new Promise(resolve=>setImmediate(resolve));
assert.match(textOf(group('B')),/B一覧\s+1R.*宮島2R.*6点/);
await find(panel,node=>node.textContent==='締切前を新しいB条件で再抽出').onclick();
assert.match(textOf(group('B')),/B一覧\s+2R.*宮島1R.*6点.*宮島2R.*6点/);
assert.equal(stored.length,1,'Preparing the new B list does not write a saved version');
const original=JSON.stringify(stored[0]);
await find(panel,node=>node.textContent==='固定ベースの入力・買い目を保存').onclick();
assert.equal(stored.length,2);
assert.equal(JSON.stringify(stored[0]),original);
assert.equal(stored[1].revision,2);
assert.equal(priorModel.verifySnapshot(stored[1]).model.counts.B,2);
assert.equal(mirrored[0],stored[1]);
assert.equal(priorModel.readBackup().revision,2);
assert.match(env.document.getElementById('fixed-status').textContent,/アプリ本体にも保存しました/);
const openSaved=find(elements.intake,node=>node.textContent==='保存済み固定ベースを開く');
await openSaved.onclick();
assert.equal(panel.scrolled,true);
assert.match(env.document.getElementById('fixed-status').textContent,/保存版2から開いている一覧/);
assert.equal(stored.length,2);
const originalSnapshot=stored[0];
stored=[];
activeDay=null;
view.reset();
await openSaved.onclick();
assert.match(elements.intake.children.at(-1).textContent,/保存済み固定ベースがありません/);
hostRecords=[originalSnapshot];
await openSaved.onclick();
assert.equal(elements.intake.children.at(-1).hidden,true);
assert.match(env.document.getElementById('fixed-status').textContent,/保存版1を開きました/);
await find(panel,node=>node.textContent==='締切前を新しいB条件で再抽出').onclick();
await find(panel,node=>node.textContent==='固定ベースの入力・買い目を保存').onclick();
assert.equal(stored[0].revision,2);
assert.equal(stored[0].model.counts.B,2);
assert.equal(JSON.stringify(hostRecords[0]),original);

stored=[{date,revision:1}];
view.reset();
view.render();
await new Promise(resolve=>setImmediate(resolve));
assert.match(env.document.getElementById('fixed-status').textContent,/保存済み固定ベースを読み取れません/);
assert.equal(find(panel,node=>node.textContent==='全レースの判定データを自動取得').disabled,true);
