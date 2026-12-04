import {extras} from './extras.mjs';
import {directory} from './directory.mjs';
import {actor,body,Problem,reply,demand,one,all,run,st,now,throttle,digest,need,coord,audit,requireAccountSecret,readBytes} from './core.mjs';
import {accountComplaints,reviewComplaints} from './complaints.mjs';
import {authRoute} from './auth.mjs';
import {accountAction} from './accounts.mjs';
import {passkeyRoute} from './passkeys.mjs';
import {listCases,createCase,caseAction,access} from './cases.mjs';
import {staffRoute} from './staff.mjs';
import {performanceReport,responderRoute} from './responder-operations.mjs';
import {classify,training} from './intelligence.mjs';
import {evidenceLimit,evidenceTypes,evidenceKey} from './media.mjs';
import {drain,dispatchIncident,emailCapability,smsCapability} from './delivery.mjs';
export async function maintenance(env){
 const jobs=await all(env.DB,'SELECT report FROM case_delivery_jobs LIMIT ?',env.HOSTED_RUNTIME?1:20);
 for(const job of jobs){
  try{await dispatchIncident(env,job.report);}
  catch{console.error('HELPER case delivery remains pending');}
 }
 await drain(env);const t=now();await run(env.DB,"INSERT OR REPLACE INTO system_state VALUES('last_maintenance',?)",String(t));await env.DB.batch([st(env.DB,'DELETE FROM challenges WHERE expires<?',t),st(env.DB,'DELETE FROM web_challenges WHERE expires<?',t),st(env.DB,'DELETE FROM sessions WHERE expires<?',t),st(env.DB,'DELETE FROM delivery WHERE valid_until<?',t-86400000),st(env.DB,'DELETE FROM report_submissions WHERE created<?',t-600000),st(env.DB,'DELETE FROM rate_windows WHERE expires<=?',Math.floor(t/600000))]);
 await env.DB.batch([st(env.DB,'DELETE FROM location_shares WHERE expires<=?',t),
  st(env.DB,'DELETE FROM alert_locations WHERE updated<=?',t-86400000),
  st(env.DB,'UPDATE assignments SET lat=NULL,lon=NULL,accuracy=NULL WHERE seen<? AND (lat IS NOT NULL OR lon IS NOT NULL OR accuracy IS NOT NULL)',t-120000)]);
 const retention=Number((await one(env.DB,"SELECT value FROM platform_config WHERE name='retention_days'"))?.value);
 if(Number.isInteger(retention)&&retention>=30&&retention<=3650)await run(env.DB,'DELETE FROM notifications WHERE seen=1 AND created<?',t-retention*86400000);
 const inactive=Number((await one(env.DB,"SELECT value FROM platform_config WHERE name='inactive_days'"))?.value);
 if(Number.isInteger(inactive)&&inactive>=30&&inactive<=3650)await run(env.DB,"UPDATE accounts SET status='inactive' WHERE role<>'super_admin' AND status='active' AND coalesce(last_login,created)<?",t-inactive*86400000);
}
export async function platform(req,env,ctx){
 let u;
 try{
 const url=new URL(req.url),path=url.pathname.slice('/api/v2/'.length),db=env.DB,method=req.method;
 demand(['GET','POST'].includes(method),405,'Method unavailable.');
 if(path==='health'&&method==='GET'){const t=now();await one(db,'SELECT 1 AS healthy FROM incident_cases LIMIT 1');return reply(env.HOSTED_RUNTIME?{status:'ok'}:{database:'available',elapsedMs:now()-t,time:t});}
 if(path==='capabilities'&&method==='GET')return reply({captcha:env.DEV_CAPTCHA?'development':env.TURNSTILE_SITE_KEY||null,mail:emailCapability(env),sms:smsCapability(env),evidence:!!env.EVIDENCE,live:!!env.LIVE,alertInterval:Number((await one(db,"SELECT value FROM platform_config WHERE name='alert_interval_seconds'"))?.value||(env.HOSTED_RUNTIME?30:4)),alertCooldown:Number((await one(db,"SELECT value FROM platform_config WHERE name='alert_cooldown_seconds'"))?.value??20)});
 if(path==='receipt'&&method==='POST'){await throttle(db,req,'receipt-check',40);const o=await body(req);demand(typeof o.receipt==='string'&&o.receipt.length===72,400,'Invalid receipt.');const row=await one(db,'SELECT c.report_id AS id,c.stage,c.changed FROM reports r JOIN incident_cases c ON r.id=c.report_id WHERE r.receipt=?',await digest(o.receipt));demand(row,404,'Receipt unavailable.');return reply(row);}
 if(path==='directory'&&method==='GET')return await directory(env,req,null,null);
 requireAccountSecret(env);
 if(path.startsWith('auth/')){demand(method==='POST',405,'Use POST.');return await authRoute(path.slice(5),req,env,await body(req,8192),ctx);}
 if(path.startsWith('passkeys/')){demand(method==='POST',405,'Use POST.');await throttle(db,req,'passkeys',45);return await passkeyRoute(req,env,path.slice(9),await body(req));}
 u=await actor(req,env);
 if(path==='complaints'||path==='staff/complaints'){
  const input=method==='POST'?await body(req,8192):{};
  return await (path==='complaints'?accountComplaints:reviewComplaints)(db,req,u,input);
 }
 if(path==='staff/performance'){demand(method==='GET',405,'Use GET.');return await performanceReport(db,u,url.searchParams);}
 if(path==='responder'||path.startsWith('responder/'))return await responderRoute(db,u,path,method,method==='POST'?await body(req):{});
 if(path==='directory')return await directory(env,req,u,await body(req));
 if(['avatar','storage','storage/clear','risk'].includes(path)){demand(path==='avatar'||(path==='storage/clear'?method==='POST':method==='GET'),405,'Method unavailable.');return await extras(path,req,env,u,path==='storage/clear'?await body(req):{});}
 if(path==='alert-location'&&method==='POST'){
  const o=await body(req);
  if(o.stop){await run(db,'DELETE FROM alert_locations WHERE account=?',u.id);return reply({stopped:true});}
  const [lat,lon]=coord(o);demand(lat!=null,400,'Location unavailable.');
  const saved=await run(db,"INSERT OR REPLACE INTO alert_locations SELECT id,?,?,? FROM accounts WHERE id=? AND status='active' AND json_extract(preferences,'$.location')='always'",Math.round(lat*100)/100,Math.round(lon*100)/100,now(),u.id);
  demand(saved.meta.changes,403,'Enable foreground location in your settings first.');
  return reply({saved:true});
 }
 if(path==='sharing'&&method==='GET'){
  if(!u.phone_ok)return reply([]);
  return reply(await all(db,`SELECT s.lat,s.lon,s.accuracy,s.expires,
   CASE WHEN c.anonymous=1 THEN 'Anonymous reporter' ELSE a.name END AS name
   FROM location_shares s JOIN accounts a ON a.id=s.owner JOIN incident_cases c ON c.report_id=s.report AND c.owner=s.owner
   WHERE a.status='active' AND json_extract(a.preferences,'$.location') IN ('report','always') AND s.expires>?
   AND s.lat BETWEEN -90 AND 90 AND s.lon BETWEEN -180 AND 180
   AND c.stage NOT IN ('Resolved','False / Needs Review') AND EXISTS(
    SELECT 1 FROM contacts t WHERE t.owner=s.owner AND t.trusted=1 AND t.phone=?)`,now(),u.phone));
 }
 if(path.startsWith('sharing/')&&method==='POST'){
  const id=path.slice(8),v=await access(env,u,id);demand(v.owner,403,'Only the reporter can share.');
  const o=await body(req);
  if(o.stop){await run(db,'DELETE FROM location_shares WHERE report=? AND owner=?',id,u.id);return reply({stopped:true});}
  demand(!['Resolved','False / Needs Review'].includes(v.c.stage),409,'Case is closed.');
  const [lat,lon,accuracy]=coord(o);demand(lat!=null,400,'A position is required.');
  const saved=await run(db,`INSERT OR REPLACE INTO location_shares
   SELECT c.report_id,c.owner,?,?,?,? FROM incident_cases c JOIN accounts a ON a.id=c.owner
   WHERE c.report_id=? AND c.owner=? AND c.stage NOT IN ('Resolved','False / Needs Review')
   AND a.status='active' AND json_extract(a.preferences,'$.location') IN ('report','always')`,lat,lon,accuracy,now()+900000,id,u.id);
  demand(saved.meta.changes,403,'Enable device location in your settings first.');
  return reply({shared:true});
 }
 if(path==='cases')return method==='GET'?reply(await listCases(env,u,url.searchParams)):await createCase(req,env,u,await body(req),ctx);
 const c=path.match(/^cases\/(h-[\w-]+)(?:\/(messages|update|feedback|status|verify|assign|handover|position|evidence))?$/);
 if(c){demand(method==='GET'?(!c[2]||c[2]==='messages'):!!c[2],405,'Method unavailable.');return await caseAction(req,env,u,c[1],c[2],method==='POST'&&c[2]!=='evidence'?await body(req):null,ctx);}
 if(path.startsWith('evidence/')&&method==='GET'){
  const id=path.slice(9);demand(evidenceKey(id),404,'Media unavailable.');
  const file=await one(db,'SELECT * FROM evidence WHERE id=?',id);demand(file,404,'Media unavailable.');
  const a=await access(env,u,file.report);demand(a.owner||a.staff,403,'Private evidence.');
  demand(evidenceTypes.includes(file.mime)&&Number.isSafeInteger(file.size)&&file.size>0&&file.size<=evidenceLimit,502,'Media integrity check failed.');
  const item=await env.EVIDENCE?.get(file.id);demand(item,503,'Media storage unavailable.');
  demand(item.size===undefined||item.size===file.size,502,'Media integrity check failed.');
  let bytes;
  try{bytes=item.body?await readBytes(new Response(item.body),file.size):await item.arrayBuffer();}
  catch{throw new Problem(502,'Media integrity check failed.');}
  demand(bytes.byteLength===file.size&&await digest(bytes)===file.digest,502,'Media integrity check failed.');
  const current=await access(env,await actor(req,env),file.report);
  demand(current.owner||current.staff,403,'Private evidence.');
  return new Response(bytes,{headers:{'Content-Type':file.mime,'Cache-Control':'private, no-store','Content-Disposition':'attachment','X-Content-Type-Options':'nosniff'}});
 }
 if(path==='assistant'&&method==='POST'){const o=await body(req);demand(typeof o.details==='string'&&o.details.length<=1600,400,'Enter a description.');return reply(classify(o.details,await training(db,u.id)));}
 if(path.startsWith('staff/')){const p=path.slice(6),read=['people','directory','audit','analytics','reviews','announcements','system'];demand(read.includes(p)?method==='GET':['teams','config','feedback'].includes(p)||method==='POST',405,'Method unavailable.');return await staffRoute(env,req,u,p,method==='POST'?await body(req):{},ctx);}
 const accessMap={me:['GET'],preferences:['POST'],contacts:['GET','POST'],notifications:['GET','POST'],sessions:['GET','POST'],profile:['POST'],mfa:['POST'],'delete-account':['POST'],export:['POST']};
 demand(Object.hasOwn(accessMap,path)&&accessMap[path].includes(method),404,'Route unavailable.');return await accountAction(req,env,u,path,method==='POST'?await body(req):{},ctx);
 }catch(e){if(e instanceof Problem){
  const [, , , group, action]=new URL(req.url).pathname.split('/');
  const staffAction=['people','person','bulk','audit','feedback','reviews','complaints','config','announce','announcements','teams','performance','routes','geography'].includes(action);
  const rejected=u&&group==='staff'&&['person','feedback'].includes(action)&&[400,409].includes(e.status);
  if(rejected||e.status===403||(e.status===401&&req.method==='POST')){
  const resource=group==='staff'?'staff'+(staffAction?'/'+action:''):['cases','auth','responder','complaints','directory'].includes(group)?group:'api';
  try{await audit(env.DB,group==='staff'?u:null,rejected?'staff_action_rejected':'access_denied',resource,String(e.status)).run();}catch{}
 }return reply({error:e.message},e.status);}console.error('HELPER API request failed');return reply({error:'Service temporarily unavailable.'},503);}
}
