import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {createHash} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import worker from '../worker.mjs';
import {openDatabase,root} from '../tools/local-db.mjs';
import {issueSession,password,seal,open} from '../platform/core.mjs';
import {drain} from '../platform/delivery.mjs';
import {maintenance} from '../platform/api.mjs';
import {backup,restore,verify} from '../tools/backup.mjs';
import {localEvidence,staticAssets} from '../tools/local-storage.mjs';
import {evidenceLimit} from '../platform/media.mjs';
import {png,mp4,webm} from './media-fixtures.mjs';

const origin='https://helper.test',pw='Disposable fixture password 27';
const report={title:'Security fixture incident',details:'Smoke near the synthetic bus stop.',
 category:'Fire',area:'Mirpur',landmark:'Test bus stop',visibility:'authority',anonymous:true};

function fixture(t){
 const DB=openDatabase(),db=DB.raw,mail=[];
 const env={DB,APP_SECRET:'disposable security fixture only 2026',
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
  assert.match(r.headers.get('content-security-policy'),/script-src 'self'/);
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
 env.APP_SECRET='disposable security fixture only 2026';delete env.DEV_DELIVERY;env.HOSTED_RUNTIME=true;
 const error=await expect(api('auth/register',{}),503);
 assert.match(error.error,/contact verification channel/);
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

test('a sign-in challenge issued before a staff role change cannot authorize the new role',async t=>{
 const {db,env,user,api,mail}=fixture(t);
 const admin=await user('super_admin'),target=await user('responder','fire');
 const credentials={identifier:target.email,password:pw};
 const old=await expect(api('auth/login',credentials));
 const recovery=await expect(api('auth/forgot',{channel:'email',identifier:target.email}));
 await drain(env);
 const oldCode=otp(mail.find(entry=>entry.to===target.email&&entry.text.includes('login code')));
 const recoveryCode=otp(mail.find(entry=>entry.to===target.email&&entry.text.includes('reset code')));
 const enrollment=await expect(api('passkeys/enroll-start',{currentPassword:pw},target));
 await expect(api('staff/person',{id:target.id,action:'role',role:'system_admin',note:'Fixture role approval'},admin));
 await expect(api('me',undefined,target),401);
 await expect(api('auth/login/verify',{challenge:old.challenge,code:oldCode}),401);
 await expect(api('auth/reset',{challenge:recovery.challenge,code:recoveryCode,password:pw}),400);
 assert.equal(db.prepare('SELECT id FROM web_challenges WHERE id=?').get(enrollment.id),undefined);
 const fresh=await expect(api('auth/login',credentials));
 await drain(env);
 const newCode=otp(mail.filter(entry=>entry.to===target.email&&entry.text.includes('login code')).at(-1));
 const response=await api('auth/login/verify',{challenge:fresh.challenge,code:newCode});
 assert.equal(response.status,200);
 const newSession={cookie:response.headers.get('Set-Cookie').split(';')[0]};
 assert.equal((await expect(api('me',undefined,newSession))).role,'system_admin');
});

test('push routing token stays available to server delivery but is omitted from preferences, profile and export',async t=>{
 const {api,user,db}=fixture(t),citizen=await user(),token='private-test-device-token';
 const updated=await expect(api('preferences',{pushToken:token},citizen));
 const me=await expect(api('me',undefined,citizen));
 const exported=await expect(api('export',{currentPassword:pw},citizen));
 for(const result of [updated,me,exported])assert.ok(!JSON.stringify(result).includes(token));
 assert.equal(JSON.parse(db.prepare('SELECT preferences FROM accounts WHERE id=?').get(citizen.id).preferences).pushToken,token);
});

test('private narratives affect only their owner’s suggestions and the authorized department evaluation',async t=>{
 const {db,user,api}=fixture(t),owner=await user(),other=await user(),fire=await user('supervisor','fire'),police=await user('supervisor','police');
 for(let i=0;i<40;i++){
  const id='h-private-'+i,category=i%2?'Fire':'Accident',details=i%2?'uniquefiresample':'uniquecollisionsample';
  db.prepare("INSERT INTO reports VALUES(?,? ,?,'Private title','Mirpur','Stop',?,'fixture','fixture','pending',NULL,NULL,'','')")
   .run(id,id,category,details);
  db.prepare("INSERT INTO incident_cases(report_id,owner,visibility,anonymous,severity,sos,stage,verified,department,created,changed) VALUES(?,?,'authority',1,'routine',0,'Pending',1,'fire',?,?)")
   .run(id,owner.id,Date.now(),i);
 }
 const probe={details:'uniquefiresample'};
 const own=await expect(api('assistant',probe,owner));
 assert.equal(own.category,'Fire');assert.ok(own.confidence>0.5);
 assert.equal((await expect(api('assistant',probe,other))).basis,'keyword_fallback');
 const result=await expect(api('cases',{...report,details:'uniquefiresample reported'},other),201);
 assert.equal((await expect(api('cases/'+result.id,undefined,other))).classification.score,null);
 assert.equal((await expect(api('staff/analytics',undefined,fire))).model.evaluated,8);
 assert.equal((await expect(api('staff/analytics',undefined,police))).model.evaluated,0);
});

test('competing department staff cannot overwrite each other’s team rows',async t=>{
 const {db,user,api}=fixture(t),fire=await user('supervisor','fire'),police=await user('supervisor','police');
 const result=await Promise.all([api('staff/teams',{id:'shared-reference',name:'Fire label'},fire),
  api('staff/teams',{id:'shared-reference',name:'Police label'},police)]);
 assert.deepEqual(result.map(item=>item.status).sort(),[200,403]);
 const team=db.prepare("SELECT name,department FROM teams WHERE id='shared-reference'").get();
 assert.deepEqual({...team},result[0].ok?{name:'Fire label',department:'fire'}:{name:'Police label',department:'police'});
 assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action='team_edit' AND target='shared-reference'").get().n,1);
});

test('evidence rejects truncated containers and oversized uploads and rechecks access before commit and download',async t=>{
 const {db,env,user,api}=fixture(t),owner=await user(),fire=await user('supervisor','fire'),police=await user('supervisor','police');
 const store=new Map();
 env.EVIDENCE={async put(id,bytes){store.set(id,bytes);},async delete(id){store.delete(id);},
  async get(id){const bytes=store.get(id);return bytes&&{size:bytes.length,arrayBuffer:async()=>bytes.buffer};}};
 const {id}=await expect(api('cases',report,owner),201);
 const upload=(bytes,by=owner)=>api('cases/'+id+'/evidence',undefined,by,{raw:bytes,headers:{'Content-Type':'application/octet-stream'}});
 for(const bytes of [png.subarray(0,-12),mp4.subarray(0,-2),webm.subarray(0,-1),Buffer.from('ffd8ff'+'00'.repeat(32)+'ffd9','hex')])
  await expect(upload(bytes),415);
 await expect(upload(Buffer.alloc(evidenceLimit+1)),413);
 await expect(upload(png,police),404);
 assert.equal(store.size,0);
 const valid=[];
 for(const [bytes,mime] of [[png,'image/png'],[mp4,'video/mp4'],[webm,'video/webm']]){
  const saved=await expect(upload(bytes),201);assert.equal(saved.mime,mime);valid.push(saved);
  const download=await api('evidence/'+saved.id,undefined,fire);
  assert.equal(download.status,200);assert.equal(download.headers.get('Content-Disposition'),'attachment');
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),bytes);
 }
 const file=valid[0].id;
 await expect(api('evidence/'+file,undefined,police),404);
 await expect(api('evidence/%2e%2e%2fsecret',undefined,owner),404);
 env.EVIDENCE.get=async()=>({size:png.length+1,arrayBuffer:async()=>{throw Error('Oversize should not be read');}});
 await expect(api('evidence/'+file,undefined,owner),502);
 env.EVIDENCE.get=async()=>({size:png.length,arrayBuffer:async()=>new Uint8Array(png.length).buffer});
 await expect(api('evidence/'+file,undefined,owner),502);
 const setPermission=enabled=>db.prepare("INSERT OR REPLACE INTO role_rules VALUES('supervisor','case_queue',?)").run(enabled);
 env.EVIDENCE.get=async()=>{setPermission(0);return {size:png.length,arrayBuffer:async()=>store.get(file).buffer};};
 await expect(api('evidence/'+file,undefined,fire),404);
 setPermission(1);
 env.EVIDENCE.put=async(id,bytes)=>{store.set(id,bytes);setPermission(0);};
 await expect(upload(png,fire),409);
 assert.equal(store.size,3);
 assert.equal(db.prepare('SELECT count(*) AS n FROM evidence').get().n,3);
});

