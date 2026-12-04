import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {once} from 'node:events';
import worker from '../worker.mjs';import {openDatabase,root,migrationFiles} from '../tools/local-db.mjs';import {backup,verify,restore} from '../tools/backup.mjs';import {drain} from '../platform/delivery.mjs';import {password,issueSession,now} from '../platform/core.mjs';
import {notificationBatch} from '../public/notification-policy.mjs';
import {startOfDhakaDay} from '../public/ui.mjs';
import {seedGeography,day} from './geography-fixture.mjs';
import {crc32} from 'node:zlib';
const origin='https://helper.test',pw='Secret-test-password-21';
const caseData={category:'Fire',title:'Smoke at the bus stand',area:'Mirpur',landmark:'Public stop',details:'Smoke reported near the public bus stand',visibility:'nearby',severity:'critical',anonymous:true};
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'helper-ops-'));
function rig(file){
 const DB=openDatabase(file),sent=[];const env={DB,APP_SECRET:'development fixture only '.repeat(2),DEV_DELIVERY:{send:(ch,to,text)=>{sent.push({ch,to,text});return 'development';}}};
 async function api(route,o,who){const headers={'Content-Type':'application/json'};if(who)headers.Cookie=who.c;const r=await worker.fetch(new Request(origin+'/api/v2/'+route,{method:o===undefined?'GET':'POST',headers,body:o===undefined?undefined:JSON.stringify(o)}),env);return {s:r.status,b:await r.json()};}
 let n=0;async function user(role='citizen',dept=null,preferences={}){const i=++n,id='u'+i;DB.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,department,document_type,identity_ok,email_ok,phone_ok,preferences,created) VALUES(?,?,?,?,?,?,'active',?,'NID',1,1,1,?,?)").bind(id,'User '+i,id+'@helper.test','+88017100000'+String(i).padStart(2,'0'),await password(env,pw),role,dept,JSON.stringify({area:'Mirpur',...preferences}),now()).run();return {id,email:id+'@helper.test',c:(await issueSession(env,{id},'test',false)).cookie.split(';')[0]};}
 const count=(sql,...a)=>DB.prepare(sql).bind(...a).first().n;
 return {DB,env,api,user,sent,count};
}
const ok=async(p,status=200)=>{const r=await p;assert.equal(r.s,status,JSON.stringify(r.b));return r.b;};

test('J8 blocks device fixes without consent while preserving manual and historical incident pins',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());const owner=await user();
 const fix={...caseData,lat:23.8021,lon:90.4121,accuracy:5,locationSource:'device'};
 await ok(api('cases',fix,owner),403);
 await ok(api('cases',{...fix,locationSource:'manual'},owner),400);
 const manual=await ok(api('cases',{...fix,accuracy:null,locationSource:'manual'},owner),201);
 await ok(api('preferences',{location:'report'},owner));
 await ok(api('alert-location',{lat:23,lon:90},owner),403);
 const device=await ok(api('cases',fix,owner),201);
 await ok(api('preferences',{location:'always'},owner));
 await ok(api('alert-location',{lat:23.8032,lon:90.4215},owner));
 const target=DB.raw.prepare('SELECT lat,lon FROM alert_locations').get();
 assert.deepEqual([target.lat,target.lon],[23.8,90.42]);
 await ok(api('preferences',{location:'off'},owner));
 assert.equal(DB.raw.prepare('SELECT count(*) AS n FROM alert_locations').get().n,0);
 await ok(api('cases',fix,owner),403);
 for(const {id} of [manual,device]){
  assert.equal((await ok(api('cases/'+id,undefined,owner))).item.lat,fix.lat);
 }
});

test('J8 trusted shares require owner consent, a verified phone and a current case',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const owner=await user(),trusted=await user(),stranger=await user(),desk=await user('supervisor','fire');
 const {id}=await ok(api('cases',caseData,owner),201),share='sharing/'+id;
 const fix={lat:23.8011,lon:90.4121},phone=DB.raw.prepare('SELECT phone FROM accounts WHERE id=?').get(trusted.id).phone;
 await ok(api('contacts',{name:'Trusted fixture',phone,trusted:true},owner));
 await ok(api(share,fix,owner),403);
 await ok(api('preferences',{location:'report'},owner));
 await ok(api(share,{lat:91,lon:90},owner),400);
 await ok(api(share,fix,desk),403);
 await ok(api(share,fix,owner));
 const list=who=>ok(api('sharing',undefined,who));
 assert.deepEqual((await list(trusted)).map(x=>[x.lat,x.lon,x.name]),[[fix.lat,fix.lon,'Anonymous reporter']]);
 assert.deepEqual(await list(stranger),[]);
 DB.raw.prepare('UPDATE accounts SET phone_ok=0 WHERE id=?').run(trusted.id);assert.deepEqual(await list(trusted),[]);
 DB.raw.prepare('UPDATE accounts SET phone_ok=1 WHERE id=?').run(trusted.id);
 DB.raw.prepare('UPDATE location_shares SET expires=? WHERE report=?').run(now()-1,id);
 assert.deepEqual(await list(trusted),[]);
 await ok(api(share,fix,owner));await ok(api('preferences',{location:'off'},owner));
 assert.deepEqual(await list(trusted),[]);
 assert.equal(DB.raw.prepare('SELECT count(*) AS n FROM location_shares').get().n,0);
 await ok(api(share,{stop:true},owner));
 await ok(api('preferences',{location:'report'},owner));await ok(api(share,fix,owner));
 await ok(api('cases/'+id+'/verify',{result:'false'},desk));await ok(api('cases/'+id+'/verify',{result:'valid'},desk));
 assert.deepEqual(await list(trusted),[]);
});

