import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker.mjs';
import {openDatabase} from '../tools/local-db.mjs';
import {issueSession,password} from '../platform/core.mjs';
import {drain} from '../platform/delivery.mjs';
import {maintenance} from '../platform/api.mjs';

const origin='https://helper.test',pw='Disposable fixture password 27';
const report={title:'Security fixture incident',details:'Smoke near the synthetic bus stop.',
 category:'Fire',area:'Mirpur',landmark:'Test bus stop',visibility:'authority',anonymous:true};

function fixture(t){
 const DB=openDatabase(),db=DB.raw,mail=[];
 const env={DB,APP_SECRET:'disposable security fixture only 2026',DEV_CAPTCHA:{verify:token=>token==='fixture'},
  DEV_DELIVERY:{send:(channel,to,text)=>{mail.push({channel,to,text});return 'development';}},
  ASSETS:{fetch:()=>new Response('<!doctype html><title>Fixture</title>',{headers:{'Content-Type':'text/html'}})}};
 t.after(()=>db.close());
 async function user(role='citizen',department=null){
  const id=crypto.randomUUID(),email=id+'@fixture.invalid';
  db.prepare(`INSERT INTO accounts(id,name,email,phone,password,document_type,role,department,status,email_ok,phone_ok,identity_ok,created)
   VALUES(?,?,?,?,?,'fixture',?,?,'active',1,1,1,?)`)
   .run(id,'Fixture '+role,email,id,await password(env,pw),role,department,Date.now());
  const {cookie}=await issueSession(env,{id},'test session',false);
  return {id,email,cookie:cookie.split(';')[0]};
 }
 function request(route,input,who,options={}){
  const {headers={},raw,base=origin,method=input===undefined&&raw===undefined?'GET':'POST'}=options;
  return worker.fetch(new Request(base+route,{method,headers:{...(method==='POST'?{'Content-Type':'application/json'}:{}),
   ...(who?{Cookie:who.cookie}:{}),...headers},body:raw??(input===undefined?undefined:JSON.stringify(input))}),env);
 }
 async function api(route,input,who,options){return request('/api/v2/'+route,input,who,options);}
 return {env,db,mail,user,request,api};
}
async function expect(response,status=200){
 const r=await response;const content=await r.json();
 assert.equal(r.status,status,JSON.stringify(content));return content;
}
const otp=message=>message.text.match(/code is (\d{6})/)[1];

test('security headers cover assets, API errors, and cleartext local development',async t=>{
 const {api,request}=fixture(t);
 for(const r of [await request('/workspace.html'),await api('me'),await request('/api/unknown')]){
  assert.match(r.headers.get('content-security-policy'),/script-src 'self' https:\/\/challenges.cloudflare.com/);
  assert.match(r.headers.get('content-security-policy'),/frame-ancestors 'none'/);
  assert.doesNotMatch(r.headers.get('content-security-policy'),/unsafe-inline|unsafe-eval/);
  assert.equal(r.headers.get('x-frame-options'),'DENY');
  assert.equal(r.headers.get('x-content-type-options'),'nosniff');
  assert.equal(r.headers.get('strict-transport-security'),'max-age=31536000');
 }
 const unauthorized=await api('me');
 assert.equal(unauthorized.status,401);
 for(const [name,value] of [['cache-control','no-store'],['referrer-policy','no-referrer'],['cross-origin-resource-policy','same-origin']])
  assert.equal(unauthorized.headers.get(name),value);
 assert.equal((await request('/',undefined,undefined,{base:'http://127.0.0.1:8787'})).headers.has('strict-transport-security'),false);
});