test('deletion preserves one active administrator and cleanup only removes eligible data',async t=>{
 const {db,env,api,user}=fixture(t),a=await user('super_admin'),b=await user('super_admin'),one=await user(),two=await user();
 const results=await Promise.all([a,b].map(admin=>api('delete-account',{confirm:'DELETE',currentPassword:pw},admin)));
 assert.deepEqual(results.map(result=>result.status).sort(),[200,409]);
 assert.equal(db.prepare("SELECT count(*) AS n FROM accounts WHERE status='active' AND role='super_admin'").get().n,1);
 const c1=await expect(api('cases',report,one),201),c2=await expect(api('cases',report,two),201);
 const setShare=db.prepare('INSERT INTO location_shares VALUES(?,?,23.4,90.4,10,?)');
 const responder=await user('responder','fire'),now=Date.now(),day=86400000;
 setShare.run(c1.id,one.id,now-1);setShare.run(c2.id,two.id,now+600000);
 const setAlert=db.prepare('INSERT INTO alert_locations VALUES(?,23.4,90.4,?)');
 setAlert.run(one.id,now-day-1);setAlert.run(two.id,now);
 const assignment=db.prepare('INSERT INTO assignments(report,responder,assigned_by,created,lat,lon,accuracy,seen) VALUES(?,?,?,?,23.5,90.5,5,?)');
 assignment.run(c1.id,responder.id,one.id,now-200000,now-120001);
 assignment.run(c2.id,responder.id,two.id,now-200000,now);
 const notice=db.prepare("INSERT INTO notifications(account,kind,body,created,seen) VALUES(?,'case',?,?,?)");
 notice.run(one.id,'old seen',now-31*day,1);notice.run(two.id,'old unread',now-31*day,0);notice.run(two.id,'recent seen',now,1);
 db.exec("INSERT OR REPLACE INTO platform_config VALUES('retention_days','-1'),('inactive_days','-1')");
 await maintenance(env);
 assert.equal(db.prepare("SELECT count(*) AS n FROM notifications WHERE seen=1").get().n,2);
 assert.equal(db.prepare("SELECT status FROM accounts WHERE id=?").get(two.id).status,'active');
 assert.deepEqual(db.prepare('SELECT owner FROM location_shares').all().map(row=>row.owner),[two.id]);
 assert.deepEqual(db.prepare('SELECT account FROM alert_locations').all().map(row=>row.account),[two.id]);
 const assignmentFix=db.prepare('SELECT lat,lon,accuracy,seen FROM assignments WHERE report=?');
 assert.deepEqual({...assignmentFix.get(c1.id)},{lat:null,lon:null,accuracy:null,seen:now-120001});
 assert.deepEqual({...assignmentFix.get(c2.id)},{lat:23.5,lon:90.5,accuracy:5,seen:now});
 db.exec("UPDATE platform_config SET value='30' WHERE name='retention_days'");
 await maintenance(env);
 assert.deepEqual(db.prepare("SELECT body FROM notifications WHERE body LIKE 'old %' OR body='recent seen' ORDER BY id").all().map(row=>row.body),['old unread','recent seen']);
 await expect(api('delete-account',{confirm:'DELETE',currentPassword:pw},one));
 assert.equal(db.prepare("SELECT status FROM accounts WHERE id=?").get(one.id).status,'deleted');
 assert.equal(db.prepare('SELECT owner FROM location_shares').get().owner,two.id);
 assert.equal(db.prepare('SELECT count(*) AS n FROM incident_cases').get().n,2);
});