test('D13 responder points require assignment, active consent and existing case access',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const owner=await user(),desk=await user('supervisor','fire'),responder=await user('responder','fire');
 const unrelated=await user('responder','fire'),wrong=await user('supervisor','medical'),near=await user();
 const {id}=await ok(api('cases',caseData,owner),201),base='cases/'+id;
 await ok(api(base+'/verify',{result:'valid'},desk));await ok(api(base+'/assign',{responder:responder.id},desk));
 const position=base+'/position',point={lat:23.71234,lon:90.32345,accuracy:8};
 await ok(api(position,point,responder),403);
 await ok(api('preferences',{location:'report'},responder));
 await ok(api(position,{...point,foreground:true},responder),403);
 await ok(api(position,point,responder));
 const detail=who=>ok(api(base,undefined,who));
 assert.equal((await detail(owner)).responders[0].lat,point.lat);
 assert.equal((await detail(desk)).responders[0].lat,point.lat);
 for(const viewer of [unrelated,wrong,near]){
  assert.equal((await detail(viewer)).responders,undefined);
  await ok(api(position,point,viewer),403);
  assert.doesNotMatch(JSON.stringify(await ok(api('export',{currentPassword:pw},viewer))),/23\.71234|90\.32345/);
 }
 DB.raw.prepare('UPDATE assignments SET seen=? WHERE report=?').run(now()-121000,id);
 const stale=(await detail(desk)).responders[0];assert.equal(stale.lat,null);assert.equal(stale.seen,null);assert.equal(stale.accuracy,null);
 await ok(api(position,point,responder));await ok(api('preferences',{location:'off'},responder));
 assert.equal(DB.raw.prepare('SELECT lat FROM assignments WHERE report=?').get(id).lat,null);
 assert.equal((await detail(owner)).responders[0].lat,null);
 await ok(api(position,{lat:null,lon:null},responder));
 await ok(api('preferences',{location:'always'},responder));
 assert.equal((await detail(desk)).responders[0].lat,null);
 await ok(api(position,{...point,foreground:true},responder));
 await ok(api('preferences',{location:'report'},responder));
 await ok(api(position,{...point,foreground:true},responder),403);
});

test('J6 anonymous case identity is masked in detail, desk, messages, notices, feedback and audit views',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const owner=await user(),desk=await user('supervisor','fire'),central=await user('super_admin'),near=await user();
 DB.raw.prepare("UPDATE accounts SET name='Unique privacy fixture' WHERE id=?").run(owner.id);
 const {id}=await ok(api('cases',caseData,owner),201),base='cases/'+id;
 await ok(api(base+'/verify',{result:'valid'},desk));
 await ok(api(base+'/messages',{body:'Message without identifying text.'},owner),201);
 await ok(api(base+'/feedback',{target:'scam',rating:4,body:'Private feedback'},owner));
 assert.equal((await ok(api(base,undefined,desk))).reporter,null);
 assert.equal((await ok(api(base,undefined,desk))).item.owner,undefined);
 assert.equal((await ok(api(base,undefined,owner))).item.owner,owner.id);
 assert.equal((await ok(api('cases?scope=desk',undefined,desk))).items.find(c=>c.id===id).owner,undefined);
 const [message]=await ok(api(base+'/messages',undefined,desk));
 assert.equal(message.sender,null);assert.equal(message.name,'Anonymous reporter');
 const views=await Promise.all([ok(api(base,undefined,near)),ok(api('notifications',undefined,desk)),ok(api('staff/feedback',undefined,desk)),ok(api('export',{currentPassword:pw},desk))]);
 for(const view of views)assert.doesNotMatch(JSON.stringify(view),/Unique privacy fixture/);
 assert.equal(views[2].find(f=>f.report===id).author,'Anonymous reporter');
 const body=(await ok(api('staff/audit',undefined,central))).find(e=>e.action==='case_create'&&e.target===id);
 assert.equal(body.actor,null);
 assert.equal(DB.raw.prepare("SELECT actor FROM audit WHERE action='case_create' AND target=?").get(id).actor,owner.id);
 await ok(api('preferences',{anonymous:false},owner));
 const disclosed=await ok(api('cases',{...caseData,anonymous:undefined},owner),201);
 const privateView=await ok(api('cases/'+disclosed.id,undefined,desk));
 assert.equal(privateView.reporter.name,'Unique privacy fixture');assert.equal(privateView.reporter.email,undefined);
 await ok(api('cases/'+disclosed.id+'/verify',{result:'valid'},desk));
 assert.doesNotMatch(JSON.stringify(await ok(api('cases/'+disclosed.id,undefined,near))),/Unique privacy fixture/);
 assert.equal(DB.raw.prepare('SELECT anonymous FROM incident_cases WHERE report_id=?').get(id).anonymous,1);
});


test('D9 public emergency directory returns its seeded dial number and restricts edits',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const resident=await user(),admin=await user('super_admin');
 const entry=async()=>(await ok(api('directory'))).find(x=>x.id==='national-999');
 assert.equal((await entry()).phone,'999');
 const edit={...(await entry()),phone:'invalid'};
 await ok(api('directory',edit),401);await ok(api('directory',edit,resident),403);
 await ok(api('directory',edit,admin),400);assert.equal((await entry()).phone,'999');
});