test('POST checks reject foreign origins, untrusted browser context and malformed or oversized bodies',async t=>{
 const {api,request,user,db}=fixture(t),citizen=await user();
 const savedPrefs=()=>db.prepare('SELECT preferences FROM accounts WHERE id=?').get(citizen.id).preferences;
 const initial=savedPrefs();
 for(const headers of [{Origin:'https://elsewhere.invalid'},{Origin:'null'},{'Sec-Fetch-Site':'same-site'},{'Sec-Fetch-Site':'cross-site'}])
  await expect(api('preferences',{lang:'bn'},citizen,{headers}),403);
 await expect(request('/api/reports',{},undefined,{headers:{'Sec-Fetch-Site':'cross-site'}}),403);
 await expect(api('preferences',undefined,citizen,{raw:'[]'}),400);
 await expect(api('preferences',undefined,citizen,{raw:new Uint8Array([123,255,125])}),400);
 await expect(api('preferences',{},citizen,{headers:{'Content-Type':'text/plain'}}),415);
 await expect(api('preferences',{},citizen,{headers:{'Content-Length':'70000'}}),413);
 await expect(api('auth/login',undefined,undefined,{raw:' '.repeat(8200)}),413);
 await expect(request('/api/track',undefined,undefined,{raw:' '.repeat(17000)}),413);
 await expect(api('cases?q='+('x'.repeat(2049)),undefined,citizen),414);
 await expect(api('constructor',undefined,citizen),404);
 assert.equal(savedPrefs(),initial);
 await expect(api('preferences',{lang:'bn'},citizen,{headers:{Origin:origin,'Sec-Fetch-Site':'same-origin'}}));
 await expect(api('preferences',{lang:'en'},citizen));
});

test('configured origin pins auth traffic and incomplete bindings fail without disclosing values',async t=>{
 const {env,api,request,user}=fixture(t),citizen=await user();
 env.APP_ORIGIN='https://helper.test';
 assert.equal((await request('/workspace.html')).status,200);
 await expect(api('me',undefined,citizen,{base:'https://other.invalid'}),421);
 env.APP_ORIGIN='https://helper.test/unexpected';
 await expect(api('me',undefined,citizen),503);
 env.APP_ORIGIN=origin;env.APP_SECRET='short-fixture';
 assert.equal((await api('me',undefined,citizen)).status,503);
 await expect(api('auth/login',{identifier:citizen.email,password:pw}),503);
 assert.equal((await request('/api/reports')).status,200);
 env.APP_SECRET='disposable security fixture only 2026';delete env.DEV_CAPTCHA;
 const error=await expect(api('auth/register',{captcha:'fixture'}),503);
 assert.match(error.error,/configured CAPTCHA/);
});

test('changing MFA or password invalidates stale login and recovery codes',async t=>{
 const {env,api,user,mail,db}=fixture(t),citizen=await user();
 const login={identifier:citizen.email,password:pw};
 const oldLogin=await expect(api('auth/login',login));
 await drain(env);const oldLoginCode=otp(mail[0]);
 await expect(api('mfa',{method:'sms',currentPassword:pw},citizen));
 await expect(api('auth/login/verify',{challenge:oldLogin.challenge,code:oldLoginCode}),401);
 await expect(api('mfa',{method:'email',currentPassword:pw},citizen));

 const recovery=await expect(api('auth/forgot',{channel:'email',identifier:citizen.email}));
 const freshLogin=await expect(api('auth/login',login));await drain(env);
 const resetCode=otp(mail.find(entry=>entry.text.includes('reset code')));
 const loginCode=otp(mail.filter(entry=>entry.text.includes('login code')).at(-1));
 await expect(api('profile',{currentPassword:pw,password:'Replacement fixture password 29'},citizen));
 await expect(api('auth/reset',{challenge:recovery.challenge,code:resetCode,password:pw}),400);
 await expect(api('auth/login/verify',{challenge:freshLogin.challenge,code:loginCode}),401);
 await expect(api('me',undefined,citizen),401);
 assert.equal(db.prepare('SELECT count(*) AS n FROM challenges WHERE account=?').get(citizen.id).n,0);
});

test('session creation and OTP verification honor the current account lock',async t=>{
 const {env,api,user,mail,db}=fixture(t),citizen=await user();
 const output=await expect(api('auth/login',{identifier:citizen.email,password:pw}));
 await drain(env);
 const prior=db.prepare('SELECT * FROM accounts WHERE id=?').get(citizen.id);
 db.prepare('UPDATE accounts SET locked_until=? WHERE id=?').run(Date.now()+900000,citizen.id);
 await expect(api('auth/login/verify',{challenge:output.challenge,code:otp(mail[0])}),401);
 await assert.rejects(issueSession(env,prior,'stale fixture',false,true),{status:401});
 assert.equal(db.prepare('SELECT count(*) AS n FROM sessions WHERE account=?').get(citizen.id).n,1);
});

