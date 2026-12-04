import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import worker from '../worker.mjs';
import {issueSession} from '../platform/core.mjs';
import {migrationFiles,openDatabase,root} from '../tools/local-db.mjs';

const origin='https://helper.test';
const appSecret='disposable moderation fixture '.repeat(2);
const reportData={category:'other',title:'Community report',area:'Mirpur',landmark:'Public stop',
 details:'Report for public board review',occurred:'2025-12-01T01:00:00Z'};
const complaint=(reference,extra={})=>({reference,reason:'suspected_scam',details:'Private allegation fixture',...extra});

function account(db,role='citizen',department=null){
 const id=crypto.randomUUID();
 db.prepare(`INSERT INTO accounts(id,name,email,phone,password,status,role,department,document_type,created)
  VALUES(?,?,?,?,?,'active',?,?,'fixture',?)`).run(id,'Fixture '+role,id+'@fixture.invalid',id,'fixture',role,department,Date.now());
 return id;
}
function fixture(t){
 const DB=openDatabase(),db=DB.raw,env={DB,APP_SECRET:appSecret,REVIEW_KEY:'fixture-board-key'};
 t.after(()=>db.close());
 return {
  db,env,
  async user(role,department){
   const id=account(db,role,department);
   const {cookie}=await issueSession(env,{id},'moderation-test',false);
   return {id,cookie:cookie.split(';')[0]};
  },
  async request(route,input,user,headers={},method=input===undefined?'GET':'POST'){
   const response=await worker.fetch(new Request(origin+route,{method,headers:{
    ...(input!==undefined?{'Content-Type':'application/json'}:{}),...(user?{Cookie:user.cookie}:{}),...headers},
    body:input===undefined?undefined:JSON.stringify(input)}),env);
   return {status:response.status,body:await response.json()};
  }
 };
}
async function ok(promise,status=200){
 const result=await promise;
 assert.equal(result.status,status,JSON.stringify(result.body));
 return result.body;
}
const citizenPath='/api/v2/complaints',reviewPath='/api/v2/staff/complaints',auditPath='/api/v2/staff/audit';

test('B11 board decisions use authenticated actors, preserve legacy review, and log only committed outcomes',async t=>{
 const {db,env,user,request}=fixture(t);
 const admin=await user('system_admin'),desk=await user('supervisor','fire'),citizen=await user();
 const {id}=await ok(request('/api/reports',{...reportData,contact:'Board contact secret'}),201);
 await ok(request('/api/review',undefined,desk),403);
 await ok(request('/api/review',{id,state:'active'},citizen),403);
 await ok(request('/api/review',{id,state:'active'},admin,{Origin:'https://elsewhere.invalid'}),403);
 await ok(request('/api/review',{id,state:'not-a-status'},admin),400);
 const legacyKey=env.REVIEW_KEY;delete env.REVIEW_KEY;
 assert.equal((await ok(request('/api/review',undefined,admin))).reports.length,1);
 const results=await Promise.all([1,2].map(()=>request('/api/review',{id,state:'active',actor:citizen.id,
  note:'Injected private value'},admin)));
 assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
 env.REVIEW_KEY=legacyKey;
 await ok(request('/api/review',{id,state:'resolved',reviewer:admin.id},undefined,{'X-Review-Key':legacyKey}));
 const rows=db.prepare('SELECT actor,action,target,note,created FROM audit WHERE target=? ORDER BY id').all(id);
 assert.deepEqual(rows.map(r=>[r.actor,r.action,r.note]),[
  [admin.id,'board_review','pending -> active (account)'],
  [admin.id,'board_review_rejected','active unavailable (account)'],
  [null,'board_review','active -> resolved (legacy shared key)']
 ]);
 assert.ok(rows.every(row=>row.target===id&&row.created>0));
 assert.equal(db.prepare('SELECT state FROM reports WHERE id=?').get(id).state,'resolved');
 await ok(request(auditPath,undefined,desk),403);
 await ok(request(auditPath,undefined,citizen),403);
 assert.ok((await ok(request(auditPath,undefined,admin))).some(row=>row.actor===admin.id&&row.target===id));
 assert.ok((await ok(request(auditPath,undefined,admin))).some(row=>row.actor===desk.id&&row.action==='access_denied'));
 await ok(request(auditPath,{id:1,action:'delete'},admin),405);
 await ok(request(auditPath,undefined,admin,{},'DELETE'),405);
 db.exec(`CREATE TRIGGER block_board_transition BEFORE UPDATE OF state ON reports
  BEGIN SELECT RAISE(ABORT,'fixture rollback'); END`);
 await ok(request('/api/review',{id,state:'withdrawn'},admin),503);
 assert.equal(db.prepare('SELECT count(*) AS total FROM audit WHERE target=?').get(id).total,3);
 assert.equal(db.prepare('SELECT state FROM reports WHERE id=?').get(id).state,'resolved');
});

