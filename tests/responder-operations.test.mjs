import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import worker from '../worker.mjs';
import {openDatabase,root} from '../tools/local-db.mjs';
import {issueSession} from '../platform/core.mjs';
import {classify} from '../platform/intelligence.mjs';

function account(db,id,role,department){
 db.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,department,document_type,created) VALUES(?,?,?,?,?,?,'active',?,'fixture',1)")
  .run(id,id,id+'@example.test',id,'fixture',role,department);
}
function seedReport(db,id,category='Fire',details='Private narrative',at=100){
 db.prepare("INSERT INTO reports VALUES(?,?,?,?,'Mirpur','Stand',?,? ,?,'pending',NULL,NULL,'','')").run(id,id,category,'Case '+id,details,'fixture','fixture');
 db.prepare("INSERT INTO incident_cases(report_id,owner,visibility,anonymous,severity,sos,stage,verified,department,created,changed) VALUES(?,'owner','authority',1,'routine',0,'Pending',1,?,?,?)")
  .run(id,category==='Fire'?'fire':'police',at,at);
}
async function fixture(t){
 const DB=openDatabase(),db=DB.raw,env={DB,APP_SECRET:'disposable-responder-operations-fixture'},cookies={};
 t.after(()=>db.close());
 for(const [name,role,dept] of [['owner','citizen',null],['desk','supervisor','fire'],['otherdesk','supervisor','police'],['one','responder','fire'],['two','responder','fire'],['peer','responder','fire'],['other','responder','police']]){
  account(db,name,role,dept);
  if(role==='responder')db.prepare("UPDATE accounts SET preferences=json_set(preferences,'$.location','report') WHERE id=?").run(name);
  cookies[name]=(await issueSession(env,{id:name},'fixture',false)).cookie.split(';')[0];
 }
 for(const team of ['A','B'])db.prepare("INSERT INTO teams VALUES(?,'fire',?,1)").run(team,'Team '+team);
 seedReport(db,'h-fire');seedReport(db,'h-second');
 const call=async(who,route,body)=>{
  const res=await worker.fetch(new Request('https://helper.test/api/v2/'+route,{method:body===undefined?'GET':'POST',
   headers:{Cookie:cookies[who]||'','Content-Type':'application/json'},body:JSON.stringify(body)}),env);
  return {status:res.status,body:await res.json()};
 };
 async function api(who,route,body,expected=200){const r=await call(who,route,body);assert.equal(r.status,expected,route+' '+JSON.stringify(r.body));return r.body;}
 const offer=(person,team='A',id='h-fire')=>api('desk','cases/'+id+'/assign',{responder:person,team});
 const decision=(person,id,value='accepted',reason)=>api(person,'responder/decision',{id,decision:value,reason});
 return {DB,db,api,call,offer,decision};
}

