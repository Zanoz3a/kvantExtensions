export const ERP = 'https://erp.kvantastica.ru';
export const ALFA = 'https://codeclassonline.s20.online';
export const TALK = 'https://kvantastica.ktalk.ru';
export const LATE = 15;
export function norm(s) { return String(s ?? '').replace(/\s+/g, ' ').trim(); }
export function canonicalName(s) { return norm(s).toLowerCase().replace(/ё/g,'е').replace(/[^\p{L}\p{N} ]/gu,' ').replace(/ +/g,' ').trim(); }
export function dateKey(s) {
  const m = String(s).match(/\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/);
  if (!m) return null;
  const [d,mo,y] = m.slice(1).map(Number), t = new Date(Date.UTC(y,mo-1,d));
  if (t.getUTCDate()!==d || t.getUTCMonth()!==mo-1 || t.getUTCFullYear()!==y) return null;
  return t.toISOString().slice(0,10);
}
export function dayDisplay(k) { return k ? k.split('-').reverse().join('.') : '—'; }
export function tzParts(epoch, zone) {
  const parts = new Intl.DateTimeFormat('en-CA', {timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(epoch);
  return Object.fromEntries(parts.filter(p=>p.type!=='literal').map(p=>[p.type,p.value]));
}
export function epochAt(day, clock, zone) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(day ?? '') || !/^\d{2}:\d{2}$/.test(clock ?? '')) return null;
  const [y,m,d]=day.split('-').map(Number),[h,mi]=clock.split(':').map(Number);
  if(h>23||mi>59)return null;
  const target=Date.UTC(y,m-1,d,h,mi);let x=target;
  for(let i=0;i<4;i++){
    const a=tzParts(x,zone), utc=Date.UTC(+a.year,+a.month-1,+a.day,+a.hour,+a.minute,+a.second);
    if(utc===target)break;
    x+=target-utc;
  }
  const a=tzParts(x,zone);
  if([+a.year,+a.month,+a.day,+a.hour,+a.minute].join()!==[y,m,d,h,mi].join())return null;
  return x;
}
export function dayAt(epoch, zone) { const a=tzParts(epoch,zone); return [a.year,a.month,a.day].join('-'); }
export function clockAt(epoch, zone) { const a=tzParts(epoch,zone);return a.hour+':'+a.minute; }
export function validRecording(url) {
  try {const u=new URL(url); return u.origin===TALK && /^\/recordings\/[A-Za-z0-9_-]+\/?$/.test(u.pathname) ? u.origin+u.pathname.replace(/\/$/,''):null;}catch{return null;}
}
export function firstName(fio) {
  const p=norm(fio).split(' ').filter(Boolean);
  return p.length>1 ? p[1] : p[0] || '';
}
export function groupNo(group) {return norm(group).match(/#\s*(\d+)/)?.[1] || '';}
export function recordingTitle(lesson, alpha) {
  const course=norm(lesson.course);
  const group=norm(lesson.group);
  const suffix=group && !/^[—–-]+$/.test(group) ? groupNo(group) || group : firstName(alpha.student || lesson.student);
  return course && suffix ? course+'_'+suffix : '';
}
function nameOverlap(record, student) {
  const a=canonicalName(record.title+' '+(record.participants||''));
  const tokens=canonicalName(student).split(' ').filter(t=>t.length>=3);
  return tokens.filter(t=>a.split(' ').includes(t)).length;
}
export function rankRecords(records, lesson, alpha, zone, localZone) {
  const start=epochAt(lesson.day,lesson.time,zone);
  if(start===null)throw new Error('Не удалось определить время урока.');
  const expected=validRecording(alpha.video), group=groupNo(lesson.group), localDay=dayAt(start,localZone);
  const endDay=dayAt(start+(alpha.duration||90)*60000,localZone);
  return records.filter(r=>validRecording(r.url)).map(r=>{
    const url=validRecording(r.url), exact=url===expected;
    const delta=Number.isFinite(r.startEpoch)?Math.round((r.startEpoch-start)/60000):null;
    const dateMatch=!r.day||r.day===localDay||r.day===endDay;
    const overlap=nameOverlap(r,alpha.student||lesson.student);
    const groupMatch=Boolean(group && new RegExp('(?:#|_)\\s*'+group+'(?!\\d)').test(r.title));
    const dur=Number.isFinite(r.duration)?Math.abs(r.duration-(alpha.duration||60)):null;
    const near=delta!==null&&delta>=-15&&delta<=LATE;
    const score=(exact?1000:0)+(near&&r.startQuality==='exact'?200:0)+(dateMatch?40:-120)+(delta!==null?Math.max(-100,70-Math.abs(delta)):0)+(overlap?Math.min(overlap,2)*16:0)+(groupMatch?30:0)+(dur!==null?Math.max(-30,18-dur/2):0);
    return {...r,url,exact,delta,dateMatch,overlap,groupMatch,near,score};
  }).filter(r=>r.exact||(r.dateMatch && (r.delta===null||Math.abs(r.delta)<=180))).sort((a,b)=>b.score-a.score);
}
export function confidence(ranked) {
  if(!ranked.length)return {auto:false,reason:'Подходящих записей не найдено.'};
  const top=ranked[0], next=ranked[1];
  if(top.delta!==null && Math.abs(top.delta)>LATE) return {auto:false,reason:'Начало записи отличается от урока более чем на 15 минут.'};
  if(top.exact && top.delta!==null && top.startQuality==='exact')return {auto:true,reason:'Ссылка уже совпадает с карточкой АльфаCRM.'};
  if(top.delta===null || top.startQuality!=='exact')return {auto:false,reason:'Толк не показал подтверждённое время начала записи. Выберите запись вручную.'};
  if(!top.near)return {auto:false,reason:'Запись вне допустимого интервала.'};
  if(next && !top.exact && (next.near || top.score-next.score<35))return {auto:false,reason:'Есть несколько подходящих записей. Нужен выбор.'};
  return {auto:true,reason:'Единственная запись в пределах 15 минут.'};
}
