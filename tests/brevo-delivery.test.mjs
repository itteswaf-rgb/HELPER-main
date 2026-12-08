import test from 'node:test';
import assert from 'node:assert/strict';
import {openDatabase} from '../tools/local-db.mjs';
import {drain,enqueue,emailCapability} from '../platform/delivery.mjs';

const fakeKey='xkeysib-'+'A'.repeat(40);
function fixture(t){
 const DB=openDatabase(),env={DB,APP_SECRET:'disposable brevo fixture secret only 2026',EMAIL_PROVIDER:'brevo',BREVO_API_KEY:fakeKey,BREVO_FROM_EMAIL:'owner@example.test'};
 t.after(()=>DB.raw.close());
 const queue=async()=> (await enqueue(env,'email','recipient@example.test','Your HELPER verify code is 123456. It expires in 15 minutes.',900000)).run();
 const row=()=>DB.raw.prepare('SELECT * FROM delivery ORDER BY rowid DESC LIMIT 1').get();
 return {DB,env,queue,row};
}

test('Brevo provider fails closed for missing or malformed configuration and keeps local mailbox',async t=>{
 const {env,queue,row}=fixture(t);await queue();
 const fetch=t.mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected outbound call');});
 for(const change of [{BREVO_API_KEY:undefined},{BREVO_FROM_EMAIL:'invalid'},{BREVO_FROM_EMAIL:'owner@example.test\r\nBcc: x@example.test'},{EMAIL_PROVIDER:'unknown'}]){
  Object.assign(env,{BREVO_API_KEY:fakeKey,BREVO_FROM_EMAIL:'owner@example.test',EMAIL_PROVIDER:'brevo'},change);
  assert.equal(emailCapability(env),'unconfigured');await drain(env);assert.equal(row().state,'unconfigured');
  env.DB.raw.prepare('UPDATE delivery SET next_try=? WHERE id=?').run(Date.now(),row().id);
 }
 assert.equal(fetch.mock.callCount(),0);
 env.DEV_DELIVERY={send:()=> 'development'};assert.equal(emailCapability(env),'development');
});

test('Brevo accepts one idempotent email and stores provider acceptance without claiming delivery',async t=>{
 const {DB,env,queue,row}=fixture(t);await queue();
 const fetch=t.mock.method(globalThis,'fetch',async()=>Response.json({messageId:'<fixture.123@relay.example.test>'},{status:201}));
 await Promise.all([drain(env),drain(env)]);
 assert.equal(fetch.mock.callCount(),1);
 const [url,init]=fetch.mock.calls[0].arguments;
 assert.equal(url,'https://api.brevo.com/v3/smtp/email');assert.equal(init.method,'POST');assert.equal(init.redirect,'manual');
 assert.equal(init.headers['api-key'],fakeKey);assert.ok(init.signal instanceof AbortSignal);
 assert.deepEqual(JSON.parse(init.body),{sender:{email:'owner@example.test',name:'HELPER'},to:[{email:'recipient@example.test'}],subject:'HELPER notification',textContent:'Your HELPER verify code is 123456. It expires in 15 minutes.',headers:{IdempotencyKey:row().id}});
 assert.equal(row().state,'accepted');
 assert.equal(DB.raw.prepare('SELECT provider_message_id FROM email_acceptance').get().provider_message_id,'<fixture.123@relay.example.test>');
 assert.ok(!JSON.stringify(row()).includes('123456'));
});

test('Brevo 429 retries with the same key; ambiguous and permanent outcomes stop safely',async t=>{
 const {env,queue,row,DB}=fixture(t);await queue();
 let response=new Response('',{status:429,headers:{'Retry-After':'2'}});
 const fetch=t.mock.method(globalThis,'fetch',async()=>response.clone());
 await drain(env);assert.equal(row().state,'retry');assert.equal(row().attempts,1);
 const key=JSON.parse(fetch.mock.calls[0].arguments[1].body).headers.IdempotencyKey;
 DB.raw.prepare('UPDATE delivery SET next_try=? WHERE id=?').run(Date.now(),row().id);
 response=Response.json({messageId:'<fixture@relay.example.test>'},{status:201});
 await drain(env);assert.equal(row().state,'accepted');assert.equal(JSON.parse(fetch.mock.calls[1].arguments[1].body).headers.IdempotencyKey,key);
 await queue();response=new Response('',{status:500});await drain(env);assert.equal(row().state,'unconfirmed');
 await queue();response=Response.json({code:'duplicate_parameter'},{status:400});await drain(env);assert.equal(row().state,'unconfirmed');
 await queue();response=new Response('',{status:401});await drain(env);assert.equal(row().state,'failed');
 await queue();response=new Response('',{status:302,headers:{Location:'https://example.test/never-follow'}});await drain(env);assert.equal(row().state,'failed');
 await queue();fetch.mock.restore();t.mock.method(globalThis,'fetch',async()=>{throw Error('secret 123456');});await drain(env);assert.equal(row().state,'unconfirmed');
});
