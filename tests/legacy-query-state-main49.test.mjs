import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

const source=readFileSync(new URL('../avanza_macro_maestro_v4.user.js',import.meta.url),'utf8');
const slice=(a,b)=>{
  const x=source.indexOf(a), y=source.indexOf(b,x);
  assert.ok(x>=0&&y>x,'missing code block '+a);
  return source.slice(x,y);
};
const routeBody=slice('  function currentChatKey() {','  function storageKey() {');
const restoreBody=slice('  function recoverState() {','  function saveState() {');
const prefix='avanza-v4-meta:';
const path='/c/a0f1c234-1234-4ace-8990-ffffffffffff';
const other='/c/eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
const key=prefix+'chatgpt.com'+path;
const old=(query='?model=gpt-5')=>key+query;
const snapshot=(processId='DIEGO-CHAT-DIPLOMACY',cycles=3,extra={})=>({
  processId,cycles,totalSent:cycles,autoConsented:false,lastPercent:null,
  lastDenominator:null,lastUpdated:'2026-11-25T08:00:00Z',...extra
});
function open(query='',items={},pathname=path){
  const location={hostname:'chatgpt.com',pathname,search:query};
  const chatKey=new Function('location',routeBody+'return currentChatKey();')(location);
  const data=Object.fromEntries(Object.entries(items).map(([k,v])=>[k,typeof v==='string'?v:JSON.stringify(v)]));
  const store={getItem:k=>Object.hasOwn(data,k)?data[k]:null,
    key:i=>Object.keys(data)[i]??null,get length(){return Object.keys(data).length;}};
  const sessionStorage={getItem:()=>null};
  const freshState=()=>({processId:'',cycles:0,totalSent:0,autoConsented:false,lastPercent:null});
  const safeId=v=>String(v||'').replace(/[^A-Za-z0-9._:-]/g,'-').replace(/-+/g,'-').slice(0,96);
  const storageKey=()=>prefix+chatKey;
  return new Function('localStorage','sessionStorage','chatKey','location','SESSION_PREFIX',
    'storageKey','freshState','safeId',restoreBody+'return recoverState();')
    (store,sessionStorage,chatKey,location,prefix,storageKey,freshState,safeId);
}
test('complete candidate script compiles',()=>assert.doesNotThrow(()=>new Function(source)));
test('stable chat key ignores model/UI query flags',()=>{
  const base='chatgpt.com'+path;
  assert.equal(new Function('location',routeBody+'return currentChatKey();')(
    {hostname:'chatgpt.com',pathname:path,search:'?model=gpt-6'}),base);
});
test('recover prior 4.9.0 stored cycles even when UI query flag changed',()=>{
  const x=open('?model=gpt-6',{[old('?model=gpt-5')]:snapshot()});
  assert.equal(x.processId,'DIEGO-CHAT-DIPLOMACY');
  assert.equal(x.cycles,3); assert.equal(x.totalSent,3);
  assert.equal(x.lastPercent,null); assert.equal(x.autoConsented,false);
});
test('an in-flight ticket is preserved to prevent duplicate send after update',()=>{
  const x=open('',{[old()]:snapshot('DIEGO-CHAT-DIPLOMACY',7,{inFlightTicket:'AVZ4-original',inFlightSentAt:1234})});
  assert.equal(x.inFlightTicket,'AVZ4-original');assert.equal(x.cycles,7);
});
test('new stable snapshot beats any older query-scoped state',()=>{
  const x=open('?model=gpt-6',{[key]:snapshot('DIEGO-CHAT-DIPLOMACY',12),[old()]:snapshot('OTHER',1)});
  assert.equal(x.processId,'DIEGO-CHAT-DIPLOMACY');assert.equal(x.cycles,12);
});
test('same-owner prior variants consolidate without double counting or replacing owner',()=>{
  const a=snapshot('DIEGO-CHAT-DIPLOMACY',7,{lastUpdated:'2026-11-25T08:00:00Z'});
  const b=snapshot('DIEGO-CHAT-DIPLOMACY',9,{lastUpdated:'2026-11-26T08:00:00Z'});
  const x=open('',{[old('?model=a')]:a,[old('?model=b')]:b});
  assert.equal(x.processId,'DIEGO-CHAT-DIPLOMACY');assert.equal(x.cycles,9);
  assert.equal(x.totalSent,9);assert.equal(x.autoConsented,false);
});
test('different canonical process IDs fail closed without merging ownership',()=>{
  const x=open('',{[old('?model=a')]:snapshot('OTHER',10),[old('?model=b')]:snapshot('DIEGO-CHAT-DIPLOMACY',30)});
  assert.equal(x.processId,''); assert.equal(x.blocker,'PROCESS_ID_CONFLICT');
  assert.equal(x.autoConsented,false);assert.equal(x.cycles,0);
});
test('two uncertain in-flight sends fail closed instead of choosing one',()=>{
  const a=snapshot('DIEGO-CHAT-DIPLOMACY',7,{inFlightTicket:'AVZ4-A'});
  const b=snapshot('DIEGO-CHAT-DIPLOMACY',8,{inFlightTicket:'AVZ4-B'});
  const x=open('',{[old('?model=a')]:a,[old('?model=b')]:b});
  assert.equal(x.blocker,'PROCESS_ID_CONFLICT');assert.equal(x.autoConsented,false);
});
test('foreign conversation state is never imported into this chat',()=>{
  const foreign=prefix+'chatgpt.com'+other+'?model=gpt-5';
  const x=open('',{[foreign]:snapshot('OTHER',88)});
  assert.equal(x.cycles,0);assert.equal(x.processId,'');
});
test('malformed prior state does not cause fabricated owner or progress',()=>{
  const x=open('',{[old()]:'{not_json'});
  assert.equal(x.cycles,0);assert.equal(x.processId,'');
});
test('unnamed chat never imports established conversation history',()=>{
  const x=open('?model=gpt-6',{[old()]:snapshot('OTHER',55)},'/');
  assert.equal(x.cycles,0);assert.equal(x.processId,'');
});

test('old 4.9 key after a leading utm parameter keeps cycles',()=>{
  // 4.9.0 stripped '?utm_source=abc' and left '&model=gpt-6'.
  const x=open('?model=gpt-6',{[key+'&model=gpt-6']:snapshot('DIEGO-CHAT-DIPLOMACY',17)});
  assert.equal(x.processId,'DIEGO-CHAT-DIPLOMACY');
  assert.equal(x.cycles,17);
  assert.equal(x.totalSent,17);
});
test('provisional in-flight ticket cannot override a different canonical owner',()=>{
  const canonical=snapshot('DIEGO-CHAT-DIPLOMACY',17);
  const ticket=snapshot('CHAT-PROVISIONAL',5,
    {inFlightTicket:'AVZ4-old',inFlightSentAt:5555});
  const x=open('',{[old('?model=a')]:canonical,[old('?model=b')]:ticket});
  assert.equal(x.processId,'');
  assert.equal(x.blocker,'PROCESS_ID_CONFLICT');
  assert.equal(x.autoConsented,false);
  assert.equal(x.cycles,0);
});
test('legacy prefix must terminate at a query separator, not a neighboring chat ID',()=>{
  const x=open('',{[key+'different?model=gpt-6']:snapshot('OTHER',77)});
  assert.equal(x.processId,'');
  assert.equal(x.cycles,0);
});