test('G11 historical geography counts verified cases in scope and averages complete coordinate pairs',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const owner=await user(),fire=await user('supervisor','fire'),police=await user('agency_admin','police'),central=await user('super_admin');
 seedGeography(DB.raw,owner.id,Date.now());
 const areas=async u=>(await ok(api('staff/analytics',undefined,u))).areas
  .map(x=>[x.area.toLowerCase(),x.total,x.lat,x.lon]).sort((a,b)=>a[0].localeCompare(b[0]));
 assert.deepEqual(await areas(fire),[['badda',6,23.84,90.59],['kalshi',5,null,null]]);
 assert.deepEqual(await areas(police),[['police area',5,20,80]]);
 assert.deepEqual(await areas(central),[['badda',6,23.84,90.59],['kalshi',5,null,null],['police area',5,20,80],['tejgaon',5,24,89]]);
});

test('G11 rolling map uses its 28-day cohort, threshold and seven-day boundary',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const owner=await user(),fire=await user('supervisor','fire'),central=await user('super_admin');
 const at=Date.now();t.mock.method(Date,'now',()=>at);seedGeography(DB.raw,owner.id,at);
 DB.raw.prepare('UPDATE incident_cases SET created=? WHERE created=?').run(at+day,at-28*day-1);
 const rows=await ok(api('risk',undefined,fire)),b=rows.find(x=>x.area.toLowerCase()==='badda');
 assert.deepEqual(rows.map(x=>x.area.toLowerCase()).sort(),['badda','kalshi']);
 assert.deepEqual([b.cases,b.lat,b.lon,b.recent,b.crime],[5,23.76,90.38,3,0]);
 const k=rows.find(x=>x.area==='Kalshi');assert.deepEqual([k.lat,k.lon],[null,null]);
 const all=await ok(api('risk',undefined,central)),tejgaon=all.find(x=>x.area==='Tejgaon');
 assert.deepEqual([tejgaon.cases,tejgaon.lat,tejgaon.lon,tejgaon.crime],[5,24,89,1]);
 t.mock.method(Date,'now',()=>at+1);
 assert.ok(!(await ok(api('risk',undefined,fire))).some(x=>x.area.toLowerCase()==='badda'));
});

test('G11 both geographic endpoints enforce analytics permission, department scope and read-only access',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const resident=await user(),responder=await user('responder','fire'),desk=await user('supervisor','fire');
 for(const route of ['staff/analytics','risk']){
  await ok(api(route),401);await ok(api(route,undefined,resident),403);
  await ok(api(route,undefined,responder),403);await ok(api(route,{},desk),405);
 }
 seedGeography(DB.raw,resident.id,now()-day);
 for(const route of ['staff/analytics','risk']){
  const result=await ok(api(route+'?department=police',undefined,desk));
  const rows=route==='risk'?result:result.areas;
  assert.ok(rows.length);assert.ok(!JSON.stringify(rows).includes('Police area'));
  assert.ok(!JSON.stringify(rows).includes('Private fixture'));
 }
 DB.raw.exec("INSERT INTO role_rules VALUES('supervisor','analytics',0)");
 for(const route of ['staff/analytics','risk'])await ok(api(route,undefined,desk),403);
});

const redPixel=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC','base64');
function avatar(env,user,method='GET',body,query='',headers={}){
 return worker.fetch(new Request(origin+'/api/v2/avatar'+query,{method,headers:{...(user?{Cookie:user.c}:{}),...headers},body}),env);
}

test('J3 avatar bytes and profile pointer survive reopening and remain scoped to the session owner',async t=>{
 const file=path.join(temp(),'picture.sqlite'),{env,user,api}=rig(file);t.after(()=>env.DB.raw.close());
 const owner=await user(),other=await user('super_admin');
 assert.equal((await avatar(env,owner)).status,404);
 assert.equal((await avatar(env,owner,'POST',redPixel)).status,200);
 env.DB.raw.close();env.DB=openDatabase(file);
 assert.equal((await ok(api('me',undefined,owner))).avatar,'/api/v2/avatar');
 const response=await avatar(env,owner);assert.equal(response.status,200);
 assert.equal(response.headers.get('content-type'),'image/png');assert.equal(response.headers.get('x-content-type-options'),'nosniff');
 assert.equal(response.headers.get('cache-control'),'private, no-store');
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),redPixel);
 assert.equal((await avatar(env,other,'GET',undefined,'?account='+owner.id)).status,404);
 assert.equal((await ok(api('me',undefined,other))).avatar,null);
 assert.equal((await avatar(env,null)).status,401);assert.equal((await avatar(env,null,'POST',redPixel)).status,401);
 assert.equal((await avatar(env,owner,'POST',redPixel,'',{Origin:'https://other.test'})).status,403);
 assert.equal((await avatar(env,owner,'DELETE')).status,405);
 assert.equal((await avatar(env,other,'POST',redPixel,'?account='+owner.id)).status,200);
 assert.equal(env.DB.raw.prepare('SELECT count(*) AS n FROM avatars').get().n,2);
});

