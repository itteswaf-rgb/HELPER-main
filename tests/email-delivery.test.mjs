import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import worker from '../worker.mjs';
import {challenge} from '../platform/auth.mjs';
import {drain,enqueue} from '../platform/delivery.mjs';
import {openDatabase,root} from '../tools/local-db.mjs';

const destination='recipient@example.test';
const sensitive='Code 192837. https://helper.test/workspace.html#reset/private-token';
const providerId='123e4567-e89b-12d3-a456-426614174000';
const bindings={RESEND_API_KEY:'re_fixture_only',EMAIL_FROM:'HELPER <mail@example.test>'};
function fixture(t){
 const DB=openDatabase(),env={DB,APP_SECRET:'disposable-f7-fixture-secret-only',...bindings};
 t.after(()=>DB.raw.close());
 const row=()=>DB.raw.prepare('SELECT * FROM delivery ORDER BY rowid DESC LIMIT 1').get();
 const receipt=()=>DB.raw.prepare('SELECT * FROM email_acceptance').get();
 const queue=async(ttl)=> (await enqueue(env,'email',destination,sensitive,ttl)).run();
 let time=Date.now();t.mock.method(Date,'now',()=>time);
 const advance=ms=>{time+=ms;};
 return {env,DB,row,receipt,queue,advance};
}
const cap=async env=>(await (await worker.fetch(new Request('https://helper.test/api/v2/capabilities'),env)).json()).mail;

test('F7 incomplete or invalid bindings stay unconfigured without an outbound request',async t=>{
 const {env,row,queue,advance}=fixture(t);
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network');});
 await queue();
 for(const config of [{EMAIL_FROM:undefined},{EMAIL_FROM:'first@example.test, second@example.test'},{EMAIL_FROM:'mail@example.test\r\nBcc: x@example.test'},{RESEND_API_KEY:'re_fixture with whitespace',EMAIL_FROM:bindings.EMAIL_FROM}]){
  Object.assign(env,bindings,config);
  await drain(env);assert.equal(await cap(env),'unconfigured');
  assert.equal(row().state,'unconfigured');assert.equal(row().attempts,0);advance(60000);
 }
 assert.equal(fetch.mock.callCount(),0);
});

test('F7 local mailbox takes precedence and challenge content stays out of the queue plaintext',async t=>{
 const {env,DB,row,receipt}=fixture(t),sent=[];
 env.DEV_DELIVERY={send:(...args)=>{sent.push(args);return 'development';}};
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected network');});
 DB.raw.prepare("INSERT INTO accounts(id,name,email,phone,password,document_type,created) VALUES('owner','Owner',?,?,?,'fixture',?)").run(destination,'fixture','fixture',Date.now());
 const id=await challenge(env,{id:'owner'},'verify:email','email',destination,'https://helper.test');
 assert.equal(await cap(env),'development');assert.equal(row().valid_until-Date.now(),900000);
 await drain(env);
 assert.equal(sent.length,1);assert.deepEqual(sent[0].slice(0,2),['email',destination]);
 assert.match(sent[0][2],new RegExp('#verify/'+id+'/\\d{6}'));
 for(const secret of [destination,id,sent[0][2]])assert.ok(!JSON.stringify(row()).includes(secret));
 assert.equal(row().state,'development');assert.equal(receipt(),undefined);assert.equal(fetch.mock.callCount(),0);
});

test('F7 provider acknowledgement stores only its ID and never promotes acceptance to delivery',async t=>{
 const {env,row,receipt,queue,DB}=fixture(t);await queue();
 assert.equal(await cap(env),'configured');
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({id:providerId,extra:sensitive}));
 await Promise.all([drain(env),drain(env)]);
 assert.equal(fetch.mock.callCount(),1);
 const [url,request]=fetch.mock.calls[0].arguments;
 assert.equal(url,'https://api.resend.com/emails');assert.equal(request.redirect,'manual');assert.ok(request.signal instanceof AbortSignal);
 assert.equal(request.headers.Authorization,'Bearer '+bindings.RESEND_API_KEY);
 assert.equal(request.headers['Idempotency-Key'],row().id);
 assert.deepEqual(JSON.parse(request.body),{from:bindings.EMAIL_FROM,to:[destination],subject:'HELPER notification',text:sensitive});
 assert.equal(row().state,'accepted');assert.equal(receipt().provider_message_id,providerId);
 assert.equal(receipt().accepted_at,Date.now());
 for(const value of [sensitive,destination,bindings.RESEND_API_KEY])assert.ok(!JSON.stringify([row(),receipt()]).includes(value));
 DB.raw.prepare('DELETE FROM delivery WHERE id=?').run(row().id);assert.equal(receipt(),undefined);
});

