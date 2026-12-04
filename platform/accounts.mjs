import {Problem,demand,str,choice,uid,now,one,all,st,run,reply,seal,open,password,publicUser,prefs,clientPrefs,audit,email,phone,perms,allowed,throttleBucket,actor,clearSession} from './core.mjs';
import {totpSecret,totpCode,challenge} from './auth.mjs';
import {wake,requireDelivery} from './delivery.mjs';
import {emergencyCategories} from './intelligence.mjs';
import {alertSeverities} from '../public/notification-policy.mjs';
export async function accountWrites(db,u,writes,deleting=false){
 const guard=st(db,`INSERT INTO operations_precondition(satisfied) SELECT EXISTS(
   SELECT 1 FROM accounts a JOIN sessions s ON s.account=a.id WHERE a.id=? AND a.status='active'
   AND a.password=? AND a.email=? AND a.phone=? AND s.id=? AND s.revoked=0 AND s.expires>?
   AND (NOT ? OR a.role<>'super_admin' OR EXISTS(
    SELECT 1 FROM accounts other WHERE other.role='super_admin' AND other.status='active' AND other.id<>a.id)))`,
   u.id,u.password,u.email,u.phone,u.session_id,now(),+deleting);
 try{return (await db.batch([guard,...writes])).slice(1);}
 catch(error){
  if([error,error.cause].some(e=>String(e).includes('HELPER_OPERATIONS_CONFLICT')))
   throw new Problem(409,deleting?'Account state changed or this is the last active super administrator.':'Account state changed. Sign in again.');
  throw error;
 }
}
async function visibleNotifications(db,u,{after=0,before=Number.MAX_SAFE_INTEGER,ascending=false,limit=100}={}){
 const queue=await allowed(db,u,'case_queue'),assigned=await allowed(db,u,'case_assigned');
 const rows=await all(db,`SELECT n.id,n.report,n.kind,n.body,n.created,n.seen,r.category,i.severity,i.sos,
  (i.owner=n.account) AS own,
  (i.owner=n.account OR (? AND (? OR i.department=?)) OR (? AND i.department=? AND EXISTS(
    SELECT 1 FROM current_case_assignments a WHERE a.report=n.report AND a.responder=n.account))
   OR (i.verified=1 AND i.visibility='nearby' AND r.area=? COLLATE NOCASE)) AS visible
  FROM notifications n LEFT JOIN incident_cases i ON i.report_id=n.report LEFT JOIN reports r ON r.id=i.report_id
  WHERE n.account=? AND n.id>? AND n.id<? ORDER BY n.id `+(ascending?'ASC':'DESC')+' LIMIT ?',
  +queue,+['super_admin','system_admin'].includes(u.role),u.department,+assigned,u.department,prefs(u).area||'',u.id,after,before,limit);
 return rows.map(({visible,category,severity,sos,own,...notice})=>{
  if(notice.report&&!visible){
   const actionable=['assignment','handover'].includes(notice.kind);
   return {...notice,report:null,body:actionable?notice.body:'You have a case notification. Open HELPER to review available updates.'};
  }
  if(notice.kind==='case'&&!own&&visible&&sos)return {...notice,kind:'sos',category,severity};
  if((notice.kind==='case'&&!own||['nearby','sos'].includes(notice.kind))&&visible)return {...notice,category,severity:notice.kind==='nearby'?'critical':severity};
  if(['Safety tip','Announcement'].includes(notice.kind))return {...notice,severity:'routine'};
  return notice;
 });
}
// The signed-in person's own records. Passwords, identity documents, secrets and other people's contact details are excluded.
async function exportData(db,u){
 const mine=(sql)=>all(db,sql,u.id);const {permissions,...profile}=publicUser(u);
 return {exported:new Date().toISOString(),profile,
  contacts:await mine('SELECT name,phone,trusted FROM contacts WHERE owner=? ORDER BY name'),
  reports:await mine('SELECT c.report_id AS id,r.title,r.category,r.area,r.landmark,r.details,CASE WHEN r.lat BETWEEN -90 AND 90 AND r.lon BETWEEN -180 AND 180 THEN r.lat END AS lat,CASE WHEN r.lat BETWEEN -90 AND 90 AND r.lon BETWEEN -180 AND 180 THEN r.lon END AS lon,c.stage,c.severity,c.visibility,c.anonymous,c.created,c.changed FROM incident_cases c JOIN reports r ON r.id=c.report_id WHERE c.owner=? ORDER BY c.created'),
  reportHistory:await mine('SELECT h.report,h.kind,h.body,h.created FROM case_history h JOIN incident_cases c ON c.report_id=h.report WHERE c.owner=? ORDER BY h.id'),
  messages:await all(db,'SELECT m.report,CASE WHEN m.sender=? THEN \'you\' ELSE \'other participant\' END AS sender,m.body,m.created FROM messages m JOIN incident_cases c ON c.report_id=m.report WHERE c.owner=? ORDER BY m.id',u.id,u.id),
  evidence:await mine('SELECT e.report,e.mime,e.size,e.created FROM evidence e JOIN incident_cases c ON c.report_id=e.report WHERE c.owner=? ORDER BY e.created'),
  feedback:await mine('SELECT report,target,rating,body,created FROM feedback WHERE author=? ORDER BY created'),
  notifications:(await visibleNotifications(db,u,{ascending:true,limit:-1})).map(({report,kind,body,created,seen})=>({report,kind,body,created,seen}))};
}
export async function accountAction(req,env,u,path,o,ctx){
 const db=env.DB,t=now();
 if(path==='me'&&req.method==='GET'){const permissions=[];for(const p of perms[u.role])if(await allowed(db,u,p))permissions.push(p);return reply({...publicUser(u),permissions});}
 if(path==='preferences'){
  const p={...prefs(u)};for(const [k,values] of Object.entries({theme:['system','light','dark'],lang:['en','bn'],mode:['all','critical','nearby','silent'],visibility:['authority','nearby'],location:['report','off','always'],tone:['default','soft','siren'],vibration:['off','short','long']}))if(o[k]!=null)p[k]=choice(o[k],values,k);
  for(const [key,values] of Object.entries({alertCategories:emergencyCategories,alertSeverities})){
   if(o[key]===undefined)continue;
   demand(Array.isArray(o[key])&&o[key].length<=values.length&&o[key].every(value=>values.includes(value)),400,'Invalid notification filters.');
   p[key]=[...new Set(o[key])];
  }
  if(o.area!=null)p.area=str(o,'area',0,80);
  for(const k of ['anonymous','notifyContacts','sms','email','web','siren'])if(o[k]!=null){demand(typeof o[k]==='boolean',400,'Invalid preference.');p[k]=o[k];}
  if(o.categoryAlert){const v=o.categoryAlert;const cat=choice(v.category,['Fire','Crime','Medical Emergency','Accident','Natural Disaster','Other Critical Emergencies'],'category');p.categoryAlerts={...p.categoryAlerts,[cat]:{tone:choice(v.tone,['default','soft','siren'],'tone'),vibration:choice(v.vibration,['off','short','long'],'vibration')}};}
  if(o.pushToken!=null)p.pushToken=str(o,'pushToken',0,4096);
  const writes=[st(db,'UPDATE accounts SET preferences=? WHERE id=? AND preferences=?',JSON.stringify(p),u.id,u.preferences)];
  if(p.location!=='always')writes.push(st(db,"DELETE FROM alert_locations WHERE account=? AND NOT EXISTS(SELECT 1 FROM accounts WHERE id=? AND json_extract(preferences,'$.location')='always')",u.id,u.id));
  if(!['report','always'].includes(p.location)){
   const disabled="NOT EXISTS(SELECT 1 FROM accounts WHERE id=? AND json_extract(preferences,'$.location') IN ('report','always'))";
   writes.push(st(db,'DELETE FROM location_shares WHERE owner=? AND '+disabled,u.id,u.id),
    st(db,'UPDATE assignments SET lat=NULL,lon=NULL,accuracy=NULL,seen=NULL WHERE responder=? AND '+disabled,u.id,u.id));
  }
  const [saved]=await accountWrites(db,u,writes);
  demand(saved.meta.changes,409,'Preferences changed. Reload settings and try again.');
  return reply({preferences:clientPrefs(p)});
 }
 if(path==='contacts'){
  if(req.method==='GET')return reply(await all(db,'SELECT id,name,phone,trusted FROM contacts WHERE owner=? ORDER BY name',u.id));
  if(o.remove){await run(db,'DELETE FROM contacts WHERE id=? AND owner=?',str(o,'id'),u.id);return reply({removed:true});}
  demand(o.trusted===undefined||typeof o.trusted==='boolean',400,'Invalid trusted contact setting.');
  const values=[str(o,'name',2,100),phone(o.phone),o.trusted?1:0];
  if(o.id){
   const [saved]=await accountWrites(db,u,[st(db,'UPDATE contacts SET name=?,phone=?,trusted=? WHERE id=? AND owner=?',...values,str(o,'id'),u.id)]);
   demand(saved.meta.changes,404,'Contact unavailable.');
  }else{
   const [saved]=await accountWrites(db,u,[st(db,'INSERT INTO contacts(id,owner,name,phone,trusted) SELECT ?,?,?,?,? WHERE (SELECT count(*) FROM contacts WHERE owner=?)<20',uid(),u.id,...values,u.id)]);
   demand(saved.meta.changes,409,'Contact limit reached.');
  }
  return reply({saved:true});
 }
 if(path==='notifications'){
  if(req.method==='GET'){
   const q=new URL(req.url).searchParams,after=Number(q.get('after'))||0,before=Number(q.get('before'))||Number.MAX_SAFE_INTEGER;
   const ascending=q.get('stream')==='1';
   return reply(await visibleNotifications(db,u,{after,before,ascending}));
  }
  if(o.all===true){demand(Number.isSafeInteger(o.through),400,'Invalid notification range.');await run(db,'UPDATE notifications SET seen=1 WHERE account=? AND id<=?',u.id,o.through);return reply({saved:true});}
  demand(Number.isSafeInteger(o.id)&&o.id>0,400,'Invalid notification ID.');
  await run(db,'UPDATE notifications SET seen=1 WHERE account=? AND id=?',u.id,o.id);return reply({saved:true});
 }
 if(path==='sessions'){
  if(req.method==='GET')return reply(await all(db,'SELECT id,device,created,expires,(id=?) AS current FROM sessions WHERE account=? AND revoked=0 AND expires>? ORDER BY created DESC',u.session_id,u.id,t));
  await run(db,'UPDATE sessions SET revoked=1 WHERE id=? AND account=?',str(o,'id'),u.id);return reply({revoked:true});
 }
 if(path==='export'){
  await throttleBucket(db,'reauth|'+u.id,20);
  demand(await password(env,o.currentPassword||'',u.password),403,'Re-enter your password.');
  const data=await exportData(db,u);await actor(req,env);return reply(data);
 }
 if(path==='profile'||path==='mfa'||path==='delete-account'){
  await throttleBucket(db,'reauth|'+u.id,20);
  demand(await password(env,o.currentPassword||'',u.password),403,'Re-enter your password.');
  if(path==='delete-account'){demand(o.confirm==='DELETE',400,'Type DELETE to confirm.');
   await accountWrites(db,u,[st(db,"UPDATE accounts SET name='Deleted user',email=?,phone=?,password='',document_enc=NULL,totp_enc=NULL,avatar=NULL,preferences='{}',status='deleted' WHERE id=?",u.id+'@deleted.invalid',u.id,u.id),...['sessions','challenges','public_keys','notifications','avatars','alert_locations'].map(tab=>st(db,'DELETE FROM '+tab+' WHERE account=?',u.id)),st(db,'DELETE FROM contacts WHERE owner=?',u.id),st(db,'DELETE FROM location_shares WHERE owner=?',u.id),st(db,'DELETE FROM web_challenges WHERE account=?',u.id),st(db,'UPDATE assignments SET lat=NULL,lon=NULL,accuracy=NULL,seen=NULL WHERE responder=?',u.id),audit(db,u,'account_delete',u.id)],true);return reply({deleted:true},200,{'Set-Cookie':clearSession(env)});}
  if(path==='mfa'){
   const method=choice(o.method,['email','sms','totp'],'method');
   if(method!=='totp')requireDelivery(env,method);
   if(method==='totp'&&!o.code){const secret=totpSecret();await accountWrites(db,u,[st(db,"INSERT OR REPLACE INTO challenges(id,account,purpose,digest,expires) VALUES(?,?, 'enroll-totp',?,?)",uid(),u.id,await seal(env,secret),t+600000)]);return reply({secret,uri:'otpauth://totp/HELPER:'+encodeURIComponent(u.email)+'?secret='+secret+'&issuer=HELPER'});}
   let encrypted=null;if(method==='totp'){const item=await one(db,"SELECT * FROM challenges WHERE account=? AND purpose='enroll-totp' AND expires>? AND tries<5",u.id,t);demand(item,400,'Start enrollment again.');await run(db,'UPDATE challenges SET tries=tries+1 WHERE id=?',item.id);encrypted=item.digest;demand(await totpCode(await open(env,encrypted))===o.code,400,'Incorrect authenticator code.');}
   await accountWrites(db,u,[st(db,'UPDATE accounts SET mfa=?,totp_enc=? WHERE id=?',method,encrypted,u.id),st(db,"DELETE FROM challenges WHERE account=? AND (purpose='enroll-totp' OR purpose LIKE 'login:%')",u.id),st(db,'DELETE FROM web_challenges WHERE account=?',u.id),audit(db,u,'mfa_change',u.id)]);return reply({method});
  }
  const nextName=o.name?str(o,'name',2,100):u.name,nextEmail=o.email?email(o.email):u.email,nextPhone=o.phone?phone(o.phone):u.phone;
  const ec=nextEmail!==u.email,pc=nextPhone!==u.phone,pw=o.password?await password(env,o.password):u.password;
  if(ec)requireDelivery(env,'email');
  if(pc)requireDelivery(env,'sms');
  const credentialsChanged=ec||pc||!!o.password;
  const invalidations=credentialsChanged?[st(db,'UPDATE sessions SET revoked=1 WHERE account=?',u.id),
   st(db,'DELETE FROM challenges WHERE account=?',u.id),st(db,'DELETE FROM web_challenges WHERE account=?',u.id)]:[];
  try{await accountWrites(db,u,[st(db,"UPDATE accounts SET name=?,email=?,phone=?,password=?,email_ok=CASE WHEN ? THEN 0 ELSE email_ok END,phone_ok=CASE WHEN ? THEN 0 ELSE phone_ok END,status=CASE WHEN ? THEN 'pending' ELSE status END WHERE id=?",nextName,nextEmail,nextPhone,pw,+ec,+pc,+(ec||pc),u.id),...invalidations,audit(db,u,'profile_change',u.id)]);}catch(e){if(String(e).includes('UNIQUE'))throw new Problem(409,'Email or phone already in use.');throw e;}
  const verification={};if(ec)verification.email=await challenge(env,u,'verify:email','email',nextEmail,new URL(req.url).origin);if(pc)verification.sms=await challenge(env,u,'verify:sms','sms',nextPhone,new URL(req.url).origin);wake(env,ctx);return reply({saved:true,verification});
 }
 throw new Problem(404,'Account route unavailable.');
}
