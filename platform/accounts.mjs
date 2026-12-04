import {Problem,demand,str,choice,uid,now,one,all,st,run,reply,seal,open,password,publicUser,prefs,audit,email,phone,perms,allowed,throttle} from './core.mjs';
import {totpSecret,totpCode,challenge} from './auth.mjs';
import {wake} from './delivery.mjs';
// The signed-in person's own records. Passwords, identity documents, secrets and other people's contact details are excluded.
async function exportData(db,u){
 const mine=(sql)=>all(db,sql,u.id);const {permissions,...profile}=publicUser(u);
 return {exported:new Date().toISOString(),profile,
  contacts:await mine('SELECT name,phone,trusted FROM contacts WHERE owner=? ORDER BY name'),
  reports:await mine('SELECT c.report_id AS id,r.title,r.category,r.area,r.landmark,r.details,r.lat,r.lon,c.stage,c.severity,c.visibility,c.anonymous,c.created,c.changed FROM incident_cases c JOIN reports r ON r.id=c.report_id WHERE c.owner=? ORDER BY c.created'),
  reportHistory:await mine('SELECT h.report,h.kind,h.body,h.created FROM case_history h JOIN incident_cases c ON c.report_id=h.report WHERE c.owner=? ORDER BY h.id'),
  messages:await all(db,'SELECT m.report,CASE WHEN m.sender=? THEN \'you\' ELSE \'other participant\' END AS sender,m.body,m.created FROM messages m JOIN incident_cases c ON c.report_id=m.report WHERE c.owner=? ORDER BY m.id',u.id,u.id),
  evidence:await mine('SELECT e.report,e.mime,e.size,e.created FROM evidence e JOIN incident_cases c ON c.report_id=e.report WHERE c.owner=? ORDER BY e.created'),
  feedback:await mine('SELECT report,target,rating,body,created FROM feedback WHERE author=? ORDER BY created'),
  notifications:await mine('SELECT report,kind,body,created,seen FROM notifications WHERE account=? ORDER BY id')};
}
export async function accountAction(req,env,u,path,o,ctx){
 const db=env.DB,t=now();
 if(path==='me'&&req.method==='GET'){const permissions=[];for(const p of perms[u.role])if(await allowed(db,u,p))permissions.push(p);return reply({...publicUser(u),permissions});}
 if(path==='preferences'){
  const p={...prefs(u)};for(const [k,values] of Object.entries({theme:['system','light','dark'],lang:['en','bn'],mode:['all','critical','nearby','silent'],visibility:['authority','nearby'],location:['report','off','always'],tone:['default','soft','siren'],vibration:['off','short','long']}))if(o[k]!=null)p[k]=choice(o[k],values,k);
  if(o.area!=null)p.area=str(o,'area',0,80);
  for(const k of ['anonymous','notifyContacts','sms','email','web','siren'])if(o[k]!=null){demand(typeof o[k]==='boolean',400,'Invalid preference.');p[k]=o[k];}
  if(o.categoryAlert){const v=o.categoryAlert;const cat=choice(v.category,['Fire','Crime','Medical Emergency','Accident','Natural Disaster','Other Critical Emergencies'],'category');p.categoryAlerts={...p.categoryAlerts,[cat]:{tone:choice(v.tone,['default','soft','siren'],'tone'),vibration:choice(v.vibration,['off','short','long'],'vibration')}};}
  if(o.pushToken!=null)p.pushToken=str(o,'pushToken',0,4096);
  if(p.location!=='always')await run(db,'DELETE FROM alert_locations WHERE account=?',u.id);
  await run(db,'UPDATE accounts SET preferences=? WHERE id=?',JSON.stringify(p),u.id);return reply({preferences:p});
 }
 if(path==='contacts'){
  if(req.method==='GET')return reply(await all(db,'SELECT id,name,phone,trusted FROM contacts WHERE owner=? ORDER BY name',u.id));
  if(o.remove){await run(db,'DELETE FROM contacts WHERE id=? AND owner=?',str(o,'id'),u.id);return reply({removed:true});}
  demand(o.trusted===undefined||typeof o.trusted==='boolean',400,'Invalid trusted contact setting.');
  const values=[str(o,'name',2,100),phone(o.phone),o.trusted?1:0];if(o.id){const r=await run(db,'UPDATE contacts SET name=?,phone=?,trusted=? WHERE id=? AND owner=?',...values,str(o,'id'),u.id);demand(r.meta.changes,404,'Contact unavailable.');}else{demand((await one(db,'SELECT count(*) AS n FROM contacts WHERE owner=?',u.id)).n<20,409,'Contact limit reached.');await run(db,'INSERT INTO contacts(id,owner,name,phone,trusted) VALUES(?,?,?,?,?)',uid(),u.id,...values);}return reply({saved:true});
 }
 if(path==='notifications'){
  if(req.method==='GET'){const q=new URL(req.url).searchParams;return reply(await all(db,'SELECT id,report,kind,body,created,seen FROM notifications WHERE account=? AND id>? AND id<? ORDER BY id DESC LIMIT 100',u.id,Number(q.get('after'))||0,Number(q.get('before'))||Number.MAX_SAFE_INTEGER));}
  if(o.all===true){demand(Number.isSafeInteger(o.through),400,'Invalid notification range.');await run(db,'UPDATE notifications SET seen=1 WHERE account=? AND id<=?',u.id,o.through);return reply({saved:true});}
  await run(db,'UPDATE notifications SET seen=1 WHERE account=? AND id=?',u.id,o.id);return reply({saved:true});
 }
 if(path==='sessions'){
  if(req.method==='GET')return reply(await all(db,'SELECT id,device,created,expires,(id=?) AS current FROM sessions WHERE account=? AND revoked=0 AND expires>? ORDER BY created DESC',u.session_id,u.id,t));
  await run(db,'UPDATE sessions SET revoked=1 WHERE id=? AND account=?',str(o,'id'),u.id);return reply({revoked:true});
 }
 if(path==='export'){
  await throttle(db,req,'reauth|'+u.id,20);
  demand(await password(env,o.currentPassword||'',u.password),403,'Re-enter your password.');return reply(await exportData(db,u));
 }
 if(path==='profile'||path==='mfa'||path==='delete-account'){
  await throttle(db,req,'reauth|'+u.id,20);
  demand(await password(env,o.currentPassword||'',u.password),403,'Re-enter your password.');
  if(path==='delete-account'){demand(o.confirm==='DELETE',400,'Type DELETE to confirm.');
   if(u.role==='super_admin')demand((await one(db,"SELECT count(*) AS n FROM accounts WHERE role='super_admin' AND status='active' AND id<>?",u.id)).n>0,409,'Create another active super administrator before deleting this account.');
   await db.batch([st(db,"UPDATE accounts SET name='Deleted user',email=?,phone=?,password='',document_enc=NULL,totp_enc=NULL,avatar=NULL,preferences='{}',status='deleted' WHERE id=?",u.id+'@deleted.invalid',u.id,u.id),...['sessions','challenges','public_keys','notifications','avatars','alert_locations'].map(tab=>st(db,'DELETE FROM '+tab+' WHERE account=?',u.id)),st(db,'DELETE FROM contacts WHERE owner=?',u.id),st(db,'DELETE FROM location_shares WHERE owner=?',u.id),st(db,'DELETE FROM web_challenges WHERE account=?',u.id),st(db,'UPDATE assignments SET lat=NULL,lon=NULL,accuracy=NULL,seen=NULL WHERE responder=?',u.id),audit(db,u,'account_delete',u.id)]);return reply({deleted:true},200,{'Set-Cookie':'helper_session=; Path=/; Max-Age=0; HttpOnly; SameSite=Strict; Secure'});}
  if(path==='mfa'){
   const method=choice(o.method,['email','sms','totp'],'method');
   if(method==='totp'&&!o.code){const secret=totpSecret();await run(db,"INSERT OR REPLACE INTO challenges(id,account,purpose,digest,expires) VALUES(?,?, 'enroll-totp',?,?)",uid(),u.id,await seal(env,secret),t+600000);return reply({secret,uri:'otpauth://totp/HELPER:'+encodeURIComponent(u.email)+'?secret='+secret+'&issuer=HELPER'});}
   let encrypted=null;if(method==='totp'){const item=await one(db,"SELECT * FROM challenges WHERE account=? AND purpose='enroll-totp' AND expires>? AND tries<5",u.id,t);demand(item,400,'Start enrollment again.');await run(db,'UPDATE challenges SET tries=tries+1 WHERE id=?',item.id);encrypted=item.digest;demand(await totpCode(await open(env,encrypted))===o.code,400,'Incorrect authenticator code.');}
   await db.batch([st(db,'UPDATE accounts SET mfa=?,totp_enc=? WHERE id=?',method,encrypted,u.id),st(db,"DELETE FROM challenges WHERE account=? AND purpose='enroll-totp'",u.id),audit(db,u,'mfa_change',u.id)]);return reply({method});
  }
  const nextName=o.name?str(o,'name',2,100):u.name,nextEmail=o.email?email(o.email):u.email,nextPhone=o.phone?phone(o.phone):u.phone;
  const ec=nextEmail!==u.email,pc=nextPhone!==u.phone,pw=o.password?await password(env,o.password):u.password;
  try{await db.batch([st(db,"UPDATE accounts SET name=?,email=?,phone=?,password=?,email_ok=CASE WHEN ? THEN 0 ELSE email_ok END,phone_ok=CASE WHEN ? THEN 0 ELSE phone_ok END,status=CASE WHEN ? THEN 'pending' ELSE status END WHERE id=?",nextName,nextEmail,nextPhone,pw,+ec,+pc,+(ec||pc),u.id),audit(db,u,'profile_change',u.id),...(ec||pc||o.password?[st(db,'UPDATE sessions SET revoked=1 WHERE account=?',u.id)]:[])]);}catch(e){if(String(e).includes('UNIQUE'))throw new Problem(409,'Email or phone already in use.');throw e;}
  const verification={};if(ec)verification.email=await challenge(env,u,'verify:email','email',nextEmail,new URL(req.url).origin);if(pc)verification.sms=await challenge(env,u,'verify:sms','sms',nextPhone,new URL(req.url).origin);wake(env,ctx);return reply({saved:true,verification});
 }
 throw new Problem(404,'Account route unavailable.');
}
