import {fetchOfficialHtml,parseDate,parseVenue,parseRace} from '../../../lib/boatrace';
import {entryDeadline,parseEntry} from '../../../lib/sns-entry';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'};
const errorMessage=(error:unknown,fallback:string)=>error instanceof Error?error.message:fallback;
type CachedEntry={date:string;venue:string;race:number;source:string;schema:number;retrievedAt:string;deadline:string|null;boats:ReturnType<typeof parseEntry>};

export async function OPTIONS(){
 return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, OPTIONS'}});
}

async function fetchEntry(date:ReturnType<typeof parseDate>,venue:string,race:number,abc:boolean,origin:string){
 const source=`https://www.boatrace.jp/owpc/pc/race/racelist?rno=${race}&jcd=${venue}&hd=${date.stamp}`;
 const identity={date:date.iso,venue,race,source};
 const cache=(globalThis.caches as (CacheStorage&{default?:Cache})|undefined)?.default;
 const key=new URL('/api/sns-entry',origin);
 key.search=new URLSearchParams({date:date.iso,venue,race:String(race),cache:'roster-v1'}).toString();
 try{
  const saved=abc?undefined:await cache?.match(key.href)
   .then(response=>response?.json() as Promise<CachedEntry>|undefined).catch(()=>undefined);
  if(saved && saved.date===date.iso && saved.venue===venue && saved.race===race && saved.source===source && Array.isArray(saved.boats)){
   return saved;
  }
  const html=await fetchOfficialHtml(source);
  const boats=parseEntry(html,date.stamp,venue,race);
  const entry={...identity,schema:1,retrievedAt:new Date().toISOString(),deadline:entryDeadline(html,race),boats};
  if(cache){
   const today=new Date(Date.now()+9*3_600_000).toISOString().slice(0,10);
   const age=date.iso<today?86_400:300;
   await cache.put(key.href,Response.json(entry,{headers:{'Cache-Control':'public, max-age='+age}})).catch(()=>{});
  }
  return {...entry,boats:abc?boats.map(({lane,nationalTwo})=>({lane,nationalTwo})):boats};
 }catch(error){
  return {...identity,error:errorMessage(error,'公式出走表を取得できませんでした。')};
 }
}

export async function GET(request:Request){
 const {origin,searchParams:params}=new URL(request.url);
 const batch=params.has('races');
 const abc=params.get('view')==='abc';
 let date:ReturnType<typeof parseDate>,venue:string,races:number[];
 try{
  const raceParam=batch?'races':'race';
  if([...params.keys()].some(key=>!['date','venue',raceParam,...(abc?['view']:[])].includes(key)||params.getAll(key).length!==1))throw Error('選択項目が不正です。');
  date=parseDate(params.get('date'));
  venue=parseVenue(params.get('venue'));
  const selected=params.get(raceParam);
  if(selected===null||selected.length>26)throw Error('レース番号が不正です。');
  races=batch?selected.split(',').map(parseRace):[parseRace(selected)];
  if(races.length>12||new Set(races).size!==races.length)throw Error('レース番号が不正です。');
 }catch(error){
  return Response.json({error:errorMessage(error,'選択項目が不正です。')},{status:400,headers});
 }
 if(!batch){
  const entry=await fetchEntry(date,venue,races[0],abc,origin);
  return Response.json(entry,{status:'error' in entry?422:200,headers});
 }
 const entries=new Array<Awaited<ReturnType<typeof fetchEntry>>>(races.length);
 let next=0;
 async function load(){
  while(next<races.length){
   const index=next++;
   entries[index]=await fetchEntry(date,venue,races[index],abc,origin);
  }
 }
 await Promise.all(Array.from({length:Math.min(4,races.length)},load));
 return Response.json({date:date.iso,venue,entries},{headers});
}
