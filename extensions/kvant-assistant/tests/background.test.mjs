import test from 'node:test';
import assert from 'node:assert/strict';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
const script=readFileSync(new URL('../background.js',import.meta.url),'utf8');
function setup(){
  let connect,receive,disconnect,number=100;
  const removed=[],answers=[];
  const port={name:'kvant-panel',onMessage:{addListener(f){receive=f}},onDisconnect:{addListener(f){disconnect=f}},postMessage(m){answers.push(m)}};
  const chrome={sidePanel:{setPanelBehavior:async()=>{}},runtime:{onConnect:{addListener(f){connect=f}}},tabs:{create:async()=>({id:++number}),remove:async id=>removed.push(id)}};
  vm.runInNewContext(script,{chrome,console,Promise,Set,Boolean,Error});
  connect(port);
  return {receive,disconnect,removed,answers};
}
const tick=()=>new Promise(r=>setTimeout(r,5));
test('only extension-created tabs close after cleanup',async()=>{
  const t=setup();await t.receive({id:1,action:'create',url:'https://example.test'});
  await t.receive({id:2,action:'create',url:'https://example.test'});
  await t.receive({id:3,action:'cleanup'});
  assert.deepEqual(t.removed,[101,102]);assert.equal(t.answers[2].ok,true);
});
test('disconnect closes owned tabs when no draft exists',async()=>{
  const t=setup();await t.receive({id:1,action:'create',url:'https://example.test'});t.disconnect();await tick();
  assert.deepEqual(t.removed,[101]);
});
test('disconnect and cleanup preserve potentially unsaved forms',async()=>{
  const t=setup();await t.receive({id:1,action:'create',url:'https://example.test'});
  await t.receive({id:2,action:'preserve',value:true});await t.receive({id:3,action:'cleanup'});
  assert.equal(t.answers[2].ok,false);t.disconnect();await tick();assert.deepEqual(t.removed,[]);
});