test('F7 transient responses and network errors retry with a stable idempotency key and provider backoff',async t=>{
 const {env,row,queue,advance,receipt}=fixture(t);await queue();
 let sends=0;
 const fetch=t.mock.method(globalThis,'fetch',async()=>{
  if(++sends===1)return new Response(sensitive,{status:429,headers:{'Retry-After':'90'}});
  if(sends===2)throw Error(sensitive);
  if(sends===3)return Response.json({name:'concurrent_idempotent_requests'},{status:409});
  return Response.json({id:providerId});
 });
 const error=t.mock.method(console,'error',()=>{}),warn=t.mock.method(console,'warn',()=>{}),log=t.mock.method(console,'log',()=>{});
 await drain(env);assert.equal(row().state,'retry');assert.equal(row().next_try-Date.now(),90000);assert.equal(receipt(),undefined);
 advance(89999);await drain(env);assert.equal(sends,1);
 for(let i=0;i<3;i++){advance(row().next_try-Date.now());await drain(env);}
 assert.equal(row().state,'accepted');assert.equal(row().attempts,4);assert.equal(receipt().provider_message_id,providerId);
 assert.ok(fetch.mock.calls.every(c=>c.arguments[1].headers['Idempotency-Key']===row().id));
 assert.equal(error.mock.callCount()+warn.mock.callCount()+log.mock.callCount(),0);
});

test('F7 rejects permanent failures, stops at expiry or retry limit, and tolerates an absent provider ID',async t=>{
 const {env,DB,row,receipt,queue,advance}=fixture(t);
 let response;
 const fetch=t.mock.method(globalThis,'fetch',async()=>response.clone());
 for(const status of [401,422,409,302]){
  response=Response.json({name:'invalid_idempotent_request',message:sensitive},{status});
  await queue();await drain(env);assert.equal(row().state,'failed');assert.equal(receipt(),undefined);
 }
 await queue(1);advance(1);await drain(env);assert.equal(row().state,'failed');assert.equal(row().attempts,0);assert.equal(fetch.mock.callCount(),4);
 await queue(5000);response=new Response('',{status:500});await drain(env);assert.equal(row().state,'failed');
 await queue();DB.raw.prepare('UPDATE delivery SET attempts=7 WHERE id=?').run(row().id);
 await drain(env);assert.equal(row().state,'failed');assert.equal(row().attempts,8);
 response=new Response('malformed success response',{status:200});await queue();await drain(env);
 assert.equal(row().state,'accepted');assert.equal(receipt(),undefined);
});

test('F7 additive migration preserves pre-existing queue rows and creates no historical acknowledgements',()=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'helper-f7-upgrade-')),file=path.join(dir,'fixture.sqlite');
 let db=new DatabaseSync(file);
 for(const source of ['schema.sql','migrations/0001_platform.sql','migrations/0002_operations.sql','migrations/0003_responder_operations.sql'])db.exec(fs.readFileSync(path.join(root,source),'utf8'));
 db.exec("INSERT INTO delivery(id,channel,recipient_enc,body_enc,state,next_try,valid_until,created) VALUES('legacy','email','sealed','sealed','accepted',1,2,1)");
 const before=db.prepare('SELECT * FROM delivery').get();db.close();
 for(const _ of [1,2]){
  db=openDatabase(file).raw;
  try{
   assert.deepEqual(db.prepare('SELECT * FROM delivery').get(),before);
   assert.equal(db.prepare('SELECT count(*) AS n FROM email_acceptance').get().n,0);
   assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  }finally{db.close();}
 }
 assert.equal(fs.readdirSync(dir).filter(name=>name.includes('.before-')).length,1);
});