test('B11 records staff case updates and personnel outcomes without copying private notes',async t=>{
 const {db,user,request}=fixture(t),owner=await user(),admin=await user('super_admin');
 const {id}=await ok(request('/api/v2/cases',{category:'Fire',title:'Moderation audit case',
  details:'Private case detail for moderation',area:'Mirpur',landmark:'Bus stop',anonymous:true},owner),201);
 const secret='Sensitive evidence description';
 await ok(request('/api/v2/cases/'+id+'/update',{kind:'update',body:secret,actor:owner.id},admin));
 await ok(request('/api/v2/staff/person',{id:owner.id,action:'approve',note:secret},admin),409);
 await ok(request('/api/v2/staff/person',{id:owner.id,action:'identity',note:secret},admin));
 await ok(request('/api/v2/cases/'+id+'/feedback',{target:'scam',rating:1,body:secret},owner));
 const item=(await ok(request('/api/v2/staff/feedback',undefined,admin)))[0];
 await ok(request('/api/v2/staff/feedback',{id:item.id,decision:'dismissed',note:secret},admin));
 const history=await ok(request(auditPath,undefined,admin));
 for(const [action,target,note] of [['staff_case_update',id,'update'],
  ['staff_action_rejected','staff/person','409'],['identity_viewed',owner.id,'unavailable'],
  ['feedback_dismissed',item.id,'']]){
  assert.ok(history.some(row=>row.actor===admin.id&&row.action===action&&row.target===target&&row.note===note),action);
 }
 assert.ok(!JSON.stringify(history).includes(secret));
 assert.equal(db.prepare("SELECT body FROM case_history WHERE report=? AND kind='update'").get(id).body,secret);
 assert.equal(db.prepare('SELECT note FROM feedback_reviews WHERE feedback=?').get(item.id).note,secret);
});

test('C11 validates account reports, deduplicates races, and limits abusive submissions',async t=>{
 const {db,user,request}=fixture(t),reporter=await user(),subject=await user();
 await ok(request(citizenPath,complaint(subject.id)),401);
 await ok(request(citizenPath,complaint(subject.id),reporter,{Origin:'https://elsewhere.invalid'}),403);
 for(const invalid of [complaint('not-a-ref'),complaint(subject.id,{reason:'guilty'}),complaint(subject.id,{details:'x'.repeat(1601)})])
  await ok(request(citizenPath,invalid,reporter),400);
 const missing=await ok(request(citizenPath,complaint(crypto.randomUUID()),reporter),404);
 assert.deepEqual(await ok(request(citizenPath,complaint(reporter.id),reporter),404),missing);
 const trials=await Promise.all([1,2].map(()=>request(citizenPath,complaint(subject.id,{reporter:subject.id,status:'concern_recorded'}),reporter)));
 assert.deepEqual(trials.map(r=>r.status).sort(),[201,409]);
 const saved=db.prepare('SELECT * FROM account_complaints').get();
 assert.equal(saved.reporter,reporter.id);
 assert.equal(saved.status,'pending');
 assert.equal(saved.reviewer,null);
 assert.deepEqual(await ok(request(citizenPath,undefined,subject)),[]);
 for(let i=0;i<4;i++)await ok(request(citizenPath,complaint(account(db),{details:''}),reporter),201);
 await ok(request(citizenPath,complaint(account(db)),reporter),429);
 assert.equal(db.prepare('SELECT count(*) AS total FROM account_complaints').get().total,5);
 const spammer=await user();
 for(let i=0;i<15;i++)await ok(request(citizenPath,complaint('bad-ref'),spammer),400);
 await ok(request(citizenPath,complaint(account(db)),spammer),429);
});