test('duty and dispatch enforce scoped eligibility, preserve teams and log the declaring actor',async t=>{
 const {db,api,offer}=await fixture(t);
 assert.equal((await api('one','responder')).duty.duty,'unreported');
 for(const status of ['off_duty','unavailable','busy','available']){
  await api('one','responder/duty',{status,responder:'two'});
  const d=(await api('desk','staff/directory')).find(p=>p.id==='one');
  assert.equal(d.availability,status);assert.ok(d.changed>0);
  if(status!=='available')await api('desk','cases/h-fire/assign',{responder:'one'},409);
 }
 assert.equal((await api('two','responder')).duty.duty,'unreported');
 const events=db.prepare("SELECT * FROM audit WHERE action='duty_change' ORDER BY id").all();
 assert.deepEqual(events.map(e=>e.note),['off_duty','unavailable','busy','available']);assert.ok(events.every(e=>e.actor==='one'&&e.target==='one'&&e.created>0));
 assert.ok(!(await api('desk','staff/directory')).some(p=>p.id==='other'));
 await api('owner','responder/duty',{status:'available'},403);await api('one','staff/directory',undefined,403);
 await api('desk','cases/h-fire/assign',{responder:'other'},400);
 db.exec("UPDATE teams SET available=0 WHERE id='B'");
 await api('desk','cases/h-fire/assign',{responder:'one',team:'B'},400);
 const w=await offer('one');assert.equal(w.state,'pending');assert.equal((await offer('one')).id,w.id);
 await offer('two',null);
 assert.equal((await api('desk','cases/h-fire')).operations.assignments.length,2);
 db.exec("UPDATE teams SET available=1 WHERE id='B'");
 await api('one','responder/decision',{id:w.id,decision:'accepted'});
 await api('one','cases/h-fire/position',{lat:23.8,lon:90.4});
 const before=db.prepare('SELECT * FROM responder_work WHERE id=?').get(w.id);
 const changed=await api('desk','cases/h-fire/assign',{assignmentId:w.id,responder:'one',team:'B'});
 assert.equal(changed.id,w.id);assert.equal(changed.state,'accepted');
 const after=db.prepare('SELECT * FROM responder_work WHERE id=?').get(w.id);
 assert.deepEqual({...after,team:before.team},{...before});
 const link=db.prepare("SELECT * FROM assignments WHERE responder='one'").get();assert.equal(link.team,'B');assert.equal(link.lat,23.8);
 assert.equal(db.prepare("SELECT actor FROM audit WHERE action='assignment_team'").get().actor,'desk');
 await api('desk','cases/h-fire/assign',{assignmentId:'stale',responder:'one',team:'A'},409);
});

test('assignment decisions require the addressee, reject with reason, preserve peers and serialize competing actions',async t=>{
 const {db,api,call,offer,decision}=await fixture(t);
 const first=await offer('one'),second=await offer('two','B');
 await api('peer','responder/decision',{id:first.id,decision:'accepted'},404);
 await api('one','responder/decision',{id:first.id,decision:'rejected'},400);
 await decision('one',first.id,'rejected','Unavailable for this case');
 assert.equal((await api('desk','cases/h-fire')).item.stage,'Responders Dispatched');
 await api('one','cases/h-fire/messages',undefined,404);
 await decision('two',second.id,'rejected','Different coverage area');
 assert.equal((await api('owner','cases/h-fire')).item.stage,'Pending');
 const row=db.prepare('SELECT * FROM responder_work WHERE id=?').get(first.id);
 assert.equal(row.responder,'one');assert.ok(row.rejected>=row.offered);assert.equal(row.rejection_reason,'Unavailable for this case');
 const fresh=await offer('one');assert.notEqual(fresh.id,first.id);
 const answers=await Promise.all(['accepted','rejected'].map(value=>call('one','responder/decision',{id:fresh.id,decision:value,reason:'Coverage change'})));
 assert.deepEqual(answers.map(x=>x.status).sort(),[200,409]);
 assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE target='h-fire' AND note=?").get(fresh.id).n,1);
 const freshState=db.prepare('SELECT state FROM responder_work WHERE id=?').get(fresh.id).state;
 await decision('one',fresh.id,freshState,'Coverage change');
 assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE note=?").get(fresh.id).n,1);
});

test('simultaneous acceptances on distinct incidents cannot double-book a responder',async t=>{
 const {api,call,offer}=await fixture(t);
 await api('one','responder/duty',{status:'available'});
 const a=await offer('one'),b=await offer('one','A','h-second');
 const answers=await Promise.all([a,b].map(w=>call('one','responder/decision',{id:w.id,decision:'accepted'})));
 assert.deepEqual(answers.map(r=>r.status).sort(),[200,409]);assert.equal((await api('one','responder')).duty.availability,'busy');
});

