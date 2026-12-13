import {fetchOfficialHtml,parseDate,parseVenue,parseRace} from '../../../lib/boatrace';
import {entryDeadline,entryRaceStage,parseEntry,verifyEntryIdentity} from '../../../lib/sns-entry';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'};
const errorMessage=(error:unknown,fallback:string)=>error instanceof Error?error.message:fallback;
type CachedEntry={date:string;venue:string;race:number;source:string;schema:number;retrievedAt:string;deadline:string|null;stage?:ReturnType<typeof entryRaceStage>;boats:ReturnType<typeof parseEntry>};

type RosterStore = {
 read(date: string, venue: string): Promise<CachedEntry[]>;
 write(date: string, venue: string, entries: CachedEntry[]): Promise<void>;
};
type RosterResult = CachedEntry | { date: string; venue: string; race: number; source: string; error: string; stage?: ReturnType<typeof entryRaceStage> };
const japanToday = () => new Date(Date.now()+9*3_600_000).toISOString().slice(0,10);

export async function OPTIONS(){
 return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, OPTIONS'}});
}

function fresh(entry: CachedEntry, abc: boolean) {
 const fetched = Date.parse(entry.retrievedAt);
 const deadline = entry.deadline && Date.parse(entry.date+'T'+entry.deadline+':00+09:00');
 return Number.isFinite(fetched) && (entry.date < japanToday() || Boolean(deadline && (fetched >= deadline || !abc && Date.now() >= deadline)) ||
   Date.now()-fetched < (abc ? 60_000 : 300_000));
}

async function fetchEntry(date:ReturnType<typeof parseDate>,venue:string,race:number,view:string|null,origin:string,
 shared: Promise<CachedEntry[]>, fetchedEntries: CachedEntry[]): Promise<RosterResult> {
 const source=`https://www.boatrace.jp/owpc/pc/race/racelist?rno=${race}&jcd=${venue}&hd=${date.stamp}`;
 const identity={date:date.iso,venue,race,source};
 const cache=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default;
 const key=new URL('/api/sns-entry',origin);
 key.search=new URLSearchParams({date:date.iso,venue,race:String(race),cache:'roster-v1'}).toString();
 try{
  const [saved, sharedEntries] = await Promise.all([
   cache?.match(key.href).then(response=>response?.json() as Promise<CachedEntry>|undefined).catch(()=>undefined),
   shared,
  ]);
  const reusable = [saved, sharedEntries.find(entry => entry.race === race)].filter((entry): entry is CachedEntry =>
   Boolean(entry && entry.date===date.iso && entry.venue===venue && entry.race===race &&
    entry.source===source && Array.isArray(entry.boats) &&
    (view!=='motor' || entry.boats.every(boat => Object.hasOwn(boat, 'motorTwo'))) &&
    (view!=='cards' || Object.hasOwn(entry, 'stage')) && fresh(entry,view==='abc')));
  const newest = reusable.sort((a,b)=>b.retrievedAt.localeCompare(a.retrievedAt))[0];
  if(newest) return newest;
  const html=await fetchOfficialHtml(source);
  const stage=entryRaceStage(html);
  let boats: ReturnType<typeof parseEntry>;
  try {
   boats=parseEntry(html,date.stamp,venue,race);
  } catch(error) {
   if(view!=='cards' || !stage) throw error;
   verifyEntryIdentity(html,date.stamp,venue,race);
   return {...identity,stage,error:errorMessage(error,'公式出走表を取得できませんでした。')};
  }
  const entry={...identity,schema:1,retrievedAt:new Date().toISOString(),deadline:entryDeadline(html,race),stage,boats};
  if(cache){
   const age=date.iso<japanToday()?86_400:300;
   await cache.put(key.href,Response.json(entry,{headers:{'Cache-Control':'public, max-age='+age}})).catch(()=>{});
  }
  fetchedEntries.push(entry);
  return entry;
 }catch(error){
  return {...identity,error:errorMessage(error,'公式出走表を取得できませんでした。')};
 }
}

export async function GET(request:Request){
 return rosterResponse(request);
}

export async function rosterResponse(request:Request, shared?: RosterStore, background?: (task: Promise<void>) => void){
 const {origin,searchParams:params}=new URL(request.url);
 const batch=params.has('races');
 const view=params.get('view');
 const validView=view==='abc'||view==='cached'||view==='motor'||view==='cards';
 let date:ReturnType<typeof parseDate>,venue:string,races:number[];
 try{
  const raceParam=batch?'races':'race';
  if([...params.keys()].some(key=>!['date','venue',raceParam,...(validView?['view']:[])].includes(key)||params.getAll(key).length!==1))throw Error('選択項目が不正です。');
  date=parseDate(params.get('date'));
  venue=parseVenue(params.get('venue'));
  const selected=params.get(raceParam);
  if(selected===null||selected.length>26)throw Error('レース番号が不正です。');
  races=batch?selected.split(',').map(parseRace):[parseRace(selected)];
  if(races.length>12||new Set(races).size!==races.length)throw Error('レース番号が不正です。');
 }catch(error){
  return Response.json({error:errorMessage(error,'選択項目が不正です。')},{status:400,headers});
 }
 const officialSaved = shared?.read(date.iso,venue).catch(()=>[]) ?? Promise.resolve([]);
 if(view==='cached'){
  if(!batch) return Response.json({error:'一括表示の形式が不正です。'},{status:400,headers});
  const entries = (await officialSaved).filter(entry => entry.date===date.iso && entry.venue===venue && races.includes(entry.race));
  return Response.json({date:date.iso,venue,entries},{headers});
 }
 const fetched: CachedEntry[] = [];
 const entries = new Array<RosterResult>(races.length);
 let next=0;
 async function load(){
  while(next<races.length){
   const index=next++;
   const race=races[index];
   entries[index]=await fetchEntry(date,venue,race,view,origin,officialSaved,fetched);
  }
 }
 await Promise.all(Array.from({length:Math.min(4,races.length)},load));
 if(shared && fetched.length){
  const saving=shared.write(date.iso,venue,fetched).catch(()=>{});
  if(background) background(saving);
  else await saving;
 }
 const output = entries.map(entry => view!=='abc' || 'error' in entry ? entry : {
  ...entry, boats:entry.boats.map(({lane,nationalTwo,grade})=>({lane,nationalTwo,grade})),
 });
 if(!batch) return Response.json(output[0],{status:'error' in output[0]?422:200,headers});
 return Response.json({date:date.iso,venue,entries:output},{headers});
}