test('C11 review is private, department-scoped and atomic with its final outcome',async t=>{
 const {db,user,request}=fixture(t),reporter=await user(),subject=await user('responder','fire');
 const fire=await user('supervisor','fire'),police=await user('supervisor','police'),central=await user('super_admin');
 const {id}=await ok(request(citizenPath,complaint(subject.id),reporter),201);
 const privateNote='Private moderator reasoning';
 const decision={id,decision:'concern_recorded',note:privateNote,reviewer:police.id,reporter:subject.id};
 for(const who of [undefined,reporter,subject])await ok(request(reviewPath,decision,who),who?403:401);
 assert.deepEqual(await ok(request(reviewPath,undefined,police)),[]);
 await ok(request(reviewPath,decision,police),404);
 const [pending]=await ok(request(reviewPath,undefined,fire));
 assert.equal(pending.subject,subject.id);
 assert.equal(pending.status,'pending');
 assert.ok(!JSON.stringify(pending).includes(reporter.id));
 await ok(request(reviewPath,{...decision,note:''},fire),400);
 db.exec("INSERT OR REPLACE INTO role_rules VALUES('supervisor','verify_case',0)");
 await ok(request(reviewPath,undefined,fire),403);
 db.exec("DELETE FROM role_rules WHERE role='supervisor' AND permission='verify_case'");
 const move=db.prepare('UPDATE accounts SET department=? WHERE id=?');
 move.run('police',subject.id);
 for(const who of [fire,police])assert.deepEqual(await ok(request(reviewPath,undefined,who)),[]);
 assert.equal((await ok(request(reviewPath,undefined,central))).length,1);
 move.run('fire',subject.id);
 const reviewRace=await Promise.all([request(reviewPath,decision,fire),
  request(reviewPath,{...decision,decision:'dismissed'},central)]);
 assert.deepEqual(reviewRace.map(r=>r.status).sort(),[200,409]);
 const final=db.prepare('SELECT status,reviewed,reviewer,review_note FROM account_complaints WHERE id=?').get(id);
 assert.equal(final.reviewer,reviewRace[0].status===200?fire.id:central.id);
 assert.equal(final.status,reviewRace.find(r=>r.status===200).body.status);
 assert.equal(final.review_note,privateNote);
 assert.ok(final.reviewed>0);
 const log=db.prepare('SELECT actor,action,note FROM audit WHERE target=? ORDER BY id').all(id);
 assert.deepEqual(log.map(row=>[row.action,row.note]),[['account_complaint_review',final.status],
  ['account_complaint_review_rejected','already reviewed']]);
 assert.equal(log[0].actor,final.reviewer);
 const mine=await ok(request(citizenPath,undefined,reporter));
 assert.deepEqual(Object.keys(mine[0]).sort(),['created','id','reason','reviewed','status']);
 assert.equal(mine[0].status,final.status);
 assert.deepEqual(await ok(request(citizenPath,undefined,subject)),[]);
 assert.equal(db.prepare('SELECT status FROM accounts WHERE id=?').get(subject.id).status,'active');
 assert.equal(db.prepare('SELECT count(*) AS total FROM notifications').get().total,0);
 const conflict=await ok(request(citizenPath,complaint(fire.id),central),201);
 await ok(request(reviewPath,{...decision,id:conflict.id},central),404);
 assert.deepEqual(await ok(request(reviewPath,undefined,fire)).then(rows=>rows.map(row=>row.id)),[id]);
 const citizenSubject=await user(),unscoped=await ok(request(citizenPath,complaint(citizenSubject.id),reporter),201);
 assert.ok((await ok(request(reviewPath,undefined,central))).some(row=>row.id===unscoped.id));
 assert.ok(!(await ok(request(reviewPath,undefined,fire))).some(row=>row.id===unscoped.id));
});

test('B11/C11 migration upgrades a populated prior database and protects existing audit rows',t=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'helper-moderation-'));
 t.after(()=>fs.rmSync(directory,{recursive:true,force:true}));
 const file=path.join(directory,'legacy.sqlite'),old=new DatabaseSync(file);
 old.exec(fs.readFileSync(path.join(root,'schema.sql'),'utf8'));
 old.exec('CREATE TABLE schema_migrations(name TEXT PRIMARY KEY,applied INTEGER NOT NULL)');
 for(const migration of migrationFiles().filter(name=>name<'0005')){
  old.exec(fs.readFileSync(path.join(root,'migrations',migration),'utf8'));
  old.prepare('INSERT INTO schema_migrations VALUES(?,1)').run(migration);
 }
 const id=account(old,'system_admin'),citizen=account(old);
 old.prepare("INSERT INTO audit VALUES(1,?,'historic',?,'as originally recorded',123)").run(id,citizen);
 const original=old.prepare('SELECT * FROM audit').all();old.close();
 for(let i=0;i<2;i++){
  const {raw:db}=openDatabase(file);
  try{
   assert.deepEqual(db.prepare('SELECT * FROM audit').all(),original);
   assert.equal(db.prepare('SELECT count(*) AS total FROM account_complaints').get().total,0);
   for(const sql of ["UPDATE audit SET note='tampered' WHERE id=1","DELETE FROM audit WHERE id=1",
    "INSERT OR REPLACE INTO audit VALUES(1,NULL,'edited','target','note',124)"])
    assert.throws(()=>db.exec(sql),/append-only/);
   assert.deepEqual(db.prepare('SELECT * FROM audit').all(),original);
   assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
   assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  }finally{db.close();}
 }
 assert.equal(fs.readdirSync(directory).filter(name=>name.includes('.before-0005_moderation_accountability-')).length,1);
});
