import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import hosted from '../hosted.mjs';
import {enqueue} from '../platform/delivery.mjs';
import {issueSession,password} from '../platform/core.mjs';
import {openDatabase,root} from '../tools/local-db.mjs';

const origin='https://helper.example.test';
const secret='disposable hosted checks secret 2026';
function fixture(t){
 const DB=openDatabase(),assetRequests=[];
 t.after(()=>DB.raw.close());
 const env={DB,APP_ORIGIN:origin,APP_SECRET:secret,ASSETS:{fetch(request){
  const pathname=new URL(request.url).pathname;assetRequests.push(pathname);
  return pathname==='/index.html'?new Response('Fixture homepage',{headers:{'Content-Type':'text/html'}}):new Response(null,{status:404});
 }}};
 const request=(pathname,environment=env,options={})=>hosted.fetch(new Request((options.origin??origin)+pathname,{
  method:options.body?'POST':'GET',
  headers:{...(options.body?{'Content-Type':'application/json'}:{}),...(options.cookie?{Cookie:options.cookie}:{})},
  body:options.body?JSON.stringify(options.body):undefined
 }),environment);
 return {DB,env,request,assetRequests};
}

test('hosted HTTP and cron fail closed for absent, unsafe and development configuration',async t=>{
 const {env,request,assetRequests}=fixture(t);
 for(const changes of [
  {APP_ORIGIN:undefined},{APP_ORIGIN:'http://helper.example.test'},{APP_ORIGIN:origin+'/'},
  {APP_SECRET:'redacted-fixture'},{DB:null},{ASSETS:null},{DEV_CAPTCHA:{}},{DEV_DELIVERY:{}},
  {TURNSTILE_SITE_KEY:'fixtureSiteKeyMissingPair'},{TURNSTILE_SITE_KEY:'1x00000000000000000000AA',TURNSTILE_SECRET:'1x0000000000000000000000000000000AA'},
  {TURNSTILE_SITE_KEY:'fixtureCopiedSecret',TURNSTILE_SECRET:'fixtureOtherSecret',RESEND_API_KEY:'fixtureCopiedSecret'},
  {EVIDENCE:{}},{LIVE:{}},{REVIEW_KEY:'short-fixture'}
 ]){
  const runtime={...env,...changes};
  const response=await request('/api/v2/capabilities',runtime);
  assert.equal(response.status,503);
  assert.deepEqual(await response.json(),{error:'Service configuration is unavailable.'});
  assert.equal(response.headers.get('Cache-Control'),'no-store');
 }
 assert.deepEqual(assetRequests,[]);
 assert.equal((await request('/',env,{origin:'http://helper.example.test'})).status,421);
 assert.equal((await request('/',env,{origin:'https://another.example.test'})).status,421);
 const home=await request('/');
 assert.equal(await home.text(),'Fixture homepage');assert.deepEqual(assetRequests,['/index.html']);
 assert.match(home.headers.get('Content-Security-Policy'),/frame-ancestors 'none'/);
 for(const pathname of ['/api','/api/dev/mailbox','/api/v2/dev/mailbox'])assert.ok([401,404].includes((await request(pathname)).status));
 assert.deepEqual(assetRequests,['/index.html']);
 const tasks=[];
 hosted.scheduled({}, {...env,DEV_DELIVERY:{}},{waitUntil:promise=>tasks.push(promise)});
 await assert.rejects(tasks[0],/scheduled configuration is unavailable/);
});

test('hosted health hides diagnostics and session cookies require the secured host namespace',async t=>{
 const {DB,env,request}=fixture(t);
 const id='hosted-admin-fixture';
 DB.raw.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,document_type,created) VALUES(?,'Operator','operator@fixture.invalid','fixture','unused','super_admin','active','fixture',?)").run(id,Date.now());
 const plain=await issueSession(env,{id},'legacy fixture',false);
 const secured=await issueSession({...env,HOSTED_RUNTIME:true},{id},'hosted fixture',true);
 assert.match(secured.cookie,/^__Host-helper_session=.*; Path=\/; HttpOnly; SameSite=Strict; Secure; Max-Age=2592000$/);
 assert.doesNotMatch(secured.cookie,/Domain=/i);
 const hostedCookie=secured.cookie.split(';')[0];
 assert.equal((await request('/api/v2/me',env,{cookie:plain.cookie.split(';')[0]})).status,401);
 assert.deepEqual(await (await request('/api/v2/health')).json(),{status:'ok'});
 const capabilities=await (await request('/api/v2/capabilities')).json();
 assert.equal(capabilities.captcha,null);assert.equal(capabilities.evidence,false);assert.equal(capabilities.live,false);
 assert.equal(capabilities.alertInterval,30);
 assert.deepEqual([capabilities.mail,capabilities.sms],['unconfigured','unconfigured']);
 assert.equal((await request('/api/v2/me',env,{cookie:hostedCookie})).status,200);
 const diagnostic=await (await request('/api/v2/staff/system',env,{cookie:hostedCookie})).json();
 assert.equal(diagnostic.uptimeSeconds,null);assert.equal(diagnostic.memoryBytes,null);
 const logout=await request('/api/v2/auth/logout',env,{body:{},cookie:hostedCookie});
 assert.equal(logout.status,200);assert.match(logout.headers.get('Set-Cookie'),/^__Host-helper_session=;.*Max-Age=0$/);
 assert.equal((await request('/api/v2/me',env,{cookie:hostedCookie})).status,401);
});