test('J3 rejects unsupported, oversized and interrupted uploads without replacing a saved picture',async t=>{
 const {env,user}=rig();t.after(()=>env.DB.raw.close());const owner=await user();
 // A valid ancillary PNG text chunk puts the upload exactly on the inclusive limit.
 const chunk=Buffer.alloc(128*1024-redPixel.length,0x61);
 chunk.writeUInt32BE(chunk.length-12);chunk.write('tEXtComment\0',4,'ascii');
 chunk.writeUInt32BE(crc32(chunk.subarray(4,-4)),chunk.length-4);
 const exact=Buffer.concat([redPixel.subarray(0,-12),chunk,redPixel.subarray(-12)]);
 assert.equal((await avatar(env,owner,'POST',exact)).status,200);
 assert.deepEqual(Buffer.from(await (await avatar(env,owner)).arrayBuffer()),exact);
 assert.equal((await avatar(env,owner,'POST',redPixel)).status,200);
 for(const [file,code] of [[Buffer.from('Plain text'),415],[Buffer.alloc(0),415],[Buffer.alloc(128*1024+1),413],[redPixel.subarray(0,-12),415]]){
  const response=await avatar(env,owner,'POST',file,'',{'Content-Type':'image/png'});
  assert.equal(response.status,code);assert.ok((await response.json()).error);
 }
 assert.deepEqual(Buffer.from(await (await avatar(env,owner)).arrayBuffer()),redPixel);
});

test('J3 local D1 returns a byte-identical profile image through the authenticated Worker route',async t=>{
 const {Miniflare}=await import('miniflare');
 const mf=new Miniflare({workers:[{config:{name:'pictures',compatibilityDate:'2025-01-01',
  manifest:{mainModule:'fixture.mjs',modules:{'fixture.mjs':{type:'esm',contents:'export default {fetch(){return new Response()}}'}}},
  env:{DB:{type:'d1',id:'disposable'}}}}],resourcePersistencePath:temp(),cf:false,enableDevRegistry:false,telemetry:{enabled:false}});
 t.after(()=>mf.dispose());
 const {DB,env,user}=rig();t.after(()=>DB.raw.close());const owner=await user();
 const d1=await mf.getD1Database('DB','pictures');
 // Use the real migrated table definitions and a fresh fixture account/session.
 for(const name of ['departments','accounts','sessions','avatars','operations_precondition','enforce_operations_precondition']){
  await d1.prepare(DB.raw.prepare('SELECT sql FROM sqlite_schema WHERE name=?').get(name).sql).run();
 }
 await d1.prepare("INSERT INTO accounts(id,name,email,phone,password,status,document_type,created) VALUES(?,'Fixture','owner@helper.test','fixture','fixture','active','fixture',?)").bind(owner.id,now()).run();
 const runtime={...env,DB:d1},session={c:(await issueSession(runtime,owner,'fixture',false)).cookie.split(';')[0]};
 assert.equal((await avatar(runtime,session,'POST',redPixel)).status,200);
 const response=await avatar(runtime,session);assert.equal(response.status,200);
 assert.deepEqual(Buffer.from(await response.arrayBuffer()),redPixel);
});

test('a valid reconsideration reopens the case, closes active flags and preserves both decisions', async () => {
 const {api,user,DB}=rig();
 const owner=await user(), reviewer=await user('supervisor','fire'), other=await user('supervisor','medical');
 await ok(api('cases',caseData,owner),201);
 const {id,receipt}=await ok(api('cases',caseData,owner),201); // Repeated narrative produces an intake flag.
 const base='cases/'+id;
 for(const decision of ['false','needs review']){
  await ok(api(base+'/verify',{result:decision},reviewer));
  const held=(await ok(api(base,undefined,owner))).item;
  assert.equal(held.stage,'False / Needs Review');
  assert.equal(held.verified,0);
  await ok(api(base+'/update',{kind:'human review',body:'Please reconsider this case.'},owner));
  assert.ok((await ok(api('staff/reviews',undefined,reviewer))).some(row=>row.id===id));
  assert.ok((await ok(api('staff/analytics',undefined,reviewer))).flags.some(row=>row.id===id));
  await ok(api(base+'/verify',{result:'valid'},owner),403);
  await ok(api(base+'/verify',{result:'valid'},other),404);
  await ok(api(base+'/verify',{result:'valid'},reviewer));
  const approved=(await ok(api(base,undefined,owner))).item;
  assert.equal(approved.stage,'Pending');
  assert.equal(approved.verified,1);
  assert.equal((await ok(api('receipt',{receipt}))).stage,approved.stage);
  assert.ok(!(await ok(api('staff/reviews',undefined,reviewer))).some(row=>row.id===id));
  assert.ok(!(await ok(api('staff/analytics',undefined,reviewer))).flags.some(row=>row.id===id));
 }
 const decisions=['false','valid','needs review','valid'];
 for(const rows of [
  DB.raw.prepare("SELECT actor,body AS decision,created FROM case_history WHERE report=? AND kind='review' ORDER BY id").all(id),
  DB.raw.prepare("SELECT actor,note AS decision,created FROM audit WHERE target=? AND action='case_review' ORDER BY id").all(id)
 ]){
  assert.deepEqual(rows.map(row=>row.decision),decisions);
  assert.ok(rows.every(row=>row.actor===reviewer.id && row.created>0));
 }
 assert.ok(JSON.parse(DB.raw.prepare('SELECT flags FROM analysis WHERE report=?').get(id).flags).length);
 await ok(api(base+'/status',{stage:'In Progress'},reviewer));
 await ok(api(base+'/verify',{result:'valid'},reviewer));
 assert.equal((await ok(api(base,undefined,owner))).item.stage,'In Progress');
 await ok(api(base+'/status',{stage:'False / Needs Review'},reviewer));
 assert.equal((await ok(api(base,undefined,owner))).item.verified,0);
 // An old valid decision could already have left this flag set on the held stage.
 DB.raw.prepare('UPDATE incident_cases SET verified=1 WHERE report_id=?').run(id);
 await ok(api(base+'/verify',{result:'valid'},reviewer));
 assert.equal((await ok(api(base,undefined,owner))).item.stage,'Pending');
 DB.raw.close();
});