test('handover refusal, cancellation and acceptance preserve responsibility, history, privacy and other teams',async t=>{
 const {db,api,call,offer,decision}=await fixture(t);
 const source=(await offer('one')).id;await decision('one',source);
 await offer('peer','B');
 const begin=()=>api('one','cases/h-fire/handover',{source,target:'two',team:'B',reason:'Shift change'},201);
 await api('peer','cases/h-fire/handover',{source,target:'two',reason:'Invalid actor'},403);
 await api('one','cases/h-fire/handover',{source,target:'other',reason:'Wrong department'},409);
 const refused=await begin();
 await api('one','cases/h-fire/handover',{source,target:'two',reason:'Already pending'},409);
 await api('two','cases/h-fire',undefined,404);
 const incoming=(await api('two','responder')).handovers[0];assert.equal(incoming.reason,'Shift change');assert.equal(incoming.sender,'one');assert.equal(incoming.recipient,'two');
 await api('peer','responder/handover',{id:refused.id,decision:'accepted'},404);
 await api('two','responder/handover',{id:refused.id,decision:'cancelled',reason:'Wrong party'},404);
 await api('two','responder/handover',{id:refused.id,decision:'rejected',reason:'Cannot cover'});
 const cancelled=await begin();await api('one','responder/handover',{id:cancelled.id,decision:'cancelled',reason:'Shift extended'});
 await api('one','cases/h-fire/messages',{body:'Continuing coverage'},201);
 const accepted=await begin();
 db.exec("CREATE TEMP TRIGGER fail_transfer BEFORE INSERT ON notifications WHEN NEW.kind='handover' BEGIN SELECT RAISE(ABORT,'fixture'); END");
 await api('two','responder/handover',{id:accepted.id,decision:'accepted'},503);
 assert.equal(db.prepare('SELECT state FROM responder_work WHERE id=?').get(source).state,'accepted');
 assert.equal(db.prepare('SELECT state FROM work_handovers WHERE id=?').get(accepted.id).state,'pending');
 assert.equal(db.prepare("SELECT count(*) AS n FROM responder_work WHERE responder='two'").get().n,0);
 db.exec('DROP TRIGGER fail_transfer');
 const accepts=await Promise.all([1,2].map(()=>call('two','responder/handover',{id:accepted.id,decision:'accepted'})));
 assert.ok(accepts.some(r=>r.status===200));assert.ok(accepts.every(r=>[200,409].includes(r.status)));
 await api('one','cases/h-fire/messages',{body:'No longer assigned'},404);
 await api('two','cases/h-fire/messages',{body:'Taking responsibility'},201);
 const c=await api('desk','cases/h-fire');
 assert.deepEqual(c.responders.map(r=>r.responder).sort(),['peer','two']);assert.equal(c.operations.handovers.length,3);
 assert.deepEqual(db.prepare('SELECT state,decided_by FROM work_handovers ORDER BY rowid').all().map(r=>[r.state,r.decided_by]),[['rejected','two'],['cancelled','one'],['accepted','two']]);
 const dest=db.prepare('SELECT * FROM responder_work WHERE id=(SELECT successor FROM work_handovers WHERE id=?)').get(accepted.id);
 assert.equal(dest.team,'B');assert.equal(dest.responder,'two');assert.equal(dest.state,'accepted');assert.ok(dest.accepted>=dest.offered);
 assert.ok(db.prepare('SELECT * FROM work_handovers').all().every(h=>h.decided>=h.requested&&h.requested_by==='one'));
 assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action='handover_accepted'").get().n,1);
 assert.equal(db.prepare("SELECT count(*) AS n FROM case_history WHERE kind='handover'").get().n,6);
 assert.equal((await api('one','cases?scope=desk')).items.length,0);assert.equal((await api('peer','cases/h-fire')).staff,true);
});