test('hosted maintenance bounds delivery and applies lifecycle cleanup without outbound service configuration',async t=>{
 const {DB,env}=fixture(t),calls=t.mock.method(globalThis,'fetch',async()=>{throw Error('unexpected network');});
 for(let i=0;i<8;i++)await (await enqueue(env,'email','fixture@example.invalid','Disposable queued message')).run();
 await (await enqueue(env,'email','fixture@example.invalid','Disposable time-sensitive message',900000)).run();
 DB.raw.prepare("INSERT INTO rate_windows VALUES('expired',0,1)").run();
 const tasks=[];
 hosted.scheduled({},env,{waitUntil:promise=>tasks.push(promise)});
 await Promise.all(tasks);
 assert.equal(calls.mock.callCount(),0);
 assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM delivery WHERE state='unconfigured'").get().n,5);
 assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM delivery WHERE state='queued'").get().n,4);
 assert.equal(DB.raw.prepare("SELECT state FROM delivery WHERE valid_until-created=900000").get().state,'unconfigured');
 assert.equal(DB.raw.prepare("SELECT count(*) AS n FROM rate_windows WHERE bucket='expired'").get().n,0);
 assert.ok(DB.raw.prepare("SELECT value FROM system_state WHERE name='last_maintenance'").get()?.value);
});

test('hosted account workflows refuse unavailable verification channels before changing accounts',async t=>{
 const {DB,env,request}=fixture(t),id='unconfigured-channel-fixture';
 const samplePassword='Disposable fixture password';
 const hash=await password(env,samplePassword);
 DB.raw.prepare("INSERT INTO accounts(id,name,email,phone,password,status,document_type,created) VALUES(?,'Fixture','owned@example.invalid','+8801710000011',?,'active','fixture',?)").run(id,hash,Date.now());
 const session=await issueSession({...env,HOSTED_RUNTIME:true},{id},'fixture',false);
 const cookie=session.cookie.split(';')[0];
 for(const [route,body] of [
  ['auth/register',{}],['auth/forgot',{channel:'email',identifier:'absent@example.invalid'}],
  ['auth/forgot',{channel:'email',identifier:'owned@example.invalid'}],
  ['auth/login',{identifier:'owned@example.invalid',password:samplePassword}],
  ['mfa',{method:'sms',currentPassword:samplePassword}],['profile',{email:'new@example.invalid',currentPassword:samplePassword}]
 ]){
  const response=await request('/api/v2/'+route,env,{cookie,body});
  assert.equal(response.status,503,route);
  assert.deepEqual(await response.json(),{error:'The required contact verification channel is unavailable.'});
 }
 assert.equal((await request('/api/v2/me',env,{cookie})).status,200);
 assert.equal(DB.raw.prepare('SELECT email FROM accounts WHERE id=?').get(id).email,'owned@example.invalid');
 assert.equal(DB.raw.prepare('SELECT count(*) AS n FROM delivery').get().n,0);
});

test('offline hosted bootstrap keeps the application key and password out of SQL and can provision only the first operator',async t=>{
 const {DB}=fixture(t),dir=fs.mkdtempSync(path.join(os.tmpdir(),'helper-hosted-bootstrap-'));
 t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
 const samplePassword='Disposable long operator password';
 const run=name=>spawnSync(process.execPath,[path.join(root,'tools','hosted-admin.mjs'),name],{
  cwd:dir,env:{...process.env,APP_SECRET:secret,HELPER_ADMIN_EMAIL:'operator@example.invalid',HELPER_ADMIN_PHONE:'+8801710000011',HELPER_ADMIN_PASSWORD:samplePassword},
  encoding:'utf8',timeout:5000
 });
 assert.equal(run('bootstrap-initial.sql').status,0);
 assert.equal(run('bootstrap-initial.sql').status,1);
 assert.equal(run('outside.sql').status,1);
 const sql=fs.readFileSync(path.join(dir,'bootstrap-initial.sql'),'utf8');
 assert.ok(!sql.includes(secret)&&!sql.includes(samplePassword));
 DB.raw.exec(sql);DB.raw.exec(sql);
 const accounts=DB.raw.prepare('SELECT role,password,email FROM accounts').all();
 assert.equal(accounts.length,1);assert.equal(accounts[0].role,'super_admin');
 assert.equal(await password({APP_SECRET:secret},samplePassword,accounts[0].password),true);
});