test('Dhaka date filters use adjacent half-open ranges and retain the inclusive until API', async () => {
 const {api,user,DB}=rig(),owner=await user();
 const {id}=await ok(api('cases',caseData,owner),201);
 const start=startOfDhakaDay('2026-12-02'),end=startOfDhakaDay('2026-12-02',1);
 assert.equal(start,Date.parse('2026-12-01T18:00:00Z'));
 assert.equal(end,Date.parse('2026-12-02T18:00:00Z'));
 assert.equal(startOfDhakaDay('2026-12-03'),end);
 assert.equal(startOfDhakaDay('2026-12-31',1),startOfDhakaDay('2027-01-01'));
 const read=async query=>(await ok(api('cases?scope=mine&'+query,undefined,owner))).items.map(row=>row.id);
 for(const [instant,onDec2] of [[start-1,false],[start,true],[start+3600000,true],[end-1,true],[end,false]]){
  DB.raw.prepare('UPDATE incident_cases SET created=? WHERE report_id=?').run(instant,id);
  assert.deepEqual(await read('since='+start+'&before='+end),onDec2?[id]:[]);
  assert.deepEqual(await read('since='+instant+'&until='+instant),[id]);
 }
 DB.raw.close();
});

test('case status, history, audit and owner notice commit together on retry',async()=>{
 const {DB,api,user,count}=rig();
 const owner=await user(),supervisor=await user('supervisor','fire');
 const {id}=await ok(api('cases',caseData,owner),201);
 const change=()=>api('cases/'+id+'/status',{stage:'In Progress'},supervisor);
 const records=()=>[
  count("SELECT count(*) AS n FROM case_history WHERE report=? AND kind='status'",id),
  count("SELECT count(*) AS n FROM audit WHERE target=? AND action='case_status'",id),
  count("SELECT count(*) AS n FROM notifications WHERE report=? AND account=? AND kind='status'",id,owner.id)
 ];
 DB.raw.exec("CREATE TEMP TRIGGER stop_status_notice BEFORE INSERT ON notifications WHEN NEW.kind='status' BEGIN SELECT RAISE(ABORT,'test failure'); END");
 await ok(change(),503);
 assert.equal(DB.prepare('SELECT stage FROM incident_cases WHERE report_id=?').bind(id).first().stage,'Pending');
 assert.deepEqual(records(),[0,0,0]);
 DB.raw.exec('DROP TRIGGER stop_status_notice');
 assert.equal((await ok(change())).stage,'In Progress');
 await ok(change(),409);
 assert.deepEqual(records(),[1,1,1]);
 DB.raw.close();
});

