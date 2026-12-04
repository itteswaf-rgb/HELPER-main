import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import {drain,enqueue} from '../platform/delivery.mjs';
import {issueSession} from '../platform/core.mjs';
import {openDatabase} from '../tools/local-db.mjs';

const phone='+8801710000111';
const code='Your HELPER reset code is 192837. It expires in 15 minutes.';
const legacy='HELPER: Private Resident submitted an emergency report in Private Area.';
const bindings={TWILIO_SID:'AC'+'a'.repeat(32),TWILIO_TOKEN:'b'.repeat(32),TWILIO_FROM:'HELPER'};
function fixture(t){
 const DB=openDatabase(),env={DB,APP_SECRET:'disposable-f6-fixture-secret-only',...bindings};
 t.after(()=>DB.raw.close());
 let time=Date.now();t.mock.method(Date,'now',()=>time);
 const advance=ms=>{time+=ms;};
 const row=()=>DB.raw.prepare('SELECT * FROM delivery ORDER BY rowid DESC LIMIT 1').get();
 const queue=async(text=code,ttl=900000,to=phone)=> (await enqueue(env,'sms',to,text,ttl)).run();
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network');});
 return {env,DB,advance,row,queue,fetch};
}
const cap=async env=>(await (await worker.fetch(new Request('https://helper.test/api/v2/capabilities'),env)).json()).sms;

test('F6 invalid Twilio configuration remains unconfigured and the local adapter needs no credentials',async t=>{
 const {env,advance,row,queue,fetch}=fixture(t);await queue();
 for(const invalid of [{TWILIO_TOKEN:undefined},{TWILIO_SID:'not-an-account'},{TWILIO_FROM:'longer than eleven'},{TWILIO_FROM:'HELPER\r\n'}]){
  Object.assign(env,bindings,invalid);assert.equal(await cap(env),'unconfigured');
  await drain(env);assert.equal(row().state,'unconfigured');assert.equal(row().attempts,0);advance(60000);
 }
 const sent=[];env.DEV_DELIVERY={send:(...args)=>{sent.push(args);return 'development';}};
 for(const key of Object.keys(bindings))delete env[key];
 assert.equal(await cap(env),'development');await drain(env);
 assert.equal(row().state,'development');assert.deepEqual(sent,[['sms',phone,code]]);assert.equal(fetch.mock.callCount(),0);
});

test('F6 Twilio requests are bounded, preserve OTP, and record acceptance once under concurrent drains',async t=>{
 const {env,advance,row,queue,fetch}=fixture(t);
 fetch.mock.mockImplementation(async()=>Response.json({sid:'SM-fixture',body:code},{status:201}));
 assert.equal(await cap(env),'configured');await queue();advance(1250);
 await Promise.all([drain(env),drain(env)]);
 assert.equal(fetch.mock.callCount(),1);
 const [url,request]=fetch.mock.calls[0].arguments;
 assert.equal(url,'https://api.twilio.com/2010-04-01/Accounts/'+bindings.TWILIO_SID+'/Messages.json');
 assert.equal(request.redirect,'error');assert.ok(request.signal instanceof AbortSignal);
 assert.equal(request.headers.Authorization,'Basic '+btoa(bindings.TWILIO_SID+':'+bindings.TWILIO_TOKEN));
 assert.deepEqual(Object.fromEntries(request.body),{To:phone,From:'HELPER',Body:code,ValidityPeriod:'898'});
 assert.equal(row().state,'accepted');assert.equal(row().attempts,1);
 for(const value of [code,phone,bindings.TWILIO_TOKEN])assert.ok(!JSON.stringify(row()).includes(value));
 await queue('Old announcement with private details',86400000);await drain(env);
 const alert=fetch.mock.calls[1].arguments[1].body;
 assert.equal(alert.get('ValidityPeriod'),'36000');assert.match(alert.get('Body'),/new notification/);
 assert.doesNotMatch(alert.get('Body'),/private/);
});