test('performance counts real decisions, work outcomes and measured intervals, scoped to the offer cohort',async t=>{
 const {db,api,offer,decision}=await fixture(t);
 const w=await offer('one');await decision('one',w.id);const offeredAt=Date.parse('2026-12-01T18:00:00Z');
 db.prepare('UPDATE responder_work SET offered=?,accepted=? WHERE id=?').run(offeredAt,offeredAt+60000,w.id);
 await api('peer','responder/complete',{id:w.id,outcome:'referred',note:'Wrong person'},404);
 await api('one','responder/complete',{id:w.id,outcome:'invalid',note:'Invalid outcome'},400);
 await api('one','cases/h-fire/update',{kind:'update',body:'Account check-in'});
 db.prepare('UPDATE responder_work SET first_update=? WHERE id=? AND first_update IS NOT NULL').run(offeredAt+180000,w.id);
 await api('one','cases/h-fire/update',{kind:'worsening',body:'Second update'});
 const hand=await api('one','cases/h-fire/handover',{source:w.id,target:'two',reason:'Coverage needed'},201);
 const complete={id:w.id,outcome:'referred',note:'Referred to another HELPER contact'};
 await api('one','responder/complete',complete);await api('one','responder/complete',complete);
 const row=db.prepare('SELECT * FROM responder_work WHERE id=?').get(w.id);
 assert.equal(row.completed_by,'one');assert.equal(row.completion_note,complete.note);assert.equal(row.outcome,complete.outcome);assert.ok(row.ended>0);
 db.prepare('UPDATE responder_work SET ended=? WHERE id=?').run(offeredAt+420000,w.id);
 assert.equal((await api('desk','cases/h-fire')).item.stage,'Responders Dispatched');
 assert.equal(db.prepare('SELECT state FROM work_handovers WHERE id=?').get(hand.id).state,'cancelled');
 const second=await offer('two','B');await decision('two',second.id,'rejected','Cannot attend');await offer('peer',null);
 const report=await api('desk','staff/performance');assert.equal(report.responders.length,3);
 const filtered=await api('desk','staff/performance?team=A&responder=one&since='+offeredAt+'&before='+(offeredAt+86400000));
 const r=filtered.responders[0];assert.equal(filtered.teams[0].name,'Team A');
 assert.deepEqual([r.total,r.accepted,r.rejected,r.pending,r.completed,r.handovers,r.handovers_cancelled,r.update_samples,r.mean_update_ms,r.completion_samples,r.mean_completion_ms],[1,1,0,0,1,1,1,1,120000,1,360000]);
 assert.equal(report.responders.find(r=>r.id==='two').rejected,1);
 const pending=report.responders.find(r=>r.id==='peer');assert.equal(pending.pending,1);assert.equal(pending.mean_update_ms,null);assert.equal(pending.completion_samples,0);
 assert.equal((await api('desk','staff/performance?before='+offeredAt+'&responder=one')).responders.length,0);
 assert.equal((await api('desk','staff/performance?since='+(offeredAt+1)+'&responder=one')).responders.length,0);
 await api('desk','staff/performance?since=2&before=1',undefined,400);
 for(const who of ['owner','one'])await api(who,'staff/performance',undefined,403);
 const scoped=await api('otherdesk','staff/performance?responder=one');assert.deepEqual(scoped,{responders:[],teams:[],people:[],teamChoices:[]});
 assert.ok(!JSON.stringify(report).includes(complete.note));assert.ok(!JSON.stringify(report).includes('h-fire'));
});

test('case closure atomically releases work, cancels the open handover and never invents completion',async t=>{
 const {db,api,offer,decision}=await fixture(t);const w=await offer('one');await decision('one',w.id);await offer('peer');
 const h=await api('one','cases/h-fire/handover',{source:w.id,target:'two',reason:'Request cover'},201);
 await api('desk','cases/h-fire/status',{stage:'Resolved'});
 const row=db.prepare('SELECT state,ended,outcome FROM responder_work WHERE id=?').get(w.id);
 assert.equal(row.state,'released');assert.ok(row.ended>0);assert.equal(row.outcome,null);
 await api('two','responder/handover',{id:h.id,decision:'accepted'},409);
 assert.equal((await api('desk','staff/performance')).responders.find(r=>r.id==='one').completed,0);
 await api('one','responder/complete',{id:w.id,outcome:'assistance_provided',note:'Recorded after closure'});
 assert.equal(db.prepare('SELECT completed_by FROM responder_work WHERE id=?').get(w.id).completed_by,'one');
});