test('migration: a populated database is snapshotted once before pending migrations, with records intact',async()=>{
 const dir=temp(),file=path.join(dir,'helper.sqlite');let d=openDatabase(file);
 assert.equal(fs.readdirSync(dir).filter(f=>f.includes('.before-')).length,0);
 d.prepare("INSERT INTO reports VALUES('keep','r','item','Kept record','Mirpur','Stop','Details','date','date','active',NULL,NULL,'','')").run();
 d.raw.exec('DROP TABLE schema_migrations; DROP TABLE feedback_reviews; DROP TABLE directory_locations; DROP TABLE system_state;');d.raw.close();
 d=openDatabase(file);const copies=fs.readdirSync(dir).filter(f=>f.includes('.before-'));assert.equal(copies.length,1);
 assert.equal(d.prepare("SELECT title FROM reports WHERE id='keep'").first().title,'Kept record');
 assert.equal(d.raw.prepare('SELECT count(*) AS n FROM schema_migrations').get().n,migrationFiles().length);d.raw.close();
 openDatabase(file).raw.close();assert.equal(fs.readdirSync(dir).filter(f=>f.includes('.before-')).length,1);
});
test('backup and restore: verified snapshot restores data, rejects tampering, keeps replaced data',()=>{
 const base=temp(),data=path.join(base,'data');fs.mkdirSync(path.join(data,'evidence'),{recursive:true});fs.writeFileSync(path.join(data,'app.key'),'k');fs.writeFileSync(path.join(data,'evidence','a'),'media');
 const d=openDatabase(path.join(data,'helper.sqlite'));d.prepare("INSERT INTO platform_config VALUES('marker','before')").run();
 const snap=backup(data,path.join(base,'snaps'));d.prepare("UPDATE platform_config SET value='after'").run();d.raw.close();
 verify(snap);const old=restore(snap,data);const r=openDatabase(path.join(data,'helper.sqlite'));assert.equal(r.prepare('SELECT value FROM platform_config').first().value,'before');r.raw.close();
 assert.equal(fs.readFileSync(path.join(data,'evidence','a'),'utf8'),'media');assert.ok(fs.existsSync(path.join(old,'helper.sqlite')));
 fs.writeFileSync(path.join(snap,'evidence','a'),'changed');assert.throws(()=>restore(snap,data),/missing or changed/);assert.ok(fs.existsSync(path.join(data,'helper.sqlite')));
});
test('case integrity: false alarm withdraws visibility, a reporter cannot override a closed case, only the reporter rates responders',async()=>{
 const {api,user}=rig(),owner=await user(),near=await user(),sup=await user('supervisor','fire'),r=await ok(api('cases',caseData,owner),201),base='cases/'+r.id;
 await ok(api(base+'/verify',{result:'valid'},sup));await ok(api(base,undefined,near));
 await ok(api(base+'/update',{kind:'false alarm',body:'It was cooking smoke.'},owner));
 assert.equal((await ok(api(base,undefined,owner))).item.stage,'False / Needs Review');await ok(api(base,undefined,near),404);
 await ok(api(base+'/update',{kind:'help arrived',body:'Mark resolved'},owner),409);
 await ok(api(base+'/status',{stage:'Pending'},sup));await ok(api(base+'/verify',{result:'valid'},sup));await ok(api(base+'/status',{stage:'Resolved'},sup));
 await ok(api(base+'/feedback',{target:'responders',rating:1,body:'Not my report'},near),403);await ok(api(base+'/feedback',{target:'responders',rating:5,body:'Fast response'},owner));
});
test('human review requests and feedback moderation are scoped to verifiers in the department',async()=>{
 const {api,user}=rig(),owner=await user(),sup=await user('supervisor','fire'),medical=await user('supervisor','medical'),r=await ok(api('cases',caseData,owner),201),base='cases/'+r.id;
 await ok(api(base+'/verify',{result:'false'},sup));await ok(api(base+'/update',{kind:'human review',body:'Please look again.'},owner));
 await ok(api('staff/reviews',undefined,owner),403);assert.equal((await ok(api('staff/reviews',undefined,sup))).length,1);assert.equal((await ok(api('staff/reviews',undefined,medical))).length,0);
 await ok(api(base+'/verify',{result:'valid'},sup));assert.equal((await ok(api('staff/reviews',undefined,sup))).length,0);
 await ok(api(base+'/feedback',{target:'scam',rating:1,body:'Asked me for money'},owner));
 await ok(api('staff/feedback',undefined,owner),403);assert.equal((await ok(api('staff/feedback',undefined,medical))).length,0);
 const [item]=await ok(api('staff/feedback',undefined,sup));await ok(api('staff/feedback',{id:item.id,decision:'upheld',note:'Checked'},medical),404);await ok(api('staff/feedback',{id:item.id,decision:'upheld',note:'Checked'},sup));
 assert.equal((await ok(api('staff/feedback',undefined,sup)))[0].status,'upheld');
 await ok(api(base+'/feedback',{target:'scam',rating:2,body:'Edited text'},owner));assert.equal((await ok(api('staff/feedback',undefined,sup)))[0].status,null);
});
test('external queue honours preferences and silent mode; SOS overrides silence; announcements have scoped history',async()=>{
 const {api,user,env,sent}=rig(),owner=await user(),loud=await user('citizen',null,{sms:true,email:true}),quiet=await user('citizen',null,{sms:true,mode:'silent'}),none=await user(),sup=await user('supervisor','fire'),medical=await user('supervisor','medical');
 const to=u=>{const n=u.id.slice(1).padStart(2,'0');return sent.filter(m=>m.to===u.email||m.to==='+88017100000'+n);};
 const flush=async()=>{for(let i=0;i<5;i++)await drain(env);};
 const a=await ok(api('cases',caseData,owner),201);await ok(api('cases/'+a.id+'/verify',{result:'valid'},sup));await ok(api('cases/'+a.id+'/verify',{result:'valid'},sup));await flush();
 assert.equal(to(loud).length,2);assert.equal(to(quiet).length,1);assert.equal(to(none).length,0);
 sent.length=0;const s=await ok(api('cases',{...caseData,sos:true,details:'Help needed now'},owner),201);await ok(api('cases/'+s.id+'/verify',{result:'valid'},sup));await flush();assert.equal(to(quiet).length,1);
 sent.length=0;await ok(api('staff/announce',{kind:'Safety tip',area:'Mirpur',body:'Check your smoke alarm.'},sup),201);await flush();assert.equal(to(loud).length,2);assert.equal(to(quiet).length,0);
 assert.equal((await ok(api('staff/announcements',undefined,sup))).length,1);assert.equal((await ok(api('staff/announcements',undefined,medical))).length,0);await ok(api('staff/announcements',undefined,owner),403);
});
test('alert audiences respect department, area, modes, categories, severity and channel opt-ins',async t=>{
 const {DB,env,api,user,sent}=rig();t.after(()=>DB.raw.close());
 const owner=await user(),desk=await user('supervisor','fire',{mode:'silent',email:true});
 const selected=await user('responder','fire',{sms:true,alertCategories:['Fire'],alertSeverities:['urgent']});
 const mismatch=await user('responder','fire',{email:true,alertCategories:['Crime']});
 const unrelated=await user('responder','medical',{email:true});
 const near=await user('citizen',null,{mode:'silent',email:true,alertCategories:[],alertSeverities:[]});
 const far=await user('citizen',null,{area:'Outside',email:true});
 const get=who=>ok(api('notifications',undefined,who));
 const {id}=await ok(api('cases',{...caseData,visibility:'authority',severity:'urgent'},owner),201);
 await drain(env);
 assert.equal((await get(selected)).find(x=>x.kind==='duty').report,null);
 assert.deepEqual(await get(mismatch),[]);assert.deepEqual(await get(unrelated),[]);
 assert.equal((await get(desk)).find(x=>x.kind==='case').report,id);
 assert.equal(sent.length,1);assert.equal(sent[0].ch,'sms');
 assert.doesNotMatch(sent[0].text,/Fire|Mirpur|Smoke/);
 await ok(api('cases/'+id+'/verify',{result:'valid'},desk));
 assert.deepEqual(await get(near),[]);
 await ok(api('preferences',{alertCategories:['Fire'],alertSeverities:['routine'],email:true,sms:false},mismatch));
 await ok(api('preferences',{alertCategories:'Fire'},mismatch),400);
 await ok(api('preferences',{alertSeverities:['invented']},mismatch),400);
 await ok(api('cases',{...caseData,visibility:'authority',severity:'routine'},owner),201);
 await drain(env);
 assert.equal(sent.filter(x=>x.to===mismatch.email).length,1);
 assert.doesNotMatch(sent.find(x=>x.to===mismatch.email).text,/Fire|Mirpur|Smoke/);
 const emergency=await ok(api('cases',{...caseData,sos:true},owner),201);
 await ok(api('cases/'+emergency.id+'/verify',{result:'valid'},desk));await drain(env);
 assert.ok((await get(near)).some(x=>x.kind==='sos'&&x.report===emergency.id));
 assert.ok(sent.some(x=>x.to===near.email));
 assert.ok((await get(desk)).some(x=>x.kind==='sos'&&x.report===emergency.id));
 assert.ok((await get(selected)).some(x=>x.kind==='duty-critical'&&x.report===null));
 assert.deepEqual(await get(far),[]);
 const publicOnly=await get(unrelated);assert.equal(publicOnly.length,1);
 assert.equal(publicOnly[0].report,emergency.id);assert.equal(publicOnly[0].kind,'sos');
 await ok(api('cases/'+emergency.id+'/verify',{result:'false'},desk));
 assert.equal((await get(near)).find(x=>x.kind==='sos').report,null);
 assert.doesNotMatch((await get(near)).find(x=>x.kind==='sos').body,/Fire|Mirpur/);
 const exported=await ok(api('export',{currentPassword:pw},near));
 assert.equal(exported.notifications.find(x=>x.kind==='sos').report,null);
 assert.doesNotMatch(exported.notifications.find(x=>x.kind==='sos').body,/Fire|Mirpur/);
});

