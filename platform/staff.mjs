import {Problem,demand,str,choice,uid,now,one,all,st,run,reply,open,need,central,perms,audit,throttleBucket} from './core.mjs';
import {activate,createAccount,challenge} from './auth.mjs';
import {enqueue,wake,notice,outward} from './delivery.mjs';
import {classify,departmentTraining} from './intelligence.mjs';
import {essentialAlert} from '../public/notification-policy.mjs';
import {areaCentroid} from './extras.mjs';
const privileged=['super_admin','system_admin','agency_admin','supervisor'];
const revokeAccountAccess=(db,id)=>[
 st(db,'UPDATE sessions SET revoked=1 WHERE account=?',id),
 st(db,"DELETE FROM challenges WHERE account=? AND (purpose LIKE 'login:%' OR purpose IN ('reset','enroll-totp'))",id),
 st(db,'DELETE FROM web_challenges WHERE account=?',id)
];
export async function staffRoute(env,req,u,path,o,ctx){
 const db=env.DB,t=now(),p=new URL(req.url).searchParams;
 if(path==='people'){
  await need(db,u,'personnel');const scope=central(u)?'1=1':'department=? AND role IN (\'responder\',\'citizen\')';const args=central(u)?[]:[u.department];const q=(p.get('q')||'').slice(0,100),status=p.get('status')||'';if(status)choice(status,['pending','active','rejected','suspended','banned','inactive'],'status');
  return reply(await all(db,"SELECT id,name,email,phone,role,status,department,designation,office,email_ok,phone_ok,identity_ok,document_type FROM accounts WHERE "+scope+" AND status<>'deleted' AND (?='' OR status=?) AND (?='' OR instr(lower(name),lower(?))>0 OR instr(lower(email),lower(?))>0 OR instr(phone,?)>0) ORDER BY (status='pending') DESC,created DESC,id LIMIT 100 OFFSET ?",...args,status,status,q,q,q,q,Math.max(0,Math.floor(Number(p.get('offset'))||0))));
 }
 if(path==='directory'){await need(db,u,'dispatch');return reply(await all(db,"SELECT id,name,department,duty,availability,changed FROM responder_availability WHERE (? OR department=?) ORDER BY name",+central(u),u.department));}
 if(path==='person'){
  await need(db,u,'personnel');const target=await one(db,'SELECT * FROM accounts WHERE id=?',str(o,'id'));demand(target&&target.id!==u.id&&target.status!=='deleted',403,'Account unavailable.');
  demand(target.role!=='super_admin'&&(u.role==='super_admin'||(!privileged.includes(target.role)&&(central(u)||(u.department&&target.department===u.department)))),403,'Role or department outside your authority.');
  const action=choice(o.action,['approve','reject','suspend','ban','deactivate','reactivate','role','identity','government'],'personnel action');const note=str(o,'note',3,500);
  if(action==='identity'){const document=target.document_enc?await open(env,target.document_enc):null;await audit(db,u,'identity_viewed',target.id,document?'available':'unavailable').run();return reply({document_type:target.document_type,document});}
  if(action==='government'){
   demand(env.IDENTITY_API_URL?.startsWith('https://')&&env.IDENTITY_API_TOKEN,503,'Authorized government verification service is unconfigured.');
   const r=await fetch(env.IDENTITY_API_URL,{method:'POST',redirect:'error',signal:AbortSignal.timeout(8000),headers:{Authorization:'Bearer '+env.IDENTITY_API_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({documentType:target.document_type,document:await open(env,target.document_enc),name:target.name,department:target.department})});
   demand(r.ok,502,'Government verification unavailable.');const result=await r.json();demand(typeof result.verified==='boolean',502,'Invalid verification response.');
   await db.batch([st(db,'INSERT INTO verification_records VALUES(?,?,?,?,?,?,?)',uid(),target.id,u.id,'government',result.verified?'match':'no match',note,t),audit(db,u,'government_check',target.id,result.verified?'match':'no match')]);return reply({matched:result.verified});
  }
  if(action==='role'){await need(db,u,'grant');const role=choice(o.role,['citizen','responder','supervisor','agency_admin','system_admin'],'role');demand(role==='citizen'||(target.department&&target.identity_ok),403,'Verified agency personnel required.');await db.batch([st(db,'UPDATE accounts SET role=? WHERE id=?',role,target.id),...revokeAccountAccess(db,target.id),audit(db,u,'role_change',target.id,role)]);return reply({role});}
  demand(action!=='approve'||target.status==='pending',409,'Approval requires a pending account.');
  if(action==='reactivate')demand(target.email_ok&&(target.role==='citizen'||target.identity_ok),409,'Complete all verification first.');
  const state={reject:'rejected',suspend:'suspended',ban:'banned',deactivate:'inactive',reactivate:'active'};
  const update=action==='approve'?st(db,'UPDATE accounts SET identity_ok=1 WHERE id=? AND status=\'pending\'',target.id):st(db,'UPDATE accounts SET status=? WHERE id=?',state[action],target.id);
  await db.batch([update,st(db,'INSERT INTO verification_records VALUES(?,?,?,?,?,?,?)',uid(),target.id,u.id,'manual',action,note,t),...revokeAccountAccess(db,target.id),audit(db,u,action,target.id,action==='approve'?'identity approved':state[action]),await enqueue(env,'email',target.email,'HELPER account review: '+action+'.'),...(target.phone_ok?[await enqueue(env,'sms',target.phone,'HELPER account review: '+action+'.')]:[])]);if(action==='approve')await activate(env,target.id);wake(env,ctx);return reply({status:(await one(db,'SELECT status FROM accounts WHERE id=?',target.id)).status});
 }
 if(path==='bulk'){await need(db,u,'personnel');demand(Array.isArray(o.rows)&&o.rows.length<=50&&o.rows.length>0,400,'Import 1–50 rows at once.');const results=[];for(const [i,r] of o.rows.entries()){try{demand(central(u)||r.department===u.department,403,'Department mismatch.');const a=await createAccount(env,{...r,kind:'authority'});await challenge(env,a,'verify:email','email',a.email,new URL(req.url).origin);results.push({row:i+1,status:'pending'});}catch(e){results.push({row:i+1,error:e instanceof Problem?e.message:'Import failed'});}}await audit(db,u,'bulk_import',u.department||'central',String(results.length)).run();wake(env,ctx);return reply({results});}
 if(path==='announce'){
  await need(db,u,'announce');const area=str(o,'area',2,80),body=str(o,'body',5,1200),kind=choice(o.kind,['Safety tip','Announcement','Curfew','Evacuation','Emergency warning'],'announcement');const id=uid();
  await throttleBucket(db,'announce|'+u.id,20);
  const geo=o.bounds;let filter="json_extract(preferences,'$.area')=? COLLATE NOCASE",params=[area];if(geo){demand(Array.isArray(geo)&&geo.length===4&&geo.every(Number.isFinite)&&geo[0]>=-90&&geo[2]<=90&&geo[1]>=-180&&geo[3]<=180&&geo[0]<geo[2]&&geo[1]<geo[3],400,'Invalid geographical boundary.');filter='id IN (SELECT account FROM alert_locations WHERE lat BETWEEN ? AND ? AND lon BETWEEN ? AND ? AND updated>? AND updated<=?) AND json_extract(preferences,\'$.location\')=\'always\'';params=[geo[0],geo[2],geo[1],geo[3],t-86400000,t];}
  if(!essentialAlert({kind})){
   filter+=" AND coalesce(json_extract(preferences,'$.mode'),'all') NOT IN ('silent','critical')"+
    " AND (coalesce(json_type(preferences,'$.alertSeverities'),'')<>'array' OR EXISTS(SELECT 1 FROM json_each(preferences,'$.alertSeverities') WHERE value='routine'))";
  }
  const outside=await all(db,"SELECT * FROM accounts WHERE status='active' AND "+filter,...params);
  await db.batch([st(db,'INSERT INTO announcements VALUES(?,?,?,?,?,?)',id,u.id,kind,area,body,t),st(db,"INSERT INTO notifications(account,kind,body,created) SELECT id,?,?,? FROM accounts WHERE status='active' AND "+filter,kind,body,t,...params),audit(db,u,'announcement',id,area)]);await outward(env,outside,'HELPER '+kind+' ('+area+'): '+body);wake(env,ctx);return reply({id,recipients:outside.length},201);
 }
 if(path==='audit'){await need(db,u,'audit');const before=Math.floor(Number(p.get('before')))||Number.MAX_SAFE_INTEGER;return reply(await all(db,"SELECT a.id,CASE WHEN EXISTS(SELECT 1 FROM incident_cases c WHERE c.report_id=a.target AND c.owner=a.actor AND c.anonymous=1) THEN NULL ELSE a.actor END AS actor,a.action,a.target,a.note,a.created FROM audit a WHERE a.id<? ORDER BY a.id DESC LIMIT 100",before));}
 if(path==='announcements'){await need(db,u,'announce');return reply(await all(db,'SELECT n.id,n.kind,n.area,n.body,n.created,a.name AS author FROM announcements n JOIN accounts a ON a.id=n.author WHERE ? OR a.department=? ORDER BY n.created DESC LIMIT 100',+central(u),u.department));}
 if(path==='reviews'){await need(db,u,'verify_case');return reply(await all(db,"SELECT c.report_id AS id,r.title,c.stage,h.body,h.created FROM case_history h JOIN incident_cases c ON c.report_id=h.report JOIN reports r ON r.id=c.report_id WHERE h.kind='human review' AND (? OR c.department=?) AND NOT EXISTS(SELECT 1 FROM case_history d WHERE d.report=h.report AND d.kind='review' AND d.id>h.id) AND NOT EXISTS(SELECT 1 FROM case_history d WHERE d.report=h.report AND d.kind='human review' AND d.id>h.id) ORDER BY h.id LIMIT 100",+central(u),u.department));}
 if(path==='feedback'){
  await need(db,u,'verify_case');
  if(req.method==='GET')return reply(await all(db,'SELECT f.id,f.report,f.target,f.rating,f.body,f.created,CASE WHEN c.anonymous=1 AND c.owner=f.author THEN \'Anonymous reporter\' ELSE a.name END AS author,v.status,v.note FROM feedback f JOIN incident_cases c ON c.report_id=f.report JOIN accounts a ON a.id=f.author LEFT JOIN feedback_reviews v ON v.feedback=f.id WHERE ? OR c.department=? ORDER BY (v.status IS NULL) DESC,(f.target=\'scam\') DESC,f.created DESC LIMIT 100',+central(u),u.department));
  const item=await one(db,'SELECT f.id,f.author,c.department FROM feedback f JOIN incident_cases c ON c.report_id=f.report WHERE f.id=?',str(o,'id'));demand(item&&(central(u)||item.department===u.department),404,'Feedback unavailable.');demand(item.author!==u.id,403,'Another reviewer must decide on your own feedback.');
  const decision=choice(o.decision,['upheld','dismissed'],'decision'),note=str(o,'note',3,500);
  await db.batch([st(db,'INSERT OR REPLACE INTO feedback_reviews VALUES(?,?,?,?,?)',item.id,decision,u.id,note,t),audit(db,u,'feedback_'+decision,item.id)]);return reply({status:decision});
 }
 if(path==='system'){
  await need(db,u,'config');demand(central(u),403,'Platform administrators only.');
  const delivery=await all(db,'SELECT channel,state,count(*) AS total FROM delivery GROUP BY channel,state ORDER BY channel,state');
  const jobs=await one(db,'SELECT count(*) AS n FROM case_delivery_jobs'),last=await one(db,"SELECT value FROM system_state WHERE name='last_maintenance'");
  const started=now();await one(db,'SELECT count(*) AS n FROM accounts');
  const runtime=env.HOSTED_RUNTIME?null:globalThis.process;
  return reply({delivery,pendingCaseJobs:jobs.n,lastMaintenance:last?Number(last.value):null,queryMs:now()-started,uptimeSeconds:runtime?.uptime?Math.floor(runtime.uptime()):null,memoryBytes:runtime?.memoryUsage?.().rss??null,adapters:{delivery:env.DEV_DELIVERY?'development (nothing leaves this computer)':'provider configuration',identity:env.IDENTITY_API_URL?'configured':'unconfigured',dispatch:'not connected to emergency services'}});
 }
 if(path==='teams'){
  await need(db,u,'dispatch');
  if(req.method==='GET')return reply(await all(db,'SELECT * FROM teams WHERE ? OR department=?',+central(u),u.department));
  const dept=central(u)?str(o,'department'):u.department,id=o.id?str(o,'id'):uid();
  demand(dept,403,'Team unavailable.');
  const name=str(o,'name',2,100);
  const [updated]=await db.batch([
   st(db,'INSERT INTO teams VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,available=excluded.available WHERE teams.department=excluded.department',id,dept,name,o.available===false?0:1),
   st(db,"INSERT INTO audit(actor,action,target,note,created) SELECT ?,'team_edit',id,'',? FROM teams WHERE id=? AND department=?",u.id,t,id,dept)
  ]);
  demand(updated.meta.changes,403,'Team unavailable.');return reply({id});
 }
 if(path==='config'){
  await need(db,u,'config');if(req.method==='GET')return reply({settings:await all(db,'SELECT * FROM platform_config'),departments:await all(db,'SELECT * FROM departments'),rules:await all(db,'SELECT * FROM role_rules')});
  if(o.permission){await need(db,u,'grant');demand(typeof o.role==='string'&&Object.hasOwn(perms,o.role)&&perms[o.role].includes(o.permission)&&o.role!=='super_admin'&&typeof o.enabled==='boolean',400,'Invalid role permission.');await db.batch([st(db,'INSERT OR REPLACE INTO role_rules VALUES(?,?,?)',o.role,o.permission,o.enabled?1:0),audit(db,u,'permission',o.role,o.permission)]);}
  else if(o.department){await db.batch([st(db,'UPDATE departments SET name=? WHERE id=?',str(o,'name',2,100),str(o,'department')),audit(db,u,'department_name',o.department)]);}
  else{const name=choice(o.name,['retention_days','inactive_days','alert_interval_seconds','alert_cooldown_seconds'],'setting');
   const [min,max]=name==='alert_cooldown_seconds'?[0,300]:name==='alert_interval_seconds'?[2,60]:[30,3650];
   demand(Number.isInteger(o.value)&&o.value>=min&&o.value<=max,400,'Choose a value from '+min+' to '+max+'.');await db.batch([st(db,'INSERT OR REPLACE INTO platform_config VALUES(?,?)',name,String(o.value)),audit(db,u,'config',name,String(o.value))]);}return reply({saved:true});
 }
 if(path==='analytics'){
  await need(db,u,'analytics');const where=central(u)?'1=1':'c.department=?';const args=central(u)?[]:[u.department];
  const base=' FROM incident_cases c JOIN reports r ON c.report_id=r.id WHERE '+where;
  const counts=await all(db,'SELECT r.category,count(*) AS total'+base+' GROUP BY r.category ORDER BY total DESC',...args);
  const trends=await all(db,"SELECT date(c.created/1000,'unixepoch') AS day,count(*) AS total"+base+' GROUP BY day ORDER BY day DESC LIMIT 90',...args);
  const areas=await all(db,'SELECT r.area,count(*) AS total,'+areaCentroid+base+' AND c.verified=1 GROUP BY r.area COLLATE NOCASE HAVING count(*)>=5 ORDER BY total DESC,r.area COLLATE NOCASE LIMIT 30',...args);
  const response=await one(db,'SELECT avg(first_assignment-c.created) AS mean_ms,count(first_assignment) AS dispatched FROM incident_cases c LEFT JOIN (SELECT report,min(created) AS first_assignment FROM assignments GROUP BY report) a ON a.report=c.report_id WHERE '+where,...args);
  const flags=await all(db,'SELECT c.report_id AS id,a.flags,a.suggested,a.model FROM analysis a JOIN incident_cases c ON c.report_id=a.report WHERE '+where+" AND c.verified=0 AND a.flags<>'[]' ORDER BY c.changed DESC LIMIT 50",...args);
  const examples=await departmentTraining(db,u.department,central(u));const test=examples.length>=30?examples.slice(0,Math.floor(examples.length/5)):[];const train=examples.slice(test.length);const hits=test.filter(x=>classify(x.details,train).category===x.category).length;
  const health=await one(db,'SELECT count(*) AS pending_delivery FROM delivery WHERE state IN (\'queued\',\'retry\',\'unconfigured\')');
  return reply({counts,trends,areas,response,flags,model:{evaluated:test.length,accuracy:test.length?hits/test.length:null},health:central(u)?health:null});
 }
 throw new Problem(404,'Staff route unavailable.');
}
