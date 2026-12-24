(() => {
  if (globalThis.__kvantAssistantV2) return;
  const clean = x => String(x??'').replace(/\s+/g,' ').trim();
  const txt = e => clean(e?.innerText ?? e?.textContent);
  const visible = e => !!e && !!e.getClientRects().length && getComputedStyle(e).visibility!=='hidden';
  const list = (sel,root=document) => Array.from(root.querySelectorAll(sel)).filter(visible);
  const wait = async (fn,ms=12000) => { const end=Date.now()+ms;while(Date.now()<end){const v=fn();if(v)return v;await new Promise(r=>setTimeout(r,200));}return null; };
  const fail = m => {throw new Error(m);};
  const dateKey = s => {const m=String(s??'').match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);return m?m[3]+'-'+m[2].padStart(2,'0')+'-'+m[1].padStart(2,'0'):null;};
  const localDay = d => [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const findButton = (root,pattern) => list('button,a,[role="button"]',root).filter(e=>pattern.test(txt(e)||e.getAttribute('aria-label')||''));
  const exactButton = (root,pattern) => {const a=findButton(root,pattern);return a.length===1?a[0]:null;};
  const disabled = e => !!e.disabled || e.getAttribute('aria-disabled')==='true' || e.classList.contains('disabled');
  function actionButton(root,pattern){
    const candidates=list('button,a,[role="button"],input[type="submit"],input[type="button"]',root).filter(e=>!disabled(e)&&[txt(e),e.value,e.getAttribute('aria-label'),e.getAttribute('title')].some(t=>pattern.test(clean(t))));
    return candidates.length===1?candidates[0]:null;
  }
  const set = (el,value) => {
    const proto=el instanceof HTMLTextAreaElement?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);
    el.dispatchEvent(new Event('input',{bubbles:true}));el.dispatchEvent(new Event('change',{bubbles:true}));
    if(el.value!==value)fail('Поле не приняло новое значение.');
  };
  function common(a,b) {let p=a;while(p&&!p.contains(b))p=p.parentElement;return p;}
  function fieldByLabel(root, pattern, selector='textarea,input') {
    const fields=list(selector,root);
    const direct=fields.filter(e=>pattern.test(clean(e.getAttribute('aria-label')||e.getAttribute('placeholder')||''))||Array.from(e.labels||[]).some(l=>pattern.test(txt(l))));
    if(direct.length===1)return direct[0];
    const labels=list('label,span,div,p',root).filter(e=>pattern.test(txt(e))&& !Array.from(e.children).some(c=>pattern.test(txt(c))));
    const found=new Set();
    for(const e of labels){let p=e.parentElement;for(let i=0;i<4&&p&&root.contains(p);i++,p=p.parentElement){const f=fields.filter(x=>p.contains(x));if(f.length===1){found.add(f[0]);break;}if(f.length>1)break;}}
    return found.size===1?[...found][0]:null;
  }
  function erpRead(){
    if(location.origin!=='https://erp.kvantastica.ru'||!/^\/admin\/teacher-study\/\d+\/?$/.test(location.pathname))fail('Откройте детали конкретного урока ERP.');
    let headers=list('.block-header').filter(e=>/Курс\s*:/i.test(txt(e))&&/Урок\s*(?:\(|:)/i.test(txt(e)));
    if(headers.length!==1)fail('Не удалось однозначно найти шапку урока ERP.');
    const h=headers[0], all=txt(h), course=clean(all.match(/Курс\s*:\s*(.+?)(?=\s*Урок\s*(?:\(|:))/i)?.[0]);
    const lessonRaw=clean(all.match(/Урок\s*(?:\([^)]*\))?\s*:\s*.*?(?=\s*Группа\s*:|\s*\d{1,2}\.\d{1,2}\.\d{4}|$)/i)?.[0]);
    const dateTime=all.match(/(\d{1,2}\.\d{1,2}\.\d{4})\s+(\d{2}:\d{2})/);
    const group=clean(all.match(/Группа\s*:\s*(.*?)(?=\s*\d{1,2}\.\d{1,2}\.\d{4}|$)/i)?.[1]);
    const block=h.closest('.block')||h.parentElement;
    let student='';
    for(const t of list('table',block)){
      const cells=Array.from(t.querySelectorAll('thead th,tr:first-child th'));
      const col=cells.findIndex(c=>/^ученик$/i.test(txt(c)));
      if(col>=0){const names=Array.from(t.querySelectorAll('tbody tr')).map(row=>txt(row.cells[col])).filter(Boolean);if(names.length===1)student=names[0];}
    }
    if(!course||!lessonRaw||!dateTime||!group)fail('В шапке ERP не удалось прочитать курс, урок, дату, время или группу.');
    const topic=lessonRaw.replace(/^Урок\s*(\([^)]*\))\s*:\s*/i,'Урок: $1 ').replace(/\.$/,'');
    return {id:location.pathname.match(/\d+/)[0],url:location.origin+location.pathname,course,topic,group,day:dateKey(dateTime[1]),time:dateTime[2],student};
  }
  function assertERP(expected){
    const actual=erpRead();
    if(!expected||['id','day','time','topic','url'].some(k=>actual[k]!==expected[k]))fail('Открылся другой урок ERP. Завершение отменено.');
    return actual;
  }
  function erpCompleted(){
    // A status is required; disappearance of the button alone is not proof.
    return list('.label,.badge,.status,[role="status"],h1,h2,h3,h4,span,p,strong').some(e=>/^(?:Урок заверш[её]н|Занятие заверш[её]но|Урок провед[её]н|Статус:\s*(?:Заверш[её]н|Провед[её]н))\.?$/i.test(txt(e)));
  }
  async function erpFinish(expected){
    assertERP(expected);
    if(erpCompleted())return {completed:true,already:true};
    const pattern=/^(?:Завершить урок|Завершить занятие)$/i;
    const button=actionButton(document.body,pattern);
    if(!button)fail('Не найдена единственная доступная кнопка «Завершить урок» в ERP.');
    button.click();
    const outcome=await wait(()=>{
      if(location.pathname!==new URL(expected.url).pathname)return {submitted:true,completed:false};
      if(erpCompleted())return {submitted:true,completed:true};
      const dialogs=list('[role="dialog"],dialog,.modal').filter(e=>/заверш(?:ить|ение|аете)\s+(?:этот\s+)?(?:урок|занятие)/i.test(txt(e)));
      if(dialogs.length===1)return {dialog:dialogs[0]};
      return null;
    },10000);
    if(outcome?.dialog){
      assertERP(expected);
      const confirm=actionButton(outcome.dialog,/^(?:Да,?\s*завершить(?: урок| занятие)?|Завершить урок|Завершить занятие|Завершить)$/i);
      if(!confirm)return {submitted:true,completed:false,manualConfirmation:true};
      confirm.click();
      const confirmed=await wait(()=>erpCompleted(),10000);
      return {submitted:true,completed:!!confirmed};
    }
    return outcome||{submitted:true,completed:false};
  }
  function alphaFields(){
    const topic=fieldByLabel(document.body,/^Тема урока\s*\*?$/i,'textarea');
    const video=fieldByLabel(document.body,/^Ссылка на видео(?:\s+урока|\.{3}|…)?\s*\*?$/i,'textarea,input');
    if(!topic||!video||topic===video)return null;
    const root=topic.closest('form')?.contains(video)?topic.closest('form'):common(topic,video)?.closest('.modal-content,[role="dialog"],form')||common(topic,video);
    if(!root||!root.contains(topic)||!root.contains(video))return null;
    return {root,topic,video};
  }
  function alphaRead(){
    const f=alphaFields();if(!f)fail('Не найдены оба поля «Тема урока» и «Ссылка на видео».');
    const {root,topic,video}=f;
    const dates=list('input',root).filter(e=>dateKey(e.value));
    const times=list('input',root).filter(e=>/^\d{2}:\d{2}$/.test(e.value));
    if(dates.length!==1||times.length!==1)fail('Не удалось проверить дату и время открытой карточки АльфаCRM.');
    const durationInput=list('input[type="number"]',root).find(e=>+e.value>=15&&+e.value<=240);
    const names=[...new Set(list('a[href*="/customer/view"]',root).map(txt).filter(t=>/[А-Яа-яЁёA-Za-z]{2,}/.test(t)&&t.length>3))];
    const id=root.querySelector('a[href*="/lesson/remove?id="],a[href*="LogSearch%5Bf_entity_id%5D="]')?.href.match(/(?:\bid=|entity_id%5D=)(\d+)/)?.[1]||null;
    return {day:dateKey(dates[0].value),time:times[0].value,duration:durationInput?+durationInput.value:null,student:names.length===1?names[0]:'',id,topic:topic.value,video:video.value};
  }
  function assertAlpha(data,lesson){if(data.day!==lesson.day||data.time!==lesson.time)fail('Открытая карточка АльфаCRM относится к другому времени. Закройте её и повторите.');}
  function calendarDay(){
    const headings=list('h1,h2,h3,h4,.fc-toolbar-title').map(txt).filter(s=>/^\d{1,2}\.\d{1,2}\.\d{4}$/.test(s));
    return headings.length===1?dateKey(headings[0]):null;
  }
  async function alphaOpen(lesson){
    if(location.origin!=='https://codeclassonline.s20.online')fail('Откройте АльфаCRM.');
    if(alphaFields()){const a=alphaRead();assertAlpha(a,lesson);return a;}
    if(!/\/calendar\/index\/?$/.test(location.pathname))fail('Откройте календарь АльфаCRM или нужную карточку.');
    let day=calendarDay();
    if(!day){const dayButton=exactButton(document.body,/^День$/i);if(dayButton)dayButton.click();day=await wait(calendarDay,6000);}
    if(!day)fail('Выберите представление «День» в календаре АльфаCRM.');
    for(let step=0;day!==lesson.day&&step<7;step++){
      const dir=day<lesson.day?'next':'prev';
      const btn=list('button').find(e=>e.classList.contains('fc-'+dir+'-button')||e.getAttribute('aria-label')===dir||e.getAttribute('title')===dir);
      if(!btn)break;
      const old=day;btn.click();day=await wait(()=>{const d=calendarDay();return d&&d!==old?d:null;},5000)||old;
      if(day===old)break;
    }
    if(day!==lesson.day)fail('Откройте дату '+lesson.day+' в календаре АльфаCRM и нажмите ещё раз.');
    const matches=list('a').filter(e=>{const m=txt(e).match(/\b(\d{2}:\d{2})\s*[-–—]\s*(\d{2}:\d{2})\b/);return m&&m[1]===lesson.time;});
    let chosen=matches;
    if(matches.length>1){
      const g=lesson.group.match(/#\s*\d+/)?.[0], n=lesson.student?.split(' ').filter(x=>x.length>=3);
      const byIdentity=matches.filter(e=>(g&&txt(e).includes(g))||(n?.length&&n.every(x=>txt(e).toLowerCase().includes(x.toLowerCase()))));
      if(byIdentity.length===1)chosen=byIdentity;
    }
    if(chosen.length!==1)fail('В АльфаCRM нет единственного занятия на '+lesson.time+'. Откройте нужную карточку вручную.');
    chosen[0].click();
    const open=await wait(()=>findButton(document.body,/^(?:[^\p{L}\p{N}]*\s*)?Открыть$/iu).length===1?findButton(document.body,/^(?:[^\p{L}\p{N}]*\s*)?Открыть$/iu)[0]:null,7000);
    if(!alphaFields()&&open)open.click();
    if(!await wait(alphaFields))fail('Не удалось открыть форму АльфаCRM. Откройте занятие вручную.');
    const data=alphaRead();assertAlpha(data,lesson);return data;
  }
  function explicitEpoch(raw,day){
    const s=clean(raw);let epoch=null;
    if(/^\d{13}$/.test(s))epoch=Number(s);
    else if(/^\d{10}$/.test(s))epoch=Number(s)*1000;
    else if(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(s)){const m=s.match(/\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}(?::\d{2}(?:\.\d+)?)?(?:Z|[+\-]\d{2}:?\d{2})?/);epoch=Date.parse(m[0].replace(' ','T'));}
    else {const dm=s.match(/(\d{1,2})\.(\d{1,2})\.(\d{4}).*?\b(\d{1,2}):(\d{2})/);const tm=s.match(/\b(\d{1,2}):(\d{2})\b/);if(dm)epoch=new Date(+dm[3],+dm[2]-1,+dm[1],+dm[4],+dm[5]).getTime();else if(day&&tm)epoch=Date.parse(day+'T'+tm[1].padStart(2,'0')+':'+tm[2]+':00');}
    return Number.isFinite(epoch)&&epoch>946684800000&&epoch<4102444800000?epoch:null;
  }
  function dateFrom(s){
    const v=clean(s);const now=new Date();
    if(/^(?:today|сегодня)$/i.test(v))return localDay(now);
    if(/^(?:yesterday|вчера)$/i.test(v)){now.setDate(now.getDate()-1);return localDay(now);}
    if(/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(v))return v.slice(0,10);
    if(dateKey(v))return dateKey(v);
    const months=['january','february','march','april','may','june','july','august','september','october','november','december'];
    const ru=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря'];
    let m=v.match(/^([A-Za-z]+)\s+(\d{1,2})(?:,?\s+(\d{4}))?$/);
    if(m){const i=months.findIndex(x=>x.startsWith(m[1].toLowerCase()));if(i>=0)return localDay(new Date(m[3]?+m[3]:now.getFullYear(),i,+m[2]));}
    m=v.match(/^(\d{1,2})\s+([а-яё]+)(?:\s+(\d{4}))?$/i);
    if(m&&ru.includes(m[2].toLowerCase()))return localDay(new Date(m[3]?+m[3]:now.getFullYear(),ru.indexOf(m[2].toLowerCase()),+m[1]));
    return null;
  }
  function meta(nodes,day,duration){
    let start=null, end=null, meetingStart=null, created=null;
    for(const el of nodes){
      for(const a of [...el.attributes]){
        const key=a.name.toLowerCase(), raw=a.value;
        if(/^data-(?:recording-)?(?:start|started)(?:-?(?:at|time|date|timestamp))?$/.test(key))start??=explicitEpoch(raw,day);
        if(/^data-(?:recording-)?(?:end|ended)(?:-?(?:at|time|date|timestamp))?$/.test(key))end??=explicitEpoch(raw,day);
        if(/^data-(?:meeting-)(?:start|started)(?:-?(?:at|time|date|timestamp))?$/.test(key))meetingStart??=explicitEpoch(raw,day);
        if(/^data-(?:recording-)?(?:created)(?:-?(?:at|time|date|timestamp))?$/.test(key))created??=explicitEpoch(raw,day);
        if(['title','aria-label','datetime'].includes(key)){
          const composite=raw+' '+(el.getAttribute('aria-label')||'')+' '+(el.getAttribute('title')||'');
          if(/(?:recording\s+(?:start|started)|начал[оась]\s+записи|запись\s+начата)/i.test(composite))start??=explicitEpoch(raw,day);
          if(/(?:recording\s+(?:end|ended)|окончание записи)/i.test(composite))end??=explicitEpoch(raw,day);
          if(/(?:meeting\s+(?:start|started)|начало встречи)/i.test(composite))meetingStart??=explicitEpoch(raw,day);
          if(/(?:created|создан[ао]?)/i.test(composite)&&!/changed|изменен/i.test(composite))created??=explicitEpoch(raw,day);
        }
      }
      if(el.children.length===0){const t=txt(el);if(/^(?:Recording started|Recording start time|Начало записи|Запись начата)\b/i.test(t))start??=explicitEpoch(t,day);}
    }
    if(start!==null)return {startEpoch:start,startQuality:'exact'};
    if(end!==null&&duration!==null)return {startEpoch:end-duration*60000,startQuality:'estimated'};
    if(meetingStart!==null)return {startEpoch:meetingStart,startQuality:'estimated'};
    if(created!==null&&duration!==null)return {startEpoch:created-duration*60000,startQuality:'estimated'};
    return {startEpoch:null,startQuality:'unknown'};
  }
  function minutes(s){const m=s.match(/^(\d{1,2}):([0-5]\d)(?::([0-5]\d))?$/);return m?m[3]?+m[1]*60 + +m[2]+ +m[3]/60:+m[1]+ +m[2]/60:null;}
  function talkList(){
    if(location.origin!=='https://kvantastica.ktalk.ru')fail('Откройте список записей Толка.');
    const found=new Map();
    for(const a of list('a[href]')){
      const u=new URL(a.href);if(u.origin!==location.origin||!/^\/recordings\/[A-Za-z0-9_-]+\/?$/.test(u.pathname))continue;
      const url=u.origin+u.pathname.replace(/\/$/,'');if(found.has(url))continue;
      const lines=(a.innerText||'').split(/\n/).map(clean).filter(Boolean);
      const nodes=[a,...a.querySelectorAll('*')];const days=lines.map(dateFrom).filter(Boolean);
      const day=days.at(-1)||null;
      const dIndex=lines.findIndex(x=>minutes(x)!==null);
      const duration=dIndex>=0?minutes(lines[dIndex]):null;
      const name=lines.slice(Math.max(0,dIndex+1)).find(x=>!dateFrom(x)&&!/^\+?\d+$/.test(x)&&minutes(x)===null&& !/^Actions menu$/i.test(x))||'Запись без названия';
      let title=name;
      const participants=nodes.map(e=>e.getAttribute('aria-label')||'').filter(x=>/participants|участник/i.test(x)).join(' ')+' '+lines.slice(Math.max(0,dIndex+2)).join(' ');
      found.set(url,{url,title,participants,day,duration,...meta(nodes,day,duration)});
    }
    return [...found.values()].slice(0,80);
  }
  function talkFields(){
    const headings=list('h1,h2,h3,h4,[role="heading"]').filter(e=>/^(?:Edit recording|Редактирование записи|Редактировать запись)$/i.test(txt(e)));
    if(headings.length!==1)return null;
    const root=headings[0].closest('[role="dialog"],dialog,.modal')||(()=>{let p=headings[0].parentElement;for(let i=0;i<6&&p;i++,p=p.parentElement){if(fieldByLabel(p,/^(Title|Название)$/i,'input')&&exactButton(p,/^(Save|Сохранить)$/i))return p;}return null;})();
    if(!root)return null;
    const title=fieldByLabel(root,/^(Title|Название)$/i,'input');
    return title?{root,title}:null;
  }
  async function talkOpen(url){
    if(location.origin!=='https://kvantastica.ktalk.ru'||location.origin+location.pathname.replace(/\/$/,'')!==url)fail('Открылась другая запись Толка.');
    if(!await wait(talkFields,7000)){
      const menu=exactButton(document.body,/^(Actions menu|Меню действий)$/i);
      if(menu){menu.click();const rename=await wait(()=>exactButton(document.body,/^(Rename|Переименовать)$/i),4000);if(rename)rename.click();}
    }
    const f=await wait(talkFields,9000);if(!f)fail('Не удалось найти форму Title в Толке. Откройте «Rename» вручную.');
    return {title:f.title.value,url};
  }
  async function alphaFill({lesson,expected,topic,video}){
    const a=alphaRead();assertAlpha(a,lesson);
    if(expected.id&&a.id!==expected.id)fail('Открылась другая карточка АльфаCRM.');
    if(a.topic!==expected.topic||a.video!==expected.video)fail('Карточка изменилась после проверки. Начните заново.');
    const f=alphaFields();set(f.topic,topic);set(f.video,video);return alphaRead();
  }
  async function talkFill({url,expected,title}){
    const a=await talkOpen(url);if(a.title!==expected)fail('Название записи изменилось после проверки.');
    set(talkFields().title,title);return {title:talkFields().title.value};
  }
  async function alphaSave({lesson,expected,topic,video}){
    const a=alphaRead();assertAlpha(a,lesson);
    if((expected.id&&a.id!==expected.id)||a.topic!==topic||a.video!==video)fail('Поля АльфаCRM изменились. Не сохранено.');
    const f=alphaFields();const b=actionButton(f.root,/^(?:[^\p{L}\p{N}]*\s*)?Сохранить$/iu)||actionButton(f.root.closest('.modal-content,[role="dialog"]')||f.root,/^(?:[^\p{L}\p{N}]*\s*)?Сохранить$/iu);
    if(!b||b.disabled)fail('Не найдена доступная кнопка сохранения АльфаCRM.');
    b.click();
    if(!await wait(()=>!alphaFields(),12000))fail('АльфаCRM не закрыла форму. Проверьте сохранение вручную.');
    return {submitted:true};
  }
  async function talkSave({url,title}){
    const a=await talkOpen(url);if(a.title!==title)fail('Название изменилось. Толк не сохранён.');
    const f=talkFields();const b=actionButton(f.root,/^(Save|Сохранить)$/i);
    if(!b||b.disabled)fail('Не найдена доступная кнопка сохранения Толка.');
    b.click();
    if(!await wait(()=>!talkFields(),12000))fail('Толк не закрыл форму. Проверьте сохранение вручную.');
    return {submitted:true};
  }
  globalThis.__kvantAssistantV2={erpRead,erpFinish,alphaOpen,alphaRead,talkList,talkOpen,alphaFill,talkFill,alphaSave,talkSave};
})();
