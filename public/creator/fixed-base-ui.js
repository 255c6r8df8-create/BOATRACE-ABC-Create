globalThis.ABCFixedBaseHostReady=globalThis.ABCFixedBaseHost?Promise.resolve():new Promise(resolve=>{const s=document.createElement('script');s.src='fixed-base-host.js?v=20261113-durable-host';s.onload=resolve;s.onerror=resolve;document.head.append(s);});
(function(root){'use strict';
root.ABCFixedBaseView={create(ctx){
 const F=root.ABCFixedBase,M=root.ABCFixedBaseModel,$=id=>document.getElementById(id),el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
 let dayDate=null,supplements={},model=null,selected='',busy=false,prior=null,readonly=false,viewingSaved=false,loadError='',loadingLedger=false,op=0,readSerial=0,a8Conditions=0,upgradeB=false,hostOnly=false;
 const panel=el('section');panel.id='fixed-base-panel';panel.className='panel';panel.hidden=true;$('list-host').before(panel);
 const note=t=>{const n=$('fixed-status');if(n)n.textContent=t;};
 const records=()=>ctx.getDay()?.input.races||[],key=r=>r.venue+'|'+r.race_number,closed=r=>Date.now()>=Date.parse(dayDate+'T'+r.deadline+':00+09:00');
 const legacyIds=['review','list-host','list-caption','c-quick-panel','c-official-extract','add-normal','add-hypothesis'];
 function database(){return new Promise((resolve,reject)=>{const q=indexedDB.open('BOATRACE_FIXED_BASE_20261112',1);q.onupgradeneeded=()=>{const s=q.result.createObjectStore('records',{keyPath:'id'});s.createIndex('date','date');};q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
 async function latest(date){
  const db=await database();
  try{return await new Promise((resolve,reject)=>{
   const q=db.transaction('records').objectStore('records').index('date').getAll(date);
   q.onsuccess=()=>{
    try{
     const saved=q.result.sort((a,b)=>a.revision-b.revision);
     for(const record of saved)M.verifySnapshot(record);
     resolve(saved.at(-1)||null);
    }catch(error){reject(error);}
   };
   q.onerror=()=>reject(q.error);
  });}finally{db.close();}
 }
 async function save(){
  if(readonly||loadError||busy||loadingLedger)throw Error('この一覧は保存できません');
  const day=ctx.getDay(),token=op,snapshot=M.createSnapshot(day,supplements,prior,Date.now(),{b6:true,a8Conditions,b6All:!prior||upgradeB});snapshot.id=dayDate+'|'+snapshot.revision;
  busy=true;render();let db;try{db=await database();await new Promise((resolve,reject)=>{const tx=db.transaction('records','readwrite'),s=tx.objectStore('records'),q=s.index('date').getAll(dayDate);let why;
   q.onsuccess=()=>{try{if(op!==token)throw Error('保存中に表示が変わりました');const last=q.result.sort((a,b)=>a.revision-b.revision).at(-1)||null;if(JSON.stringify(last)!==JSON.stringify(hostOnly?null:prior))throw Error('別画面で保存版が変わりました。上書きせず停止しました');s.add(snapshot);}catch(e){why=e;tx.abort();}};
   tx.oncomplete=resolve;tx.onabort=()=>reject(why||tx.error);tx.onerror=()=>{};
  });prior=snapshot;hostOnly=false;const backup=M.writeBackup(snapshot);await globalThis.ABCFixedBaseHostReady;const host=globalThis.ABCFixedBaseHost?await ABCFixedBaseHost.save(snapshot):{ok:false,error:'本体保存機能を読み込み中です'};db.close();busy=false;render();note((host.ok?'アプリ本体にも保存しました。':'アプリ本体への保存は未完了：'+host.error+'。')+'固定ベースの入力・買い目を保存しました。'+(backup.ok?'予備保存も完了。':'予備保存は未完了：'+backup.error));}finally{db?.close();if(busy){busy=false;render();}}
 }
 function download(name,data,type){const a=el('a'),url=URL.createObjectURL(new Blob([data],{type}));a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),2000);}
 function button(label,handler,disabled=false){const b=el('button',label);b.type='button';b.disabled=disabled;b.onclick=async()=>{try{await handler();}catch(e){note('停止：'+e.message);}};return b;}
 function setSupplement(k,value){const r=records().find(r=>key(r)===k);if(readonly||!r||closed(r)||loadError||loadingLedger)throw Error('締切後または閲覧専用の入力は変更できません');supplements={...supplements,[k]:value};op++;}
 function storeOfficial(day,race,profile){
  M.validateProfile(day,race,profile);
  const raceKey=key(race),previous=supplements[raceKey]||{};
  const course=previous.course||M.officialPeriodCourse(day,race);
  setSupplement(raceKey,{...previous,official:profile,...(course?{course}:{})});
 }
 async function fetchEntries(venue,parameters){
  const query=new URLSearchParams({date:dayDate,venue,...parameters});
  const response=await fetch('/api/sns-entry?'+query,{cache:'no-store'});
  const result=await response.json();
  if(!response.ok)throw Error(result.error||'公式出走表を取得できません');
  return result;
 }
 function currentLoad(){
  const token=readSerial,day=ctx.getDay();
  return {day,active:()=>token===readSerial&&day===ctx.getDay()&&!readonly};
 }
 async function fetchSelected(){
  if(busy)throw Error('取得中です');
  const race=records().find(r=>key(r)===selected);
  if(!race||readonly||closed(race))throw Error('締切前の取得済みレースを選択してください');
  const {day,active}=currentLoad();
  const code=Object.entries(root.ABC_PDF_PROFILE.supported()).find(([,name])=>name===race.venue)?.[0];
  busy=true;render();
  try{
   const profile=supplements[key(race)]?.official||await fetchEntries(code,{race:race.race_number});
   if(!active())throw Error('取得中に入力が変わりました。再取得してください');
   storeOfficial(day,race,profile);
  }finally{busy=false;render();}
 }
 async function fetchAll(){
  if(busy)throw Error('取得中です');
  const {day,active}=currentLoad(),cancelled=new Set((day.fetchReport?.cancelledRaces||[]).map(r=>r.venue+'|'+r.raceNumber));
  const wanted=records().filter(r=>!closed(r)&&!cancelled.has(key(r))&&!supplements[key(r)]?.official);
  const byVenue=new Map();
  for(const race of wanted){
   if(!byVenue.has(race.venue))byVenue.set(race.venue,[]);
   byVenue.get(race.venue).push(race);
  }
  const venueCode=new Map(Object.entries(root.ABC_PDF_PROFILE.supported()).map(([code,name])=>[name,code]));
  const groups=[...byVenue];
  let next=0,success=0,done=0;
  const errors=[];
  busy=true;render();
  note(`公式出走表を取得中 0 / ${wanted.length}`);
  async function worker(){
   while(active()&&next<groups.length){
    const [venue,races]=groups[next++],code=venueCode.get(venue);
    let entries=new Map(),requestError='';
    try{
     const payload=await fetchEntries(code,{races:races.map(r=>r.race_number).join(',')});
     if(payload.date!==day.date||payload.venue!==code||!Array.isArray(payload.entries))throw Error('取得した出走表の日付・場を確認できません');
     entries=new Map(payload.entries.map(entry=>[entry.race,entry]));
    }catch(error){requestError=error.message;}
    if(!active())return;
    for(const race of races){
     const entry=entries.get(race.race_number);
     try{
      if(!entry||entry.error)throw Error(entry?.error||requestError||'出走表を取得できません');
      storeOfficial(day,race,entry);success++;
     }catch(error){errors.push(key(race)+'：'+error.message);}
    }
    done+=races.length;
    render();
    note(`公式出走表を取得中 ${done} / ${wanted.length}`+(errors.length?` ／ 未取得 ${errors.length}R`:''));
   }
  }
  try{await Promise.all(Array.from({length:Math.min(3,groups.length)},worker));}
  finally{
   busy=false;render();
   if(active())note('判定データ取得 '+success+'R'+(errors.length?' ／ 未取得 '+errors.join('／'):''));
  }
 }
 function render(){
  const day=ctx.getDay();if(!day||ctx.getShownRecord()||day.date<'2026-11-12'){panel.hidden=true;return;}panel.hidden=false;
  if(dayDate!==day.date){dayDate=day.date;op++;supplements={};prior=null;a8Conditions=0;upgradeB=false;hostOnly=false;loadError='';loadingLedger=true;const serial=++readSerial;
   latest(dayDate).then(record=>{if(serial!==readSerial||dayDate!==day.date)return;if(record){prior=record;supplements=record.supplements;}
    if(!viewingSaved)for(const r of records()){const k=key(r),s=supplements[k];if(!closed(r)&&s?.official&&!s.course){M.validateProfile(day,r,s.official);const course=M.officialPeriodCourse(day,r);if(course)supplements={...supplements,[k]:{...s,course}};}}
    loadingLedger=false;render();}).catch(e=>{if(serial!==readSerial)return;loadingLedger=false;loadError='保存済み固定ベースを読み取れません：'+e.message;render();});}
  readonly=!!ctx.getShownRecord()||viewingSaved;panel.replaceChildren();
  const b6=!prior||prior.engineRevision>=5;
  const conditions=prior?prior.a8Conditions:a8Conditions;
  const requiresChoice=!prior&&!conditions;
  const b6LegacyRaceKeys=M.b6Scope(prior,Date.now(),upgradeB);
  const canUpgrade=prior?.engineRevision===6&&!upgradeB&&records().some(r=>!closed(r));
  panel.append(el('h2',day.date+'｜固定ベース A・B・C・D・E・K'),el('p',b6LegacyRaceKeys!==undefined?'Bは対象レースごとに5候補を比較し、1レース6点で表示します。':'Bは'+(b6?'保存時の対象条件で6点':'保存時の9点')+'を表示します。'));
  const status=el('p',loadError||'公式全国成績・平均STと、旧版で使用していた公式期別1コース率を自動取得します。適用期間外・データ不足の場合は判定待ちになります。');status.id='fixed-status';status.setAttribute('role','status');panel.append(status);
  if(canUpgrade)panel.append(button('締切前を新しいB条件で再抽出',()=>{upgradeB=true;viewingSaved=false;op++;render();},busy||loadingLedger||!!loadError));
  if(!prior||conditions){
   const label=el('label','Aの抽出条件'),select=el('select');select.id='fixed-a8-conditions';
   for(const [value,text] of [[0,'選択してください'],[2,'2条件'],[3,'3条件（1号艇の全国2連対率20％以下）']]){
    const option=el('option',text);option.value=String(value);select.append(option);
   }
   select.value=String(conditions);select.disabled=!!prior||busy||readonly||loadingLedger||!!loadError;
   select.onchange=()=>{a8Conditions=Number(select.value);op++;render();};
   label.append(select);panel.append(label);
  }
  const actions=el('div');actions.className='secondary-actions';actions.append(button('全レースの判定データを自動取得',fetchAll,busy||readonly||loadingLedger||!!loadError),button('固定ベースの入力・買い目を保存',save,busy||readonly||loadingLedger||!!loadError||requiresChoice));panel.append(actions);
  try{model=M.compute(day,supplements,{b6,a8Conditions:conditions,b6LegacyRaceKeys});}catch(e){panel.append(el('p','判定停止：'+e.message));return;}
  panel.append(el('p',Object.entries(model.counts).map(([g,n])=>g+' '+n+'R').join(' ／ ')+' ／ 重複除外 '+model.uniqueRaces+'R ／ 取得済み '+model.receivedRaces+'R'));
  const selector=el('select');selector.id='fixed-race';selector.setAttribute('aria-label','固定ベースの確認レース');
  for(const r of records()){const o=el('option',r.venue+r.race_number+'R　'+r.deadline);o.value=key(r);selector.append(o);}
  if(!records().some(r=>key(r)===selected))selected=records()[0]?key(records()[0]):'';selector.value=selected;selector.onchange=()=>{selected=selector.value;render();};panel.append(selector,button('このレースの公式全国成績・STを取得',fetchSelected,busy||readonly||loadingLedger||!selected||!!loadError||closed(records().find(r=>key(r)===selected))));
  const r=records().find(r=>key(r)===selected);
  if(r){const s=supplements[selected]||{},box=el('details');box.open=true;box.append(el('summary',r.venue+r.race_number+'Rの判定根拠'));
   const a=el('a','公式出走表を確認 ↗');a.href=M.officialURL(day.date,r);a.target='_blank';a.rel='noopener noreferrer';box.append(a);
   if(s.official){const wrap=el('div');wrap.className='horizontal';const table=el('table'),head=el('tr');for(const v of ['艇','選手','級別','全国勝率','全国2連対率','平均ST'])head.append(el('th',v));table.append(head);for(const b of s.official.boats){const tr=el('tr');for(const v of [b.lane,b.name,b.grade,b.nationalWin??'欠損',b.nationalTwo??'欠損',b.averageST??'欠損'])tr.append(el('td',String(v)));table.append(tr);}wrap.append(table);box.append(wrap);}
   if(s.course?.source==='OFFICIAL_PERIOD_FILE')box.append(el('p','①の期別1コース2連対率：'+s.course.value+'％（'+s.course.runs+'走）／公式期別データから自動取得。適用 '+s.course.validFrom+'〜'+s.course.validThrough));
   const locked=readonly||busy||loadingLedger||!!loadError||closed(r),label=el('label','①の期別1コース2連対率（％）'),input=el('input');input.id='fixed-course';input.type='number';input.min='0';input.max='100';input.step='0.01';input.value=s.course?.value??'';input.disabled=locked;label.append(input);box.append(label);
   const sourceLabel=el('label','日和の確認元URL'),source=el('input');source.id='fixed-course-source';source.type='url';source.value=s.course?.source||'';source.placeholder='https://kyoteibiyori.com/…';source.disabled=locked;sourceLabel.append(source);box.append(sourceLabel);
   box.append(button('当レースの期別1コース率を確認して反映',()=>{const c={date:day.date,key:selected,value:input.value,source:source.value,confirmed:true,confirmedAt:new Date().toISOString()};M.validateCourse(day,r,c);setSupplement(selected,{...s,course:c});render();},locked));
   if(closed(r))box.append(el('p','締切後のため入力・買い目の変更はできません。'));panel.append(box);
  }
  for(const group of ['A','B','C','D','E','K']){
   const rs=model.rows.filter(x=>x.group===group),sec=el('section');sec.dataset.fixedGroup=group;sec.append(el('h3',group+'一覧　'+new Set(rs.map(x=>x.key)).size+'R'+(rs.length!==new Set(rs.map(x=>x.key)).size?' ／'+rs.length+'型':'')));
   if(!rs.length)sec.append(el('p',group==='A'&&requiresChoice?'Aの抽出条件を選ぶと買い目が表示されます。':'該当する買い目はありません。未確認項目があるレースは下の判定待ちに表示します。'));
   for(const x of rs){const card=el('article');card.className='fixed-race-card';card.append(el('h4',x.record.venue+x.record.race_number+'R ／締切 '+x.record.deadline+' ／'+x.points+'点'+(x.axis?' ／軸'+x.axis:'')),el('p',(x.patterns||[]).map(p=>({'A-RED-A2-01':'🔴・①A2','A-RED-A2-ABABA-02':'①〜⑤がABABA','B-TOP3-124-134-135':'全国率順124・134・135','C-2A2-RATE1':'②A2・全国率1位・平均ST差0.05秒以上','C-5A1':'⑤A1・平均ST差0.03秒以上','E13-K4':'E K・13型の基本4点','B-K-002':'採用済みK基本形','B-K-003':'K基本形・全国率5位④'})[p]||p).join(' ／ ')||'採用済み一般形16点'));
    if(x.rankingMethod)card.append(el('p','B候補の比較：'+x.rankingMethod));
    const forms=el('div');forms.className='fixed-forms';for(const line of x.forms)forms.append(el('div',line));card.append(forms);
    card.append(button('購入入力欄にこの買い目を表示',()=>{if(closed(x.record))throw Error('締切後の買い目は購入候補へ転記できません');ctx.daily.focus(x.key);$('purchase-input').value=x.tickets.map(t=>t+' 100').join('\n');$('purchase-input').dispatchEvent(new Event('input',{bubbles:true}));note('購入入力欄へ表示しました。金額を確認して購入記録を保存してください。');},busy||closed(x.record)));
    sec.append(card);
   }panel.append(sec);
  }
  const held=el('details');held.id='fixed-held';held.append(el('summary','判定待ち '+model.held.length+'件'));
  for(const x of model.held)held.append(el('p',x.record.venue+x.record.race_number+'R【'+x.group+'】'+x.reason));panel.append(held);
  const ex=el('div');ex.className='secondary-actions';ex.append(button('固定ベースのJSONを保存',()=>{const s=M.createSnapshot(day,supplements,prior,Date.now(),{b6:true,a8Conditions,b6All:!prior||upgradeB});download('固定ベース_'+day.date+'.json',JSON.stringify(s,null,2),'application/json');},busy||loadingLedger||!!loadError||requiresChoice),button('買い目テキストを保存',()=>{const lines=[day.date+' 固定ベース '+F.VERSION];for(const x of model.rows)lines.push('',x.group+' '+x.record.venue+x.record.race_number+'R '+x.points+'点',...x.forms);download('固定ベース_買い目_'+day.date+'.txt',lines.join('\n'),'text/plain;charset=utf-8');},busy||loadingLedger||!!loadError));panel.append(ex);
 }
 function hideLegacy(){const day=ctx.getDay(),active=!!day&&!ctx.getShownRecord()&&day.date>='2026-11-12';if($('candidate-build'))$('candidate-build').textContent=day&&!active?'旧版ルールの保存記録｜'+(day.ruleVersion||'旧版'):'固定ベース｜A・B・C・D・E・K';const storageTitle=$('storage-help')?.querySelector('h2');if(storageTitle)storageTitle.textContent=active?'旧版一覧の保存とバックアップ':'一覧の保存とバックアップ';for(const id of legacyIds){const n=$(id);if(n)n.hidden=active;}
  for(const id of ['export-text','open-result-viewer'])if($(id)){$(id).hidden=active;} const listLink=document.querySelector('a[href="#list-host"],a[href="#fixed-base-panel"]');if(listLink)listLink.setAttribute('href',active?'#fixed-base-panel':'#list-host'); const oldSave=$('save-pending')?.closest('.panel');if(oldSave)oldSave.hidden=active;
  // History always uses its original renderer. New fixed-base data has its own ledger.
  panel.hidden=!active;
 }
 const savedStatus=el('p');
 savedStatus.setAttribute('role','status');savedStatus.hidden=true;
 const openSaved=el('button','保存済み固定ベースを開く');openSaved.type='button';
 openSaved.onclick=async()=>{
  const date=$('date').value;
  if(prior?.date===date&&ctx.getDay()?.date===date&&!panel.hidden){
   savedStatus.hidden=true;
   note(date+'の保存版'+prior.revision+'から開いている一覧です。');
   panel.scrollIntoView({block:'start'});
   return;
  }
  openSaved.disabled=true;savedStatus.hidden=false;savedStatus.textContent='保存済み一覧を読み込み中です。';
  try{
   const local=await latest(date);
   let record=local;
   if(!record){
    await root.ABCFixedBaseHostReady;
    const remote=await root.ABCFixedBaseHost?.read?.();
    record=remote?.records?.filter(saved=>saved.date===date).sort((a,b)=>b.revision-a.revision)[0];
    if(record)M.verifySnapshot(record);
   }
   if(!record)throw Error(date+'の保存済み固定ベースがありません。');
   if($('date').value!==date)throw Error('開催日が変わりました。選んだ日付で開き直してください。');
   ctx.restore(record);
   dayDate=date;readSerial++;op++;prior=record;hostOnly=!local;supplements=record.supplements;upgradeB=false;viewingSaved=true;
   ctx.refresh();
   savedStatus.hidden=true;
   note(date+'の保存版'+record.revision+'を開きました。');
   panel.scrollIntoView({block:'start'});
  }catch(error){savedStatus.textContent='一覧を開けません：'+error.message;}
  finally{openSaved.disabled=false;}
 };
 $('intake').append(openSaved,savedStatus);
 return {render(){render();hideLegacy();},reset(){dayDate=null;readSerial++;op++;supplements={};prior=null;upgradeB=false;hostOnly=false;viewingSaved=false;loadingLedger=false;panel.hidden=true;hideLegacy();},getModel:()=>model};
}};
})(globalThis);