test('announcement policy applies area or bounds plus ordinary preferences, with an essential override',async t=>{
 const {DB,env,api,user,sent}=rig();t.after(()=>DB.raw.close());
 const actor=await user('supervisor','fire',{area:'Other'});
 const near=await user('citizen',null,{mode:'nearby',email:true});
 const muted=await user('citizen',null,{mode:'silent',email:true});
 const noRoutine=await user('citizen',null,{alertSeverities:['urgent'],email:true});
 const far=await user('citizen',null,{area:'Other',email:true,location:'always'});
 const send=(kind,more={})=>ok(api('staff/announce',{kind,area:'mirpur',body:'A fixture bulletin.',...more},actor),201);
 const get=who=>ok(api('notifications',undefined,who));
 await send('Safety tip');await drain(env);
 assert.equal((await get(near)).length,1);assert.equal((await get(muted)).length,0);
 assert.equal((await get(noRoutine)).length,0);assert.equal((await get(far)).length,0);
 assert.deepEqual(sent.map(x=>x.to),[near.email]);
 await send('Evacuation');await drain(env);
 assert.ok((await get(muted)).some(x=>x.kind==='Evacuation'));
 assert.ok((await get(noRoutine)).some(x=>x.kind==='Evacuation'));
 assert.ok(!(await get(far)).some(x=>x.kind==='Evacuation'));
 await ok(api('alert-location',{lat:23.8,lon:90.4},far));
 await send('Emergency warning',{bounds:[23,90,24,91]});
 assert.ok((await get(far)).some(x=>x.kind==='Emergency warning'));
 assert.ok(!(await get(near)).some(x=>x.kind==='Emergency warning'));
});

test('notification stream pages without gaps and cooldown is independent of polling',async t=>{
 const {DB,api,user}=rig();t.after(()=>DB.raw.close());
 const admin=await user('super_admin'),owner=await user(),other=await user();
 await ok(api('staff/config',{name:'alert_cooldown_seconds',value:0},admin));
 await ok(api('staff/config',{name:'alert_interval_seconds',value:14},admin));
 await ok(api('staff/config',{name:'alert_cooldown_seconds',value:301},admin),400);
 await ok(api('staff/config',{name:'alert_cooldown_seconds',value:42},owner),403);
 const cap=await ok(api('capabilities'));assert.equal(cap.alertCooldown,0);assert.equal(cap.alertInterval,14);
 const insert=DB.raw.prepare("INSERT INTO notifications(account,kind,body,created) VALUES(?,'security',?,?)");
 for(let i=0;i<105;i++){insert.run(owner.id,String(i),now());insert.run(other.id,'other account',now());}
 const first=await ok(api('notifications?stream=1&after=0',undefined,owner));assert.equal(first.length,100);
 const remainder=await ok(api('notifications?stream=1&after='+first.at(-1).id,undefined,owner));
 assert.deepEqual([...first,...remainder].map(x=>x.body),Array.from({length:105},(_,i)=>String(i)));
 const latest=await ok(api('notifications',undefined,owner));assert.equal(latest[0].body,'104');
});