test('classification stores the actual model score and routes uncertainty to human review without a case decision',async t=>{
 const {db,api}=await fixture(t);
 const sample={category:'Fire',title:'Submitted category',area:'Mirpur',landmark:'Stand',visibility:'nearby'};
 let details='Keyword smoke in the street';
 const fallback=await api('owner','assistant',{details});assert.equal(fallback.confidence,null);assert.equal(fallback.basis,'keyword_fallback');
 const first=await api('owner','cases',{...sample,details},201);
 for(let i=0;i<20;i++)seedReport(db,'h-train-'+i,i%2?'Crime':'Fire',i%2?'common signal stolen':'common signal flame');
 // Exclude the two unrelated original fixtures from the training set.
 db.exec("UPDATE incident_cases SET verified=0 WHERE report_id IN ('h-fire','h-second')");
 const strong=await api('owner','assistant',{details:'flame'});assert.equal(strong.category,'Fire');assert.ok(Math.abs(strong.confidence-11/12)<1e-12);
 const absent=await api('owner','assistant',{details:'unrecognizedwords'});assert.equal(absent.confidence,null);assert.equal(absent.basis,'no_matching_terms');
 details='common signal seen';const guess=await api('owner','assistant',{details});assert.equal(guess.confidence,0.5);
 const created=await api('owner','cases',{...sample,details},201);
 const item=await api('owner','cases/'+created.id);assert.equal(item.item.category,'Fire');assert.equal(item.item.stage,'Pending');assert.equal(item.item.verified,0);
 assert.equal(item.classification.score,0.5);assert.equal(item.classification.version,guess.version);assert.equal(item.classification.review_requested,1);
 assert.ok((await api('desk','staff/reviews')).some(r=>r.id===created.id));assert.equal((await api('otherdesk','staff/reviews')).length,0);
 assert.equal((await api('owner','cases/'+first.id)).classification.score,null);
 await api('desk','cases/'+created.id+'/verify',{result:'valid'});assert.ok(!(await api('desk','staff/reviews')).some(r=>r.id===created.id));
 db.exec("UPDATE accounts SET preferences='{\"area\":\"Mirpur\"}' WHERE id='other'");
 assert.equal((await api('other','cases/'+created.id)).classification,undefined);
 db.exec("UPDATE incident_cases SET verified=0 WHERE report_id LIKE 'h-train-%'");
 assert.equal((await api('owner','cases/'+created.id)).classification.score,0.5);
 assert.equal(classify('fire').confidence,null);
});

test('populated pre-milestone upgrade preserves original rows and timestamps across two starts',t=>{
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'helper-work-upgrade-')),file=path.join(dir,'fixture.sqlite');
 let db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON');
 for(const f of ['schema.sql','migrations/0001_platform.sql','migrations/0002_operations.sql'])db.exec(fs.readFileSync(path.join(root,f),'utf8'));
 account(db,'owner','citizen',null);account(db,'desk','supervisor','fire');account(db,'one','responder','fire');seedReport(db,'h-legacy');
 db.exec("INSERT INTO teams VALUES('A','fire','A',1); INSERT INTO assignments VALUES('h-legacy','one','desk','A',12345,23,90,2,54321); INSERT INTO analysis VALUES('h-legacy','Fire','[]','Historical model',13)");
 const originals=()=>['accounts','teams','reports','incident_cases','assignments','analysis'].map(table=>db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all());
 const before=originals();db.close();
 for(let i=0;i<2;i++){
  db=openDatabase(file).raw;assert.deepEqual(originals(),before);
  const rows=db.prepare('SELECT * FROM responder_work').all();assert.equal(rows.length,1);
  assert.equal(rows[0].offered,12345);assert.equal(rows[0].team,'A');assert.equal(rows[0].state,'legacy');for(const key of ['accepted','rejected','rejection_reason','first_update','ended','outcome','completion_note','completed_by'])assert.equal(rows[0][key],null);
  assert.equal(db.prepare('SELECT count(*) AS n FROM case_confidence').get().n,0);assert.equal(db.prepare('SELECT work_state FROM current_case_assignments').get().work_state,'legacy');assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);db.close();
 }
 assert.equal(fs.readdirSync(dir).filter(x=>x.includes('.before-')).length,1);
});

