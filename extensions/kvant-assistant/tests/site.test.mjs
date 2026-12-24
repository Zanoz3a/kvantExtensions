import test from 'node:test';
import assert from 'node:assert/strict';
import {createRequire} from 'node:module';
import {readFileSync} from 'node:fs';
const require=createRequire(import.meta.url);
const {JSDOM}=require('jsdom');
const source=readFileSync(new URL('../site.js',import.meta.url),'utf8');
function fixture(markup,url){
  const d=new JSDOM(markup,{url,runScripts:'outside-only'});
  const w=d.window;
  w.HTMLElement.prototype.getClientRects=function(){return [{width:100,height:20}]};
  Object.defineProperty(w.HTMLElement.prototype,'innerText',{get(){return this.textContent}});
  w.eval(source);
  return {dom:d,api:w.__kvantAssistantV2};
}
const lesson={day:'2026-12-23',time:'12:00'};
test('ERP reads selected individual lesson, not schedule',()=>{
  const {dom,api}=fixture('<div class="block block-themed"><div class="block-header"><h3>Курс: Нейросети Квантастика <div>Урок (1 из 80): 1 урок</div></h3><div class="block-options">Группа: — <div>23.12.2026 12:00</div></div></div></div>','https://erp.kvantastica.ru/admin/teacher-study/123');
  const v=api.erpRead();assert.equal(v.id,'123');assert.equal(v.day,lesson.day);assert.equal(v.time,lesson.time);assert.equal(v.topic,'Урок: (1 из 80) 1 урок');assert.equal(v.group,'—');dom.window.close();
});
const alphaMarkup='<div role="dialog"><form><input value="23.12.2026"><input value="12:00"><input type="number" value="60"><a href="/teacher/1/customer/view?id=1">Иванов Иван Иванович</a><label for="comment">Комментарий</label><textarea id="comment">не менять</textarea><label for="topic">Тема урока</label><textarea id="topic"></textarea><label for="video">Ссылка на видео урока</label><textarea id="video" placeholder="Ссылка на видео..."></textarea><a href="/teacher/1/lesson/remove?id=42">Удалить</a><button type="button">Сохранить</button></form></div>';
test('Alfa draft changes only two fields',async()=>{
  const {dom,api}=fixture(alphaMarkup,'https://codeclassonline.s20.online/teacher/1/calendar/index');
  let clicks=0;dom.window.document.querySelector('button').addEventListener('click',()=>clicks++);
  const a=api.alphaRead();assert.equal(a.student,'Иванов Иван Иванович');assert.equal(a.id,'42');
  await api.alphaFill({lesson,expected:a,topic:'Новая тема',video:'https://kvantastica.ktalk.ru/recordings/test'});
  assert.equal(api.alphaRead().topic,'Новая тема');assert.equal(dom.window.document.getElementById('comment').value,'не менять');assert.equal(clicks,0);dom.window.close();
});
test('Alfa rejects incorrect date and edited draft',async()=>{
  const {dom,api}=fixture(alphaMarkup,'https://codeclassonline.s20.online/teacher/1/calendar/index');
  const a=api.alphaRead();await assert.rejects(api.alphaFill({lesson:{...lesson,time:'13:00'},expected:a,topic:'a',video:'b'}),/другому времени/);
  dom.window.document.getElementById('topic').value='ручная правка';
  await assert.rejects(api.alphaFill({lesson,expected:a,topic:'a',video:'b'}),/изменилась/);dom.window.close();
});
test('Talk distinguishes explicit recording start from changed timestamp',()=>{
  const markup='<a href="/recordings/a" data-recording-started-at="2026-12-23T09:05:00Z">58:30\nНейросети_Иван\nToday</a><a href="/recordings/b" title="Changed 16:59">59:00\nNew recording\nToday</a>';
  const {dom,api}=fixture(markup,'https://kvantastica.ktalk.ru/content/artifacts/recordings');
  const result=api.talkList();assert.equal(result.length,2);assert.equal(result[0].startQuality,'exact');assert.equal(result[0].startEpoch,Date.parse('2026-12-23T09:05:00Z'));assert.equal(result[1].startQuality,'unknown');assert.equal(result[0].title,'Нейросети_Иван');dom.window.close();
});
test('Talk draft leaves description and save untouched',async()=>{
  const {dom,api}=fixture('<div role="dialog"><h2>Edit recording</h2><label for="title">Title</label><input id="title" value="New recording"><label for="desc">Description</label><textarea id="desc">Keep</textarea><button>Save</button><button>Cancel</button></div>','https://kvantastica.ktalk.ru/recordings/test?edit=open');
  let clicks=0;dom.window.document.querySelector('button').addEventListener('click',()=>clicks++);
  await api.talkFill({url:'https://kvantastica.ktalk.ru/recordings/test',expected:'New recording',title:'Нейросети_Иван'});
  assert.equal(dom.window.document.getElementById('title').value,'Нейросети_Иван');assert.equal(dom.window.document.getElementById('desc').value,'Keep');assert.equal(clicks,0);dom.window.close();
});
const erpMarkup='<div class="block"><div class="block-header">Курс: Roblox <div>Урок (1 из 80): Введение</div><div>Группа: #22 23.12.2026 12:00</div></div></div>';
test('ERP finish clicks exact action only after identity check and detects completed status',async()=>{
  const {dom,api}=fixture(erpMarkup+'<button>Завершить урок</button><button>Удалить</button>','https://erp.kvantastica.ru/admin/teacher-study/123');
  const doc=dom.window.document;let clicks=0;
  doc.querySelector('button').addEventListener('click',()=>{clicks++;doc.querySelector('button').remove();doc.body.insertAdjacentHTML('beforeend','<span class="status">Урок завершён</span>');});
  const l=api.erpRead();
  await assert.rejects(api.erpFinish({...l,id:'124'}),/другой урок/);
  assert.equal(clicks,0);
  assert.equal((await api.erpFinish(l)).completed,true);
  assert.equal(clicks,1);
  assert.equal((await api.erpFinish(l)).already,true);
  assert.equal(clicks,1);dom.window.close();
});
test('ERP rejects ambiguous completion controls',async()=>{
  const {dom,api}=fixture(erpMarkup+'<button>Завершить урок</button><button>Завершить урок</button>','https://erp.kvantastica.ru/admin/teacher-study/123');
  let clicked=0;for(const b of dom.window.document.querySelectorAll('button'))b.addEventListener('click',()=>clicked++);
  await assert.rejects(api.erpFinish(api.erpRead()),/единственная|единственную/);assert.equal(clicked,0);dom.window.close();
});
test('ERP handles an explicit completion confirmation dialog',async()=>{
  const {dom,api}=fixture(erpMarkup+'<button>Завершить урок</button>','https://erp.kvantastica.ru/admin/teacher-study/123');
  const doc=dom.window.document;let confirms=0;
  doc.querySelector('button').addEventListener('click',()=>{
    doc.body.insertAdjacentHTML('beforeend','<div role="dialog"><p>Вы хотите завершить урок?</p><button>Да, завершить урок</button><button>Отмена</button></div>');
    doc.querySelector('[role=dialog] button').addEventListener('click',()=>{confirms++;doc.querySelector('[role=dialog]').remove();doc.body.insertAdjacentHTML('beforeend','<span>Урок завершён</span>');});
  });
  assert.equal((await api.erpFinish(api.erpRead())).completed,true);assert.equal(confirms,1);dom.window.close();
});
test('Alfa saves via input submit and waits for form to close',async()=>{
  const {dom,api}=fixture(alphaMarkup.replace('<button type="button">Сохранить</button>','<input type="submit" value="Сохранить">'),'https://codeclassonline.s20.online/teacher/1/calendar/index');
  const a=api.alphaRead();let clicks=0;
  dom.window.document.querySelector('input[type=submit]').addEventListener('click',e=>{e.preventDefault();clicks++;dom.window.document.querySelector('[role=dialog]').remove();});
  assert.equal((await api.alphaSave({lesson,expected:a,topic:'',video:''})).submitted,true);
  assert.equal(clicks,1);dom.window.close();
});
