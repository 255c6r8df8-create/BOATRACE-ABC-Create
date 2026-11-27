import {fetchOfficialHtml,parseDate,parseVenue,parseRace} from '../../../lib/boatrace';
import {entryDeadline,parseEntry} from '../../../lib/sns-entry';

export const dynamic='force-dynamic';
const headers={'Cache-Control':'no-store','Access-Control-Allow-Origin':'*','X-Content-Type-Options':'nosniff'};
const errorMessage=(error:unknown,fallback:string)=>error instanceof Error?error.message:fallback;

export async function OPTIONS(){
 return new Response(null,{status:204,headers:{...headers,'Access-Control-Allow-Methods':'GET, OPTIONS'}});
}

async function fetchEntry(date:ReturnType<typeof parseDate>,venue:string,race:number,abc:boolean){
 const source=`https://www.boatrace.jp/owpc/pc/race/racelist?rno=${race}&jcd=${venue}&hd=${date.stamp}`;
 const identity={date:date.iso,venue,race,source};
 try{
  const html=await fetchOfficialHtml(source);
  const boats=parseEntry(html,date.stamp,venue,race);
  return {...identity,schema:1,retrievedAt:new Date().toISOString(),deadline:entryDeadline(html,race),boats:abc?boats.map(({lane,nationalTwo})=>({lane,nationalTwo})):boats};
 }catch(error){
  return {...identity,error:errorMessage(error,'公式出走表を取得できませんでした。')};
 }
}

export async function GET(request:Request){
 const params=new URL(request.url).searchParams;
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
  const entry=await fetchEntry(date,venue,races[0],abc);
  return Response.json(entry,{status:'error' in entry?422:200,headers});
 }
 const entries=new Array<Awaited<ReturnType<typeof fetchEntry>>>(races.length);
 let next=0;
 async function load(){
  while(next<races.length){
   const index=next++;
   entries[index]=await fetchEntry(date,venue,races[index],abc);
  }
 }
 await Promise.all(Array.from({length:Math.min(4,races.length)},load));
 return Response.json({date:date.iso,venue,entries},{headers});
}