test('fresh schema applies migration 0003 with no invented operational or classification records',()=>{
 const DB=openDatabase(),db=DB.raw;
 try{
  assert.deepEqual(db.prepare('SELECT name FROM schema_migrations ORDER BY name').all().map(r=>r.name),['0001_platform.sql','0002_operations.sql','0003_responder_operations.sql','0004_email_acceptance.sql','0005_moderation_accountability.sql']);
  for(const table of ['responder_work','responder_duty','work_handovers','case_confidence','current_case_assignments','responder_availability'])
   assert.equal(db.prepare('SELECT count(*) AS n FROM '+table).get().n,0);
  assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
 }finally{db.close();}
});

test('racing handover acceptance, rejection and sender cancellation commit precisely one outcome',async t=>{
 const {db,call,api,offer,decision}=await fixture(t);
 const source=(await offer('one')).id;await decision('one',source);
 const concurrent=await Promise.all(['two','peer'].map(target=>call('one','cases/h-fire/handover',{source,target,reason:'Coverage change'})));
 assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);
 const h=db.prepare("SELECT * FROM work_handovers WHERE state='pending'").get();
 const race=await Promise.all([['one','cancelled'],[h.target,'accepted'],[h.target,'rejected']].map(([who,value])=>call(who,'responder/handover',{id:h.id,decision:value,reason:'Recorded decision'})));
 assert.deepEqual(race.map(r=>r.status).sort(),[200,409,409]);
 const winner=db.prepare('SELECT * FROM work_handovers WHERE id=?').get(h.id);
 const accepted=winner.state==='accepted';
 assert.equal(winner.decided_by,winner.state==='cancelled'?'one':h.target);
 assert.equal(Boolean(winner.successor),accepted);
 assert.deepEqual(db.prepare('SELECT responder FROM current_case_assignments').all().map(r=>r.responder),[accepted?h.target:'one']);
 assert.equal(db.prepare("SELECT count(*) AS n FROM audit WHERE action IN ('handover_cancelled','handover_accepted','handover_rejected')").get().n,1);
 assert.equal((await api('owner','cases/h-fire')).item.stage,'Responders Dispatched');
});

test('transferred responders lose private evidence, location, case updates, messages and desk listings',async t=>{
 const {db,api,offer,decision}=await fixture(t);const w=await offer('one');await decision('one',w.id);
 db.prepare("INSERT INTO evidence VALUES('fixture','h-fire','owner','image/png',32,'fixture',1)").run();
 await api('one','cases/h-fire/position',{lat:23,lon:90,accuracy:10});
 const h=await api('one','cases/h-fire/handover',{source:w.id,target:'two',reason:'End of shift'},201);
 assert.equal((await api('one','cases/h-fire')).media[0].id,'fixture');
 await api('two','cases/h-fire/messages',undefined,404);await api('two','evidence/fixture',undefined,404);
 await api('two','responder/handover',{id:h.id,decision:'accepted'});
 for(const [route,body] of [['cases/h-fire'],['cases/h-fire/messages'],['evidence/fixture'],['cases/h-fire/update',{body:'Old access',kind:'update'}],['cases/h-fire/position',{lat:23.5,lon:91}],['cases/h-fire/status',{stage:'Resolved'}]])await api('one',route,body,404);
 assert.deepEqual((await api('one','cases?scope=desk')).items,[]);
 assert.equal(db.prepare("SELECT lat FROM assignments WHERE responder='one'").get().lat,null);
 assert.equal((await api('two','cases/h-fire')).media[0].id,'fixture');
 // A former participant who qualifies for the nearby board only receives its public projection.
 db.exec("UPDATE incident_cases SET visibility='nearby' WHERE report_id='h-fire'");
 db.exec("UPDATE accounts SET preferences='{\"area\":\"Mirpur\"}' WHERE id='one'");
 const nearby=await api('one','cases/h-fire');assert.equal(nearby.canMessage,false);
 for(const key of ['media','reporter','operations','history','responders','classification'])assert.equal(nearby[key],undefined);
 await api('one','evidence/fixture',undefined,403);await api('one','cases/h-fire/position',{lat:23,lon:90},403);
});

