import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

function loadModule(path,require,globals={}) {
  const module={exports:{}};
  const text=ts.transpileModule(readFileSync(path,'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022}}).outputText;
  vm.runInNewContext(text,{module,exports:module.exports,require,URL,URLSearchParams,Response,Error,...globals});
  return module.exports;
}
const official=loadModule('lib/boatrace.ts');
const attempts=[];
const caches={};
let active=0,peak=0;
let unpublishedFinal=false;
const route=loadModule('app/api/sns-entry/route.ts',id=>id.endsWith('boatrace')?{
  ...official,
  async fetchOfficialHtml(source){
    attempts.push(source);
    peak=Math.max(peak,++active);
    await new Promise(resolve=>setImmediate(resolve));
    active--;
    if(new URL(source).searchParams.get('rno')==='2')throw Error('temporary upstream error');
    return source;
  }
}:{
  entryDeadline:()=>null,
  entryRaceStage:source=>({'1':'準優勝戦','12':'優勝戦'})[new URL(source).searchParams.get('rno')]??null,
  verifyEntryIdentity:()=>{},
  parseEntry(source,stamp,venue,race){
    if(unpublishedFinal&&race===12)throw Error('出走表は未掲載');
    return [{source,stamp,venue,race,lane:1,nationalTwo:'42.11',grade:'A2'}];
  },
},{caches});
const get=query=>route.GET(new Request('https://example.org/api/sns-entry?date=2026-11-26&venue=17&'+query));
const batch=await get('races=1,2,3,4,5,6,7,8,9,10,11,12');
assert.equal(batch.status,200);
const body=await batch.json();
assert.equal(body.date,'2026-11-26');
assert.equal(body.venue,'17');
assert.deepEqual(body.entries.map(entry=>entry.race),Array.from({length:12},(_,i)=>i+1));
assert.equal(body.entries[1].error,'temporary upstream error');
assert.equal(body.entries[2].boats[0].race,3);
assert.equal(peak,4);
assert.equal(attempts.length,12);
for(const input of ['races=2,2','races=13','race=1&races=2','races=1&races=2','races=']){
  assert.equal((await get(input)).status,400);
}
assert.equal(attempts.length,12);
const single=await get('race=1');
assert.equal(single.status,200);
const entry=await single.json();
assert.equal(entry.schema,1);
assert.equal(entry.race,1);
assert.equal(entry.source,body.entries[0].source);
assert.equal((await get('race=2')).status,422);

const responses=new Map();
caches.default={
  async match(key){return responses.get(key)?.clone();},
  async put(key,response){responses.set(key,response.clone());},
};
const before=attempts.length;
assert.equal((await get('races=1,2&view=abc')).status,200);
const cached=await (await get('race=1')).json();
assert.equal(cached.boats[0].source,entry.source);
assert.equal(attempts.length,before+2);
await get('race=2');
assert.equal(attempts.length,before+3);

// Shared verified rosters survive a request from a different network cache.
const sharedRows = new Map();
const shared = {
  async read(date, venue) { return sharedRows.get(date + venue) ?? []; },
  async write(date, venue, entries) {
    const previous = await this.read(date, venue);
    sharedRows.set(date + venue, [...new Map([...previous, ...entries].map(entry => [entry.race, entry])).values()]);
  },
};
const req = query => new Request('https://example.org/api/sns-entry?date=2026-11-26&venue=17&' + query);
responses.clear();
const coldStart = attempts.length;
const phone = await (await route.rosterResponse(req('races=1,3'), shared)).json();
assert.equal(attempts.length, coldStart + 2);
responses.clear();
const pc = await (await route.rosterResponse(req('races=1,3&view=cached'), shared)).json();
assert.deepEqual(pc.entries, phone.entries);
assert.equal(attempts.length, coldStart + 2);
const extracted = await (await route.rosterResponse(req('races=1,3&view=abc'), shared)).json();
assert.deepEqual(extracted.entries.map(entry=>entry.boats[0]), [
  {lane:1,nationalTwo:'42.11',grade:'A2'}, {lane:1,nationalTwo:'42.11',grade:'A2'},
]);
assert.equal(attempts.length, coldStart + 2);

const legacy = { ...phone.entries[0] };
delete legacy.stage;
sharedRows.set('2026-11-2617', [legacy, phone.entries[1]]);
const beforeCards = attempts.length;
const cards = await (await route.rosterResponse(req('races=1,3&view=cards'), shared)).json();
assert.deepEqual(cards.entries.map(entry => entry.stage), ['準優勝戦', null]);
assert.equal(attempts.length, beforeCards + 1);
await route.rosterResponse(req('races=1,3&view=cards'), shared);
assert.equal(attempts.length, beforeCards + 1);
unpublishedFinal = true;
const final = await (await route.rosterResponse(req('races=12&view=cards'), shared)).json();
assert.equal(final.entries[0].stage, '優勝戦');
assert.equal(final.entries[0].error, '出走表は未掲載');
assert.equal((await shared.read('2026-11-26','17')).some(entry=>entry.race===12), false);

const { entryRaceStage, parseEntry } = loadModule('lib/sns-entry.ts');
const stageHeading = title => `<h3 class="title16_titleDetail__add2020">${title}　1800m</h3>`;
assert.equal(entryRaceStage(stageHeading('準優勝戦')), '準優勝戦');
assert.equal(entryRaceStage(stageHeading('優勝戦')), '優勝戦');
assert.equal(entryRaceStage(stageHeading('準優勝戦進出戦')), null);
assert.equal(entryRaceStage('<p>優勝戦</p>' + stageHeading('一般戦')), null);
const roster = `<title>出走表</title><a href="/owpc/pc/race/racelist?rno=1&jcd=17&hd=20261126">1R</a>
<table><tr><th>登録番号</th><th>平均ST</th><th>全国</th><th>モーター</th></tr>${
  Array.from({ length: 6 }, (_, i) => {
    const registration = 4001 + i;
    return `<tbody><tr><td>${i+1}</td><td></td><td>${registration} / A1 <a href="/owpc/pc/data/racersearch/profile?toban=${registration}">選手</a></td>
      <td>F0 L0 0.15</td><td>6.00<br>42.11<br>63.21</td><td>5.30<br>38.20<br>59.70</td>
      <td>42<br>${i === 1 ? '―' : '31.56'}<br>54.22</td><td>24<br>22.33<br>48.52</td></tr></tbody>`;
  }).join('')
}</table>`;
const parsed = parseEntry(roster, '20261126', '17', 1);
assert.equal(parsed[0].motorTwo, '31.56');
assert.equal(parsed[1].motorTwo, null);
assert.equal(parsed[0].nationalTwo, '42.11');