test('recovery limits follow normalized recipients across network addresses and expired buckets are removed',async t=>{
 const {env,api,user,db}=fixture(t),citizen=await user();
 t.mock.method(Date,'now',()=>Date.UTC(2026,11,4,4,12));
 const send=(email,index)=>api('auth/forgot',{channel:'email',identifier:email},undefined,
  {headers:{'CF-Connecting-IP':'192.0.2.'+index}});
 for(const target of [citizen.email,'absent@fixture.invalid']){
  for(let i=1;i<=5;i++)await expect(send(i%2?target:target.toUpperCase(),i));
  await expect(send(target,10),429);
 }
 assert.equal(db.prepare("SELECT count(*) AS n FROM delivery WHERE channel='email'").get().n,5);
 db.prepare("INSERT INTO rate_windows VALUES('synthetic-expired-window',?,1)").run(Math.floor(Date.now()/600000)-1);
 await maintenance(env);
 assert.equal(db.prepare("SELECT bucket FROM rate_windows WHERE bucket='synthetic-expired-window'").get(),undefined);
});

test('ordinary report quotas leave bounded SOS capacity and idempotent retries do not consume it',async t=>{
 const {api,user,db}=fixture(t),citizen=await user();
 for(let i=0;i<3;i++)await expect(api('cases',report,citizen),201);
 await expect(api('cases',report,citizen),429);
 const data={...report,sos:true,requestId:crypto.randomUUID()};
 const first=await expect(api('cases',data,citizen),201);
 assert.equal((await expect(api('cases',data,citizen),201)).id,first.id);
 for(let i=0;i<2;i++)await expect(api('cases',{...data,requestId:crypto.randomUUID()},citizen),201);
 await expect(api('cases',{...data,requestId:crypto.randomUUID()},citizen),429);
 assert.equal(db.prepare('SELECT count(*) AS n FROM incident_cases WHERE sos=1').get().n,3);
});

test('passkey challenges and personnel records are scoped to their authorized account and department',async t=>{
 const {api,user,db}=fixture(t);
 const a=await user(),b=await user(),unscoped=await user('agency_admin'),admin=await user('super_admin');
 const enrolled=await expect(api('passkeys/enroll-start',{currentPassword:pw},a));
 const input={id:enrolled.id,currentPassword:pw,response:{id:'fixture'}};
 await expect(api('passkeys/enroll-finish',input,b),400);
 await expect(api('passkeys/login-finish',input),400);
 await expect(api('passkeys/unknown-start',{}),404);
 assert.equal(db.prepare('SELECT account FROM web_challenges WHERE id=?').get(enrolled.id).account,a.id);
 await expect(api('staff/person',{id:a.id,action:'identity',note:'Fixture review only'},unscoped),403);
 await expect(api('staff/person',{id:a.id,action:'identity',note:'Fixture review only'},admin));
 const source={name:'Fixture station',phone:'999',area:'Mirpur',department:'police'};
 await expect(api('directory',{...source,source:'https://example.test/station'},unscoped),403);
 await expect(api('directory',{...source,source:'https://fixture-user:fixture-secret@example.test/station'},admin),400);
 await expect(api('directory',{...source,source:'https://example.test/station'},admin));
 await expect(api('staff/config',{role:'constructor',permission:'audit',enabled:true},admin),400);
});

test('push routing token stays available to server delivery but is omitted from preferences, profile and export',async t=>{
 const {api,user,db}=fixture(t),citizen=await user(),token='private-test-device-token';
 const updated=await expect(api('preferences',{pushToken:token},citizen));
 const me=await expect(api('me',undefined,citizen));
 const exported=await expect(api('export',{currentPassword:pw},citizen));
 for(const result of [updated,me,exported])assert.ok(!JSON.stringify(result).includes(token));
 assert.equal(JSON.parse(db.prepare('SELECT preferences FROM accounts WHERE id=?').get(citizen.id).preferences).pushToken,token);
});
