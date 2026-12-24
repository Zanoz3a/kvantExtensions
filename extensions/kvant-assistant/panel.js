import {saveAndFinish} from './workflow.js';
import {ERP,ALFA,TALK,dayDisplay,validRecording,recordingTitle,rankRecords,confidence,clockAt} from './core.js';
const $=id=>document.getElementById(id), localZone=Intl.DateTimeFormat().resolvedOptions().timeZone;
const state={sources:[],lesson:null,alpha:null,ranked:[],alfaId:null,talkId:null,filled:null,busy:false};
const port=chrome.runtime.connect({name:'kvant-panel'});
let nextRequest=0;
const pending=new Map();
port.onMessage.addListener(m=>{const p=pending.get(m.id);if(!p)return;pending.delete(m.id);m.ok?p.resolve(m.value):p.reject(Error(m.error));});
port.onDisconnect.addListener(()=>{for(const p of pending.values())p.reject(Error('Связь с расширением прервалась.'));pending.clear();});
function worker(action,data={}){return new Promise((resolve,reject)=>{const id=++nextRequest;pending.set(id,{resolve,reject});try{port.postMessage({id,action,...data});}catch(e){pending.delete(id);reject(e);}});}
const createOwned=url=>worker('create',{url});
const preserve=value=>worker('preserve',{value});
const cleanup=()=>worker('cleanup');
const siteOrigins={erpRead:ERP,erpFinish:ERP,alphaOpen:ALFA,alphaRead:ALFA,alphaFill:ALFA,alphaSave:ALFA,talkList:TALK,talkOpen:TALK,talkFill:TALK,talkSave:TALK};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function make(tag,text,cls){const e=document.createElement(tag);if(text!==undefined)e.textContent=text;if(cls)e.className=cls;return e;}
function status(message,cls=''){$('progress').hidden=false;$('status').className=cls;$('status').textContent=message;}
function busy(value){state.busy=value;for(const id of ['find','check','apply','draft','save'])$(id).disabled=value|| (['find','check'].includes(id)&&(!$('sourceTab')?.value));}
function zone(){return $('zone').value==='local'?localZone:$('zone').value;}
async function rpc(tabId,method,...args){
  const tab=await chrome.tabs.get(tabId);
  if(!tab.url||new URL(tab.url).origin!==siteOrigins[method])throw Error('Нужная вкладка закрылась или перешла на другой сайт.');
  await chrome.scripting.executeScript({target:{tabId},files:['site.js']});
  const [r]=await chrome.scripting.executeScript({target:{tabId},func:async(method,args)=>{
    try{const value=await globalThis.__kvantAssistantV2[method](...args);return {ok:true,value};}catch(e){return {ok:false,error:e?.message||String(e)};}
  },args:[method,args]});
  if(!r?.result?.ok)throw Error(r?.result?.error||'Страница не ответила. Обновите вкладку и попробуйте снова.');
  return r.result.value;
}
async function waitLoad(tabId){
  const until=Date.now()+16000;
  while(Date.now()<until){const t=await chrome.tabs.get(tabId);if(t.status==='complete')return;await sleep(250);}
  throw Error('Страница не загрузилась. Проверьте интернет и авторизацию.');
}
async function refreshAndWait(tabId,destination){
  const marker=crypto.randomUUID();
  await chrome.scripting.executeScript({target:{tabId},func:(m)=>{globalThis.__kvantReloadMarkerV2=m;},args:[marker]});
  const before=await chrome.tabs.get(tabId);
  if(destination&&before.url!==destination)await chrome.tabs.update(tabId,{url:destination});
  else await chrome.tabs.reload(tabId);
  const until=Date.now()+18000;
  while(Date.now()<until){
    const t=await chrome.tabs.get(tabId);
    if(t.status==='complete'){
      try{
        const [r]=await chrome.scripting.executeScript({target:{tabId},func:(m)=>globalThis.__kvantReloadMarkerV2!==m,args:[marker]});
        if(r?.result===true)return;
      }catch{}
    }
    await sleep(250);
  }
  throw Error('Не удалось подтвердить повторную загрузку страницы для проверки сохранения.');
}
async function reuseOrOpen(origin,predicate,route){
  const tabs=await chrome.tabs.query({url:origin+'/*'}), candidates=tabs.filter(t=>t.url&&predicate(new URL(t.url)));
  if(candidates.length){const t=candidates.find(t=>t.active)||candidates[0];await waitLoad(t.id);return t.id;}
  const id=await createOwned(origin+route);await waitLoad(id);return id;
}
async function refreshSources(){
  $('localZone').textContent='Толк: '+localZone+' (часовой пояс браузера).';
  const tabs=(await chrome.tabs.query({url:ERP+'/admin/teacher-study/*'})).filter(t=>t.url&&/^\/admin\/teacher-study\/\d+\/?$/.test(new URL(t.url).pathname));
  state.sources=tabs;
  const container=$('source');container.replaceChildren();
  if(!tabs.length){container.append(make('p','Откройте детали конкретного урока ERP и снова нажмите значок расширения.','warn'));return;}
  const select=make('select');select.id='sourceTab';select.setAttribute('aria-label','Открытый урок ERP');
  const [active]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
  const preferred=tabs.find(t=>t.id===active?.id);
  if(tabs.length>1&&!preferred){const option=make('option','Выберите открытый урок ERP');option.value='';select.append(option);}
  for(const tab of tabs){
    let text='Урок #'+new URL(tab.url).pathname.match(/\d+/)[0];
    try{const l=await rpc(tab.id,'erpRead');text=dayDisplay(l.day)+' · '+l.time+' · '+l.course+' · '+(l.group||'');}catch{}
    const opt=make('option',text);opt.value=String(tab.id);select.append(opt);
  }
  if(preferred)select.value=String(preferred.id);
  container.append(select);$('find').disabled=$('check').disabled=!select.value;select.addEventListener('change',()=>{$('find').disabled=$('check').disabled=!select.value||state.busy;});
}
function prettyRecord(r){
  const times=r.startEpoch!=null?' · '+clockAt(r.startEpoch,zone())+' (время ERP)'+(r.startQuality==='estimated'?' (оценка)':''):' · начало не определено';
  const delta=r.delta!=null?' · '+(r.delta>=0?'+':'')+r.delta+' мин':'';
  return (r.day?dayDisplay(r.day):'Дата не определена')+(r.duration!=null?' · '+Math.round(r.duration)+' мин':'')+times+delta+(r.exact?' · уже прикреплена в CRM':'');
}
function renderPreview(){
  const l=state.lesson,a=state.alpha;
  $('preview').hidden=false;
  $('lesson').textContent=dayDisplay(l.day)+' · '+l.time+' · '+l.course+' · '+(l.group&&!/^[—–-]+$/.test(l.group)?l.group:a.student||'Индивидуальный урок');
  $('topic').value=l.topic;$('title').value=recordingTitle(l,a);
  $('existing').textContent=(a.topic||a.video)?'В АльфаCRM уже есть данные: '+(a.topic?'тема «'+a.topic+'»':'')+(a.video?' · ссылка прикреплена':'')+'. Проверьте перед заменой.':'Поля темы и ссылки в АльфаCRM пустые.';
  const c=confidence(state.ranked);$('reason').textContent=c.reason;$('reason').className=c.auto?'ok':'warn';
  const container=$('records');container.replaceChildren();
  state.ranked.slice(0,20).forEach((r,i)=>{
    const label=make('label',undefined,'record');const radio=make('input');radio.type='radio';radio.name='record';radio.value=r.url;
    if(i===0&&(c.auto||r.exact))radio.checked=true;
    radio.addEventListener('change',()=>{$('manual').value='';});const body=make('div');body.append(make('strong',r.title),make('small',prettyRecord(r)));label.append(radio,body);container.append(label);
  });
  $('manual').value='';
  $('manual').addEventListener('input',()=>{for(const e of document.querySelectorAll('input[name="record"]'))e.checked=false;},{once:false});
}
async function find(previewOnly=false){
  if(state.busy)return;
  const id=Number($('sourceTab')?.value);
  if(!id){status('Выберите конкретный урок ERP.','warn');return;}
  busy(true);$('filled').hidden=true;$('preview').hidden=true;state.filled=null;
  try{
    status('Считываю выбранный открытый урок ERP…');state.lesson=await rpc(id,'erpRead');state.erpId=id;
    status('Ищу занятие в АльфаCRM по дате и точному времени…');
    state.alfaId=await reuseOrOpen(ALFA,u=>/\/teacher\/\d+\/calendar\/index\/?$/.test(u.pathname),'/teacher/1/calendar/index');
    state.alpha=await rpc(state.alfaId,'alphaOpen',state.lesson);
    status('Читаю список записей Толка…');
    const talkListId=await reuseOrOpen(TALK,u=>u.pathname==='/content/artifacts/recordings','/content/artifacts/recordings');
    let records=[];
    for(let i=0;i<8;i++){records=await rpc(talkListId,'talkList');if(records.length)break;await sleep(600);}
    const already=validRecording(state.alpha.video);
    if(already&&!records.some(r=>validRecording(r.url)===already))records.push({url:already,title:'Запись, уже прикреплённая в АльфаCRM',day:null,duration:null,startEpoch:null,startQuality:'unknown'});
    state.ranked=rankRecords(records,state.lesson,state.alpha,zone(),localZone);
    renderPreview();
    const c=confidence(state.ranked);
    status('Урок ERP и карточка АльфаCRM совпали по дате и времени.\n'+c.reason,c.auto?'ok':'');
    const r=state.ranked[0], a=state.alpha;
    const safeExisting=(!a.topic||a.topic===$('topic').value)&&(!a.video||validRecording(a.video)===r?.url);
    if(!previewOnly&&c.auto&&safeExisting&&$('title').value){await stage(r.url);await commit();}
  }catch(e){status(e.message||String(e),'warn');}
  finally{busy(false);}
}
async function checkERP(){
  const now=await rpc(state.erpId,'erpRead'), l=state.lesson;
  if(now.id!==l.id||now.day!==l.day||now.time!==l.time||now.topic!==l.topic)throw Error('Выбранный урок ERP изменился. Нажмите «Заполнить урок» заново.');
}
async function stage(url){
  const topic=$('topic').value.trim(),title=$('title').value.trim(), recording=validRecording(url);
  if(!recording||!topic||!title)throw Error('Выберите запись и проверьте тему и название.');
  await checkERP();
  status('Открываю переименование выбранной записи Толка…');
  const id=await createOwned(recording+'?edit=open');state.talkId=id;
  await waitLoad(id);
  const old=await rpc(id,'talkOpen',recording);
  // Drafts only; no save or access changes.
  status('Заполняю поля АльфаCRM и Толка. Сохранение пока не выполняется…');
  await preserve(true);
  await rpc(state.alfaId,'alphaFill',{lesson:state.lesson,expected:state.alpha,topic,video:recording});
  try{await rpc(state.talkId,'talkFill',{url:recording,expected:old.title,title});}
  catch(e){throw Error('Черновик АльфаCRM заполнен, Толк — нет: '+e.message+' Не сохраняйте до проверки.');}
  state.filled={topic,title,url:recording,oldTitle:old.title};
  $('filled').hidden=false;$('preview').hidden=true;
  status('Обе формы заполнены. Ничего не сохранено.','ok');
}
async function apply(draftOnly=false){
  if(state.busy)return;
  busy(true);
  try{const url=$('manual').value.trim()||document.querySelector('input[name="record"]:checked')?.value;if(!url)throw Error('Выберите подходящую запись.');await stage(url);if(!draftOnly)await commit();}
  catch(e){status(e.message||String(e),'warn');}
  finally{busy(false);}
}
async function commit(){
  if(!state.filled)return;
  const f=state.filled;
  // Disable repeated save attempts in this panel even if the outcome is ambiguous.
  state.filled=null;
  $('filled').hidden=true;
  const result=await saveAndFinish({
    lesson:state.lesson,original:state.alpha,f,checkERP,rpc,alfaId:state.alfaId,talkId:state.talkId,erpId:state.erpId,
    reloadAlfa:()=>refreshAndWait(state.alfaId),
    reloadTalk:()=>refreshAndWait(state.talkId,f.url+'?edit=open'),
    progress:status,onReportsSaved:()=>{}
  });
  if(result.complete){await preserve(false);await cleanup();}
  status(result.message+(result.complete?' Открытые расширением вкладки закрыты.':' Вкладки оставлены для проверки.'),result.complete?'ok':'warn');
}
async function save(){
  if(state.busy||!state.filled)return;
  busy(true);
  try{await commit();}finally{busy(false);}
}
async function showTab(id){try{const t=await chrome.tabs.get(id);await chrome.windows.update(t.windowId,{focused:true});await chrome.tabs.update(id,{active:true});}catch(e){status('Вкладка недоступна.','warn');}}
$('find').addEventListener('click',()=>find(false));$('check').addEventListener('click',()=>find(true));$('apply').addEventListener('click',()=>apply(false));$('draft').addEventListener('click',()=>apply(true));$('save').addEventListener('click',save);
$('openAlfa').addEventListener('click',()=>showTab(state.alfaId));$('openTalk').addEventListener('click',()=>showTab(state.talkId));
refreshSources().catch(e=>status('Не удалось получить вкладки: '+e.message,'warn'));