test('role permissions, HTTP methods and malformed operations inputs are enforced at the API boundary',async t=>{
 const {db,api,offer,decision}=await fixture(t);const w=await offer('one');await decision('one',w.id);
 await api('','responder',undefined,401);await api('owner','responder',undefined,403);await api('desk','responder',undefined,403);
 await api('otherdesk','cases/h-fire/assign',{responder:'other'},404);
 await api('one','responder/duty',{status:'invalid'},400);await api('one','responder/duty',undefined,405);
 await api('one','cases/h-fire/handover',{source:w.id,target:'two',reason:'short',team:{}},400);
 await api('desk','cases/h-second/assign',{responder:'peer',team:{}},400);
 await api('desk','staff/performance',{},405);
 db.exec("INSERT INTO role_rules VALUES('supervisor','dispatch',0),('supervisor','analytics',0),('responder','case_assigned',0)");
 await api('desk','staff/performance',undefined,403);await api('desk','staff/directory',undefined,403);
 await api('desk','cases/h-second/assign',{responder:'two'},403);
 assert.equal((await api('desk','cases/h-fire')).operations,null);
 for(const [route,body] of [['responder'],['responder/duty',{status:'available'}],['responder/decision',{id:w.id,decision:'accepted'}],['responder/handover',{id:'none',decision:'accepted'}],['responder/complete',{id:w.id,outcome:'other',note:'Test'}]])await api('one',route,body,403);
 await api('one','cases/h-fire/handover',{source:w.id,target:'two',reason:'Should fail'},404);
});

test('late completion of released work preserves a new assignment and its shared position',async t=>{
 const {db,api,offer,decision}=await fixture(t);const first=await offer('one');await decision('one',first.id);
 await api('desk','cases/h-fire/status',{stage:'False / Needs Review'});
 await api('desk','cases/h-fire/verify',{result:'valid'});
 const current=await offer('one');await decision('one',current.id);
 await api('one','cases/h-fire/position',{lat:23.81,lon:90.4,accuracy:10});
 await api('one','responder/complete',{id:first.id,outcome:'other',note:'Earlier shift details'});
 const link=db.prepare("SELECT * FROM current_case_assignments WHERE report='h-fire' AND responder='one'").get();
 assert.equal(link.work_id,current.id);assert.equal(link.work_state,'accepted');assert.equal(link.lat,23.81);assert.equal(link.lon,90.4);
});

test('a former responder cannot commit an already-authorized message after handover acceptance',async t=>{
 const {DB,db,api,offer,decision}=await fixture(t);const w=await offer('one');await decision('one',w.id);
 const h=await api('one','cases/h-fire/handover',{source:w.id,target:'two',reason:'Shift change'},201);
 const batch=DB.batch;let resume,reached;
 const atWrite=new Promise(resolve=>{reached=resolve;});
 DB.batch=writes=>{
  // Hold exactly the next authorized write before its transaction starts.
  DB.batch=batch;reached();
  return new Promise((resolve,reject)=>{resume=()=>{try{resolve(batch(writes));}catch(e){reject(e);}};});
 };
 const stale=api('one','cases/h-fire/messages',{body:'Stale private message'},409);
 await atWrite;
 try{await api('two','responder/handover',{id:h.id,decision:'accepted'});}finally{resume();}
 await stale;
 assert.equal(db.prepare("SELECT count(*) AS n FROM messages WHERE body='Stale private message'").get().n,0);
 assert.equal(db.prepare("SELECT count(*) AS n FROM notifications WHERE kind='message'").get().n,0);
});
