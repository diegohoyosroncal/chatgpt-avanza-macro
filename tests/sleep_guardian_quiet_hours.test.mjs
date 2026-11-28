import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const source=fs.readFileSync(new URL('../avanza_macro_maestro_v4.user.js',import.meta.url),'utf8');
function section(a,b){const i=source.indexOf(a),j=source.indexOf(b,i);assert.ok(i>=0&&j>i);return source.slice(i,j);}
const quiet=new Function('now',section('  function quietHoursActive(','  function showQuietHours()')+'return quietHoursActive;')(()=>0);
test('syntax and Lima quiet hours, every minute of a full week',()=>{
  assert.doesNotThrow(()=>new Function(source));
  for(let m=0;m<10080;m++){
    const stamp=Date.UTC(2026,10,23,5,0)+m*60000;
    const p=m%1440;
    assert.equal(quiet(new Date(stamp)),p>=1350||p<360,'minute '+m);
  }
  assert.equal(quiet(new Date(NaN)),true);
});
const claim=section('  async function claimAndSend(','  async function deliver(');
async function scenario(values,{lock=false,lockGranted=true,foreign=false,renew=true,prior='',sentAt=0,throwClick=false}={}){
  let calls=0,clicks=0,saves=[],state={inFlightTicket:prior,inFlightSentAt:sentAt};
  const gate=()=>values[Math.min(calls++,values.length-1)];
  const fn=new Function('quietHoursActive','localStorage','storageKey','renewLease','state','now','saveState','navigator','chatKey',claim+'return claimAndSend;')(gate,{getItem:()=>JSON.stringify(foreign?{inFlightTicket:'other'}:{})},()=> 'key',()=>renew,state,()=>123,()=>saves.push({...state}),lock?{locks:{request:async(n,o,cb)=>cb(lockGranted?{}:null)}}:{},'test');
  let result;try{result=await fn({click:()=>{clicks++;if(throwClick)throw Error('mock click failed');}},'ticket');}catch(e){result='throw';}
  return {result,clicks,saves:saves.length,ticket:state.inFlightTicket,sentAt:state.inFlightSentAt};
}
const cases=[
 ['night before write',[true],{}, {result:'quiet-hours',clicks:0,saves:0,ticket:'',sentAt:0}],
 ['night after lease',[false,true],{}, {result:'quiet-hours',clicks:0,saves:0,ticket:'',sentAt:0}],
 ['night after write-ahead',[false,false,true],{}, {result:'quiet-hours',clicks:0,saves:2,ticket:'',sentAt:0}],
 ['restore preexisting ticket',[false,false,true],{prior:'original',sentAt:19}, {result:'quiet-hours',clicks:0,saves:2,ticket:'original',sentAt:19}],
 ['daytime mocked click',[false],{}, {result:true,clicks:1,saves:1,ticket:'ticket',sentAt:123}],
 ['night with Web Lock',[true],{lock:true}, {result:'quiet-hours',clicks:0,saves:0,ticket:'',sentAt:0}],
 ['lock denied',[false],{lock:true,lockGranted:false}, {result:false,clicks:0,saves:0,ticket:'',sentAt:0}],
 ['foreign ticket',[false],{foreign:true}, {result:false,clicks:0,saves:0,ticket:'',sentAt:0}],
 ['lease denied',[false],{renew:false}, {result:false,clicks:0,saves:0,ticket:'',sentAt:0}],
 ['click failure retains write-ahead',[false],{throwClick:true}, {result:'throw',clicks:1,saves:1,ticket:'ticket',sentAt:123}],
];
for(const [name,values,options,expected] of cases)test(name,async()=>assert.deepEqual(await scenario(values,options),expected));
test('READY is held; WAITING remains able to reconcile existing receipts',()=>{
  const tick=section('  async function tick() {','  function toggle() {');
  assert.ok(tick.indexOf('if (phase === STATES.READY && quietHoursActive())')<tick.indexOf('await deliver('));
  assert.ok(tick.includes('if (!pending.receiptSeen)'));
});