test('foreground batching prioritizes earlier essentials, holds ordinary alerts and rechecks preferences',()=>{
 const ordinary={kind:'Announcement',severity:'routine',id:1},urgent={kind:'sos',id:2},newer={kind:'case',category:'Crime',severity:'urgent',id:3};
 const first=notificationBatch([ordinary,urgent,newer],{mode:'all'},0,100,500);
 assert.deepEqual(first.show,[urgent]);assert.deepEqual(first.remaining,[ordinary,newer]);
 const waiting=notificationBatch(first.remaining,{},0,499,500);assert.deepEqual(waiting.show,[]);
 const changed=notificationBatch(waiting.remaining,{alertCategories:['Fire']},0,500,500);
 assert.deepEqual(changed.show,[ordinary]);assert.equal(changed.lastOrdinary,500);
 assert.deepEqual(notificationBatch([ordinary,urgent],{mode:'silent',alertSeverities:[]},0,10,500).show,[urgent]);
});


test('notification pages and mark-all stay inside the account; data export needs the password and omits secrets',async()=>{
 const {api,user,DB,count}=rig(),u=await user(),other=await user();
 for(let i=0;i<120;i++)DB.prepare("INSERT INTO notifications(account,kind,body,created) VALUES(?,'case',?,?)").bind(i<110?u.id:other.id,'note '+i,now()).run();
 const first=await ok(api('notifications',undefined,u)),rest=await ok(api('notifications?before='+first.at(-1).id,undefined,u));assert.equal(first.length,100);assert.equal(rest.length,10);
 await ok(api('notifications',{all:true,through:999999},u));assert.equal(count('SELECT count(*) AS n FROM notifications WHERE seen=0'),10);
 await ok(api('cases',caseData,u),201);await ok(api('cases',{...caseData,details:'Someone else private report text'},other),201);
 await ok(api('export',{currentPassword:'wrong-password'},u),403);const x=await ok(api('export',{currentPassword:pw},u)),text=JSON.stringify(x);
 assert.equal(x.reports.length,1);assert.ok(!text.includes('Someone else private'));assert.ok(!text.includes(other.email));for(const key of ['password','document_enc','totp_enc'])assert.ok(!text.includes(key));
});
test('account erasure clears live location and protects the last super administrator',async()=>{
 const {api,user,count}=rig(),u=await user('citizen',null,{location:'report'}),admin=await user('super_admin'),r=await ok(api('cases',caseData,u),201);
 await ok(api('sharing/'+r.id,{lat:23.7,lon:90.3},u));await ok(api('delete-account',{currentPassword:pw,confirm:'DELETE'},u));assert.equal(count('SELECT count(*) AS n FROM location_shares'),0);
 await ok(api('delete-account',{currentPassword:pw,confirm:'DELETE'},admin),409);await ok(api('me',undefined,admin));
});
test('station positions, people search, audit pages and system status are permission checked',async()=>{
 const {api,user,env}=rig(),citizen=await user(),admin=await user('super_admin'),agency=await user('agency_admin','fire');
 const entry={name:'Fixture station',area:'Test',phone:'1234',source:'https://example.test/c',department:'fire'};
 await ok(api('directory',{...entry,lat:23.7},admin),400);const {id}=await ok(api('directory',{...entry,lat:23.7,lon:90.4},admin));
 assert.equal((await ok(api('directory'))).find(x=>x.id===id).lat,23.7);await ok(api('directory',{...entry,id},admin));assert.equal((await ok(api('directory'))).find(x=>x.id===id).lat,null);
 assert.equal((await ok(api('staff/people?q=u1@helper',undefined,admin))).length,1);await ok(api('staff/people?status=nonsense',undefined,admin),400);
 assert.ok((await ok(api('staff/people?q=u2@helper',undefined,agency))).length===0,'agency scope still applies to search');
 const log=await ok(api('staff/audit',undefined,admin));assert.equal((await ok(api('staff/audit?before=1',undefined,admin))).length,0);assert.ok(log.length);
 await ok(api('staff/system',undefined,citizen),403);await ok(api('staff/system',undefined,agency),403);
 const status=await ok(api('staff/system',undefined,admin));assert.match(status.adapters.delivery,/development/);assert.match(status.adapters.dispatch,/not connected/);
});
test('approval confirmation is queued by email and SMS',async()=>{
 const {api,user,DB,env,sent}=rig(),admin=await user('super_admin'),p=await user();DB.prepare("UPDATE accounts SET status='pending' WHERE id=?").bind(p.id).run();
 await ok(api('staff/person',{id:p.id,action:'approve',note:'Fixture review'},admin));await drain(env);assert.deepEqual(sent.filter(m=>m.text.includes('account review')).map(m=>m.ch).sort(),['email','sms']);
});
test('local server runs maintenance and drains the development outbox without a hosted scheduler',async()=>{
 const data=temp(),port=19000+Math.floor(Math.random()*500),seed=openDatabase(path.join(data,'helper.sqlite'));
 const child=spawn(process.execPath,['--experimental-sqlite',...process.execArgv.filter(a=>a.startsWith('--import')),'tools/dev.mjs'],{cwd:root,env:{...process.env,PORT:String(port),HELPER_DEV_DATA:data},stdio:['ignore','pipe','inherit']});
 try{await once(child.stdout,'data');let ran=false;for(let i=0;i<50&&!ran;i++){ran=!!seed.prepare("SELECT value FROM system_state WHERE name='last_maintenance'").first();await new Promise(r=>setTimeout(r,100));}assert.ok(ran);}finally{child.kill();seed.raw.close();}
});