test('F6 retries explicit 429s with backoff, stops at expiry, and bounds attempts',async t=>{
 const {env,DB,advance,row,queue,fetch}=fixture(t);
 fetch.mock.mockImplementation(async()=>new Response(code,{status:429,headers:{'Retry-After':'90'}}));
 await queue();await drain(env);assert.equal(row().state,'retry');assert.equal(row().next_try-Date.now(),90000);
 advance(89999);await drain(env);assert.equal(fetch.mock.callCount(),1);
 advance(1);
 DB.raw.prepare('UPDATE delivery SET attempts=4 WHERE id=?').run(row().id);
 await drain(env);assert.equal(row().state,'failed');assert.equal(row().attempts,5);
 await queue(code,5000);await drain(env);assert.equal(row().state,'failed');
 await queue(code,1000);advance(1000);await drain(env);assert.equal(row().state,'failed');assert.equal(row().attempts,0);
 assert.equal(fetch.mock.callCount(),3);
});

test('F6 ambiguous provider responses and abandoned leases are never automatically resent',async t=>{
 const {env,DB,advance,row,queue,fetch}=fixture(t);
 const logs=['error','warn','log'].map(name=>t.mock.method(console,name,()=>{}));
 for(const reply of [async()=>{throw Error(code+' '+bindings.TWILIO_TOKEN);},async()=>new Response(code,{status:502}),async()=>new Response(code,{status:408})]){
  fetch.mock.mockImplementation(reply);await queue();await drain(env);assert.equal(row().state,'unconfirmed');
 }
 await queue();DB.raw.prepare("UPDATE delivery SET state='sms_sending',lease='abandoned' WHERE id=?").run(row().id);
 await drain(env);assert.equal(row().state,'unconfirmed');
 await queue();DB.raw.prepare("UPDATE delivery SET state='sending',lease='from-old-worker' WHERE id=?").run(row().id);
 await drain(env);assert.equal(row().state,'unconfirmed');
 advance(60000);await drain(env);assert.equal(fetch.mock.callCount(),3);
 assert.equal(logs.reduce((n,log)=>n+log.mock.callCount(),0),0);
});

test('F6 invalid recipients, legacy contact content and permanent provider rejection stop safely',async t=>{
 const {env,row,queue,fetch}=fixture(t);
 fetch.mock.mockImplementation(async()=>new Response(code,{status:400}));
 await queue(legacy);await drain(env);assert.equal(row().state,'failed');
 await queue(code,900000,'invalid');await drain(env);assert.equal(row().state,'failed');
 assert.equal(fetch.mock.callCount(),0);
 await queue();await drain(env);assert.equal(row().state,'failed');assert.equal(fetch.mock.callCount(),1);
});

test('F6 report and SOS send generic check-ins only with owner opt-in and distinct trusted contacts',async t=>{
 const {env,DB,fetch}=fixture(t),sent=[];
 env.DEV_DELIVERY={send:(channel,to,text)=>{sent.push({channel,to,text});return 'development';}};
 DB.raw.exec("INSERT INTO accounts(id,name,email,phone,password,document_type,status,created) VALUES('owner','Private Resident','owner@example.test','+8801710000190','fixture','fixture','active',1),('other','Other','other@example.test','+8801710000189','fixture','fixture','active',1)");
 const cookie=(await issueSession(env,{id:'owner'},'fixture',false)).cookie.split(';')[0];
 async function post(route,body,expected=200){
  const r=await worker.fetch(new Request('https://helper.test/api/v2/'+route,{method:'POST',headers:{Cookie:cookie,'Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  const result=await r.json();assert.equal(r.status,expected,JSON.stringify(result));return result;
 }
 await post('contacts',{name:'Malformed',phone:'+8801710000114',trusted:'false'},400);
 for(const [name,number,trusted] of [['Trusted one',phone,true],['Duplicate',phone,true],['Saved only','+8801710000112',false]])await post('contacts',{name,phone:number,trusted});
 DB.raw.prepare("INSERT INTO contacts VALUES('different','other','Other trusted','+8801710000113',1)").run();
 const data={title:'Private report',details:'Sensitive narrative for the fixture',area:'Private Area',category:'Fire',landmark:'A private landmark'};
 await post('cases',{...data,sos:true},201);await drain(env);assert.deepEqual(sent,[]);
 await post('preferences',{notifyContacts:true});
 for(const sos of [false,true]){
  await post('cases',{...data,sos},201);await drain(env);
  assert.equal(sent.length,1);assert.equal(sent[0].channel,'sms');assert.equal(sent[0].to,phone);
  assert.match(sent[0].text,/check-in/);assert.doesNotMatch(sent[0].text,/Private Resident|Private Area|narrative|Fire|landmark/i);
  sent.length=0;
 }
 assert.equal(fetch.mock.callCount(),0);
});
