import test from 'node:test';
import assert from 'node:assert/strict';
import {saveAndFinish} from '../workflow.js';
function mock(failAt=''){
  const history=[],lesson={day:'2026-12-23',time:'12:00'},f={topic:'Тема',url:'https://kvantastica.ktalk.ru/recordings/x',title:'Roblox_22'},original={id:'42'},alpha={...lesson,id:'42',topic:f.topic,video:f.url};
  let checks=0;
  const options={lesson,f,original,alfaId:1,talkId:2,erpId:3,checkERP:async()=>{history.push('checkERP');if(++checks===2&&failAt==='changedERP')throw Error('ERP changed');},progress:()=>{},onReportsSaved:()=>history.push('verified'),reloadAlfa:async()=>history.push('freshAlfa'),reloadTalk:async()=>history.push('freshTalk'),rpc:async(id,method)=>{history.push(method);if(method===failAt)throw Error('failure');switch(method){case 'alphaRead':return alpha;case 'alphaOpen':return failAt==='alphaVerify'?{...alpha,topic:'old'}:alpha;case 'talkOpen':return {url:f.url,title:history.includes('freshTalk')&&failAt==='talkVerify'?'old':f.title};case 'erpFinish':return {completed:failAt!=='unconfirmed'};default:return {submitted:true};}}};
  return {options,history};
}
test('save workflow verifies persisted reports before ERP completion',async()=>{
 const {options,history}=mock();assert.equal((await saveAndFinish(options)).complete,true);
 assert.deepEqual(history,['checkERP','alphaRead','talkOpen','alphaSave','freshAlfa','alphaOpen','talkSave','freshTalk','talkOpen','verified','checkERP','erpFinish']);
});
for(const failAt of ['alphaSave','alphaVerify','talkSave','talkVerify','changedERP']){
 test('no completion after '+failAt,async()=>{const {options,history}=mock(failAt);assert.equal((await saveAndFinish(options)).complete,false);assert.ok(!history.includes('erpFinish'));});
}
test('uncertain ERP finish not retried or claimed as success',async()=>{const {options,history}=mock('unconfirmed');const r=await saveAndFinish(options);assert.equal(r.complete,false);assert.match(r.message,/не подтверждён/);assert.equal(history.filter(x=>x==='erpFinish').length,1);});
