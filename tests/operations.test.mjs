import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import {spawn} from 'node:child_process';import {once} from 'node:events';
import worker from '../worker.mjs';import {openDatabase,root,migrationFiles} from '../tools/local-db.mjs';import {backup,verify,restore} from '../tools/backup.mjs';import {drain} from '../platform/delivery.mjs';import {password,issueSession,now} from '../platform/core.mjs';
import {startOfDhakaDay} from '../public/ui.mjs';
const origin='https://helper.test',pw='Secret-test-password-21';
const caseData={category:'Fire',title:'Smoke at the bus stand',area:'Mirpur',landmark:'Public stop',details:'Smoke reported near the public bus stand',visibility:'nearby',severity:'critical',anonymous:true};
const temp=()=>fs.mkdtempSync(path.join(os.tmpdir(),'helper-ops-'));
function rig(){
 const DB=openDatabase(),sent=[];const env={DB,APP_SECRET:'development fixture only '.repeat(2),DEV_DELIVERY:{send:(ch,to,text)=>{sent.push({ch,to,text});return 'development';}}};
 async function api(route,o,who){const headers={'Content-Type':'application/json'};if(who)headers.Cookie=who.c;const r=await worker.fetch(new Request(origin+'/api/v2/'+route,{method:o===undefined?'GET':'POST',headers,body:o===undefined?undefined:JSON.stringify(o)}),env);return {s:r.status,b:await r.json()};}
 let n=0;async function user(role='citizen',dept=null,preferences={}){const i=++n,id='u'+i;DB.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,department,document_type,identity_ok,email_ok,phone_ok,preferences,created) VALUES(?,?,?,?,?,?,'active',?,'NID',1,1,1,?,?)").bind(id,'User '+i,id+'@helper.test','+88017100000'+String(i).padStart(2,'0'),await password(env,pw),role,dept,JSON.stringify({area:'Mirpur',...preferences}),now()).run();return {id,email:id+'@helper.test',c:(await issueSession(env,{id},'test',false)).cookie.split(';')[0]};}
 const count=(sql,...a)=>DB.prepare(sql).bind(...a).first().n;
 return {DB,env,api,user,sent,count};
}
const ok=async(p,status=200)=>{const r=await p;assert.equal(r.s,status,JSON.stringify(r.b));return r.b;};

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
 assert.equal(to(loud).length,2);assert.equal(to(quiet).length,0);assert.equal(to(none).length,0);
 sent.length=0;const s=await ok(api('cases',{...caseData,sos:true,details:'Help needed now'},owner),201);await ok(api('cases/'+s.id+'/verify',{result:'valid'},sup));await flush();assert.equal(to(quiet).length,1);
 sent.length=0;await ok(api('staff/announce',{kind:'Safety tip',area:'Mirpur',body:'Check your smoke alarm.'},sup),201);await flush();assert.equal(to(loud).length,2);assert.equal(to(quiet).length,0);
 assert.equal((await ok(api('staff/announcements',undefined,sup))).length,1);assert.equal((await ok(api('staff/announcements',undefined,medical))).length,0);await ok(api('staff/announcements',undefined,owner),403);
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
 const {api,user,count}=rig(),u=await user(),admin=await user('super_admin'),r=await ok(api('cases',caseData,u),201);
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