test('local storage and snapshots reject external paths while restoring the original encryption key',async t=>{
 const folder=fs.mkdtempSync(path.join(os.tmpdir(),'helper-data-security-'));
 t.after(()=>fs.rmSync(folder,{recursive:true,force:true}));
 const data=path.join(folder,'data'),assets=path.join(folder,'public'),other=path.join(folder,'unrelated');
 for(const dir of [data,assets,other])fs.mkdirSync(dir);
 fs.writeFileSync(path.join(assets,'index.html'),'Public fixture');
 fs.writeFileSync(path.join(other,'private.txt'),'Unrelated fixture');
 fs.symlinkSync(other,path.join(assets,'link'),process.platform==='win32'?'junction':'dir');
 const files=staticAssets(assets);
 for(const target of ['/link/private.txt','/%2e%2e%2funrelated%2fprivate.txt','/%QQ','/.secret.txt']){
  assert.equal((await files.fetch(new Request(origin+target))).status,404);
 }
 assert.equal(await (await files.fetch(new Request(origin+'/'))).text(),'Public fixture');
 const evidence=localEvidence(path.join(data,'evidence'));
 for(const key of ['../unrelated/private.txt','file:stream','%2fother'])await assert.rejects(evidence.put(key,png),/Invalid evidence key/);
 await evidence.put('sample',png);await assert.rejects(evidence.put('sample',png),{code:'EEXIST'});
 await assert.rejects(evidence.delete('../unrelated/private.txt'),/Invalid evidence key/);
 assert.deepEqual(Buffer.from(await (await evidence.get('sample')).arrayBuffer()),png);
 const key='standalone disposable snapshot compatibility secret';
 fs.writeFileSync(path.join(data,'app.key'),key);
 const database=openDatabase(path.join(data,'helper.sqlite'));database.raw.close();
 const encrypted=await seal({APP_SECRET:key},'synthetic identity value');
 const snapshot=backup(data,path.join(folder,'snapshots')),manifest=path.join(snapshot,'manifest.json');
 const original=fs.readFileSync(manifest,'utf8');
 const unexpected=createHash('sha256').update('Unrelated fixture').digest('hex');
 fs.writeFileSync(manifest,JSON.stringify({...JSON.parse(original),'../unrelated/private.txt':unexpected}));
 assert.throws(()=>restore(snapshot,data),/Invalid snapshot file name/);
 assert.equal(fs.readFileSync(path.join(other,'private.txt'),'utf8'),'Unrelated fixture');
 fs.writeFileSync(manifest,original);
 const copiedEvidence=path.join(snapshot,'evidence'),savedEvidence=path.join(snapshot,'saved-evidence');
 fs.renameSync(copiedEvidence,savedEvidence);fs.symlinkSync(savedEvidence,copiedEvidence,process.platform==='win32'?'junction':'dir');
 assert.throws(()=>verify(snapshot),/Invalid snapshot evidence directory/);
 fs.unlinkSync(copiedEvidence);fs.renameSync(savedEvidence,copiedEvidence);
 const previous=restore(snapshot,data);
 assert.ok(fs.existsSync(path.join(previous,'helper.sqlite')));
 const restored=fs.readFileSync(path.join(data,'app.key'),'utf8');
 assert.equal(await open({APP_SECRET:restored},encrypted),'synthetic identity value');
 const populated=openDatabase(path.join(data,'helper.sqlite'));
 populated.raw.prepare("INSERT INTO accounts(id,name,email,phone,password,document_type,document_enc,created) VALUES('fixture','Fixture','fixture@example.test','fixture','fixture','NID',?,1)").run(encrypted);
 populated.raw.close();
 fs.unlinkSync(path.join(data,'app.key'));
 const run=spawnSync(process.execPath,['--experimental-sqlite','tools/dev.mjs'],{
  cwd:root,env:{...process.env,HELPER_DEV_DATA:data},encoding:'utf8',timeout:5000
 });
 assert.equal(run.status,1,run.stderr);assert.match(run.stderr,/requires its original application key/);
 assert.equal(fs.existsSync(path.join(data,'app.key')),false);
 const reopened=openDatabase(path.join(data,'helper.sqlite'));
 try{assert.equal(reopened.raw.prepare("SELECT document_enc FROM accounts WHERE id='fixture'").get().document_enc,encrypted);}
 finally{reopened.raw.close();}
});
