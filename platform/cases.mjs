import {Problem,demand,str,choice,coord,uid,now,one,all,st,run,reply,allowed,need,central,audit,prefs,readBytes,digest,mac,throttleBucket} from './core.mjs';
import {dispatchIncident,wake,notice,outward} from './delivery.mjs';
import {offerAssignment,caseOperations,requestHandover,commit} from './responder-operations.mjs';
import {evidenceLimit,mediaType} from './media.mjs';
import {validMapPoint} from '../public/case-routes.mjs';
import {assess,emergencyCategories,routing,reviewThreshold} from './intelligence.mjs';
const stages=['Pending','In Progress','Responders Dispatched','Help on the Way','Resolved','False / Needs Review'];
const flow={'Pending':[1,2,4,5],'In Progress':[2,3,4,5],'Responders Dispatched':[3,4,5],'Help on the Way':[4,5],'Resolved':[1],'False / Needs Review':[0,1]};
const join=' FROM incident_cases c JOIN reports r ON r.id=c.report_id ';
const fields='c.report_id AS id,c.owner,c.department,c.stage,c.verified,c.sos,c.severity,c.visibility,c.anonymous,c.affected,c.accuracy,c.changed,c.created,r.category,r.title,r.area,r.details,r.landmark,r.lat,r.lon';
export async function access(env,u,id){
 const c=await one(env.DB,'SELECT '+fields+join+'WHERE c.report_id=?',id);demand(c,404,'Case unavailable.');
 const assigned=await one(env.DB,'SELECT responder FROM current_case_assignments WHERE report=? AND responder=?',id,u.id);
 const queue=await allowed(env.DB,u,'case_queue')&&(central(u)||c.department===u.department);
 const staff=queue||(!!assigned&&u.role==='responder'&&c.department===u.department&&await allowed(env.DB,u,'case_assigned')), owner=c.owner===u.id;
 const nearby=c.verified===1&&c.visibility==='nearby'&&prefs(u).area?.toLowerCase()===c.area.toLowerCase();
 demand(staff||owner||nearby,404,'Case unavailable.');return {c,staff,owner,nearby};
}
function caseProjection(c,u){
 const item=validMapPoint(c)?{...c}:{...c,lat:null,lon:null,accuracy:null};
 if(c.anonymous&&c.owner!==u.id)delete item.owner;
 return item;
}
function nearbyProjection(c){const pinned=validMapPoint(c);return {id:c.id,title:c.title,area:c.area,category:c.category,stage:c.stage,severity:c.severity,sos:c.sos,changed:c.changed,created:c.created,lat:pinned?Math.round(c.lat*100)/100:null,lon:pinned?Math.round(c.lon*100)/100:null};}
export async function listCases(env,u,q){
 const scope=q.get('scope')||'mine',args=[],clauses=[];const db=env.DB;
 if(scope==='nearby'){clauses.push("c.verified=1 AND c.visibility='nearby' AND r.area=? COLLATE NOCASE");args.push(prefs(u).area||'');}
 else if(scope==='desk'){
  if(await allowed(db,u,'case_queue')){if(!central(u)){clauses.push('c.department=?');args.push(u.department);}}
  else{demand(u.role==='responder'&&await allowed(db,u,'case_assigned'),403,'Staff access required.');clauses.push('EXISTS(SELECT 1 FROM current_case_assignments a WHERE a.report=c.report_id AND a.responder=?) AND c.department=?');args.push(u.id,u.department);}
 }else{clauses.push('c.owner=?');args.push(u.id);}
 for(const [k,col] of [['category','r.category'],['stage','c.stage'],['area','r.area']])if(q.get(k)){clauses.push(col+'=? COLLATE NOCASE');args.push(q.get(k));}
 if(q.get('q')){clauses.push('(instr(lower(r.title),lower(?))>0 OR instr(lower(r.area),lower(?))>0)');args.push(q.get('q'),q.get('q'));}
 for(const [k,op] of [['since','>='],['until','<='],['before','<']])if(q.get(k)){const n=Number(q.get(k));demand(Number.isFinite(n),400,'Invalid time range.');clauses.push('c.created'+op+'?');args.push(n);}
 const offset=Number(q.get('offset')||0);demand(Number.isSafeInteger(offset)&&offset>=0,400,'Invalid page.');
 const data=await all(db,'SELECT '+fields+join+(clauses.length?'WHERE '+clauses.join(' AND '):'')+' ORDER BY c.changed DESC,c.report_id LIMIT 51 OFFSET ?',...args,offset);
 return {items:data.slice(0,50).map(c=>scope==='nearby'?nearbyProjection(c):caseProjection(c,u)),more:data.length>50};
}
export async function createCase(req,env,u,o,ctx){
 const db=env.DB, id='h-'+uid(), t=now(), sos=o.sos===true;
 const category=choice(o.category,emergencyCategories,'emergency category'), description=str(o,'details',sos?4:12,1600);
 const area=str(o,'area',2,80),landmark=str(o,'landmark',0,120),title=str(o,'title',4,100);
 const [lat,lon,accuracy]=coord(o);demand(landmark||lat!=null,400,'Enter a landmark or share a location.');
 const source=o.locationSource??(accuracy==null?'manual':'device');
 demand(['manual','device'].includes(source)&&!(source==='manual'&&accuracy!=null),400,'Invalid location source.');
 const devicePin=lat!=null&&source==='device';
 demand(o.anonymous===undefined||typeof o.anonymous==='boolean',400,'Invalid reporter privacy choice.');
 const affected=o.affected??null;demand(affected==null||(Number.isInteger(affected)&&affected>=0&&affected<=100000),400,'Check the number affected.');
 const visibility=choice(o.visibility||'authority',['authority','nearby'],'visibility'), severity=sos?'critical':choice(o.severity||'urgent',['routine','urgent','critical'],'priority'), department=routing[category];
 const key=o.requestId??uid();demand(typeof key==='string'&&/^[a-zA-Z0-9-]{16,80}$/.test(key),400,'Invalid submission ID.');
 const receipt=await mac(env,'case-receipt|'+u.id+'|'+key)+'.'+(await mac(env,'case-receipt-2|'+u.id+'|'+key)).slice(0,28);
 const lookup=()=>one(db,'SELECT report FROM case_requests WHERE owner=? AND request_id=?',u.id,key);const earlier=await lookup();
 if(earlier)return reply({id:earlier.report,receipt,stage:(await one(db,'SELECT stage FROM incident_cases WHERE report_id=?',earlier.report)).stage},201);
 if(devicePin)demand(['report','always'].includes(prefs(u).location),403,'Enable device location in your settings first.');
 const analysis=await assess(db,u,description);
 const lowConfidence=analysis.confidence!=null&&analysis.confidence<reviewThreshold;
 if(lowConfidence)analysis.flags.push('Low classification confidence; human review requested');
 const writes=[st(db,'INSERT INTO report_submissions(actor,created) VALUES(?,?)',sos?'sos:'+u.id:u.id,t),st(db,'DELETE FROM report_submissions WHERE created<?',t-600000),
 st(db,'INSERT INTO reports(id,receipt,category,title,area,landmark,details,occurred,updated,state,lat,lon,reference,contact) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',id,await digest(receipt),category,title,area,landmark,description,new Date(t).toISOString(),new Date(t).toISOString(),'pending',lat,lon,'',''),
 st(db,'INSERT INTO incident_cases VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',id,u.id,visibility,(o.anonymous??prefs(u).anonymous)!==false?1:0,severity,sos?1:0,affected,accuracy,'Pending',0,department,t,t),
 st(db,'INSERT INTO analysis VALUES(?,?,?,?,?)',id,analysis.category,JSON.stringify(analysis.flags),analysis.model,t),history(db,u,id,'created',sos?'SOS requested':'Report submitted'),notice(db,u.id,id,'case','Your report was received by HELPER.'),audit(db,u,'case_create',id),st(db,'INSERT INTO case_delivery_jobs(report) VALUES(?)',id),st(db,'INSERT INTO case_requests VALUES(?,?,?)',u.id,key,id)];
 writes.push(st(db,'INSERT INTO case_confidence(report,version,score,basis,review_requested) VALUES(?,?,?,?,?)',id,analysis.version,analysis.confidence,analysis.basis,+lowConfidence));
 if(lowConfidence)writes.push(st(db,"INSERT INTO case_history(report,actor,kind,body,created) VALUES(?,NULL,'human review','Please review the low-confidence category suggestion.',?)",id,t));
 if(devicePin)writes.unshift(st(db,`INSERT INTO operations_precondition(satisfied) SELECT EXISTS(
  SELECT 1 FROM accounts WHERE id=? AND status='active' AND json_extract(preferences,'$.location') IN ('report','always'))`,u.id));
 try{if(devicePin)await commit(db,writes);else await db.batch(writes);}catch(e){const prior=await lookup();if(prior)return reply({id:prior.report,receipt},201);if(String(e).includes('HELPER_REPORT_LIMIT')||String(e.cause).includes('HELPER_REPORT_LIMIT'))throw new Problem(429,'Three reports have been submitted in ten minutes. Call 999 for immediate help.');throw e;}
 try{await dispatchIncident(env,id);}catch{console.error('HELPER case delivery pending');}wake(env,ctx);return reply({id,receipt,stage:'Pending',agencyDelivery:'Unconfirmed'},201);
}
const history=(db,u,id,kind,msg)=>st(db,'INSERT INTO case_history(report,actor,kind,body,created) VALUES(?,?,?,?,?)',id,u.id,kind,msg,now());
export async function caseAction(req,env,u,id,action,o,ctx){
 const db=env.DB,{c,staff,owner}=await access(env,u,id),t=now();const privateCase=staff||owner;
 // Permissions or assignment may change while processing a write or storing a file.
 async function participantBatch(writes){
  const responder=u.role==='responder',permission=responder?'case_assigned':'case_queue';
  const guard=st(db,`INSERT INTO operations_precondition(satisfied) SELECT EXISTS(
    SELECT 1 FROM accounts a JOIN sessions s ON s.account=a.id JOIN incident_cases c ON c.report_id=?
    WHERE a.id=? AND a.status='active' AND a.role=? AND a.department IS ?
    AND s.id=? AND s.revoked=0 AND s.expires>?
    AND ((? AND c.owner=a.id) OR (? AND
     (a.role='super_admin' OR NOT EXISTS(SELECT 1 FROM role_rules WHERE role=a.role AND enabled=0 AND
      (permission=? OR (? AND permission='verify_case'))))
     AND (? OR (c.department=a.department AND (NOT ? OR EXISTS(
      SELECT 1 FROM current_case_assignments WHERE report=c.report_id AND responder=a.id)))))))`,
    id,u.id,u.role,u.department,u.session_id,now(),+!['status','verify'].includes(action),+staff,permission,
    +(action==='verify'),+central(u),+responder);
  return (await commit(db,[guard,...writes])).slice(1);
 }
 if(req.method==='GET'&&!action){
  if(!privateCase)return reply({item:nearbyProjection(c),canMessage:false});
  const events=await all(db,'SELECT kind,body,created FROM case_history WHERE report=? ORDER BY id DESC LIMIT 80',id);
  const recommended=staff?await one(db,"SELECT count(DISTINCT c.report_id) AS cases,count(DISTINCT a.responder) AS responders FROM incident_cases c JOIN reports r ON r.id=c.report_id JOIN assignments a ON a.report=c.report_id WHERE c.stage='Resolved' AND c.department=? AND r.category=?",c.department,c.category):null;
  const responders=await all(db,'SELECT a.responder,u.name,a.seen,a.lat,a.lon,a.accuracy,a.work_state AS state,CASE WHEN u.role=\'responder\' AND u.department=? AND json_extract(u.preferences,\'$.location\') IN (\'report\',\'always\') AND NOT EXISTS(SELECT 1 FROM role_rules WHERE role=\'responder\' AND permission=\'case_assigned\' AND enabled=0) THEN 1 ELSE 0 END AS sharing FROM current_case_assignments a JOIN accounts u ON u.id=a.responder WHERE a.report=? AND u.status=\'active\'',c.department,id);
  for(const r of responders){
  const sharing=r.sharing;delete r.sharing;
  r.stale=!!sharing&&Number.isFinite(r.seen)&&r.seen<t-120000;
  const fresh=Number.isFinite(r.seen)&&r.seen>=t-120000&&r.seen<=t;
  const valid=validMapPoint(r);
  if(!sharing||!fresh||!valid||['Resolved','False / Needs Review'].includes(c.stage))r.lat=r.lon=r.accuracy=r.seen=null;
 }
  const media=await all(db,'SELECT id,mime,size,created FROM evidence WHERE report=?',id);
  const reporter=staff&&!c.anonymous?await one(db,"SELECT name,phone FROM accounts WHERE id=? AND status='active'",c.owner):null;
  const classification=await one(db,'SELECT a.suggested,a.model,s.version,s.score,s.basis,s.review_requested FROM analysis a LEFT JOIN case_confidence s ON s.report=a.report WHERE a.report=?',id);
  const operations=staff?await caseOperations(db,u,c):null;
  return reply({item:caseProjection(c,u),history:events,responders,media,reporter,recommended,classification,operations,canMessage:true,staff,owner});
 }
 if(action==='feedback'&&req.method==='POST'){
  const target=choice(o.target,['responders','reporter','scam'],'feedback recipient');demand(target!=='responders'||owner,403,'Only the reporter can rate the response.');demand(c.stage==='Resolved'||target==='scam',409,'Feedback opens after resolution.');demand(target!=='reporter'||!owner,403,'Self-rating is unavailable.');
  demand(Number.isInteger(o.rating)&&o.rating>=1&&o.rating<=5,400,'Choose 1–5.');await db.batch([st(db,'INSERT INTO feedback VALUES(?,?,?,?,?,?,?) ON CONFLICT(report,author,target) DO UPDATE SET rating=excluded.rating,body=excluded.body,created=excluded.created',uid(),id,u.id,target,o.rating,str(o,'body',3,500),t),st(db,'DELETE FROM feedback_reviews WHERE feedback=(SELECT id FROM feedback WHERE report=? AND author=? AND target=?)',id,u.id,target)]);return reply({saved:true});
 }
 demand(privateCase,403,'Only case participants have access.');
 if(action==='messages'){
  if(req.method==='GET'){const messages=await all(db,'SELECT m.id,m.sender,a.name,a.role,m.body,m.created FROM messages m JOIN accounts a ON a.id=m.sender WHERE m.report=? ORDER BY m.id DESC LIMIT 100',id);
   return reply(messages.map(message=>c.anonymous&&!owner&&message.sender===c.owner
    ?{...message,sender:null,name:'Anonymous reporter',role:'reporter'}:message));}
  const msg=str(o,'body',1,2400);await participantBatch([st(db,'INSERT INTO messages(report,sender,body,created) VALUES(?,?,?,?)',id,u.id,msg,t),...participantNotices(db,c,u,'message','New message on your incident.')]);return reply({sent:true},201);
 }
 if(action==='update'){
  const kind=choice(o.kind,['update','worsening','injuries','false alarm','help arrived','human review'],'update');const text=str(o,'body',2,1600);
  const changes=[history(db,u,id,kind,text),st(db,'UPDATE incident_cases SET changed=? WHERE report_id=?',t,id),...participantNotices(db,c,u,'update','New case update: '+kind)];
  if(staff&&!owner)changes.push(audit(db,u,'staff_case_update',id,kind));
  const closed=['Resolved','False / Needs Review'].includes(c.stage);
  if(owner&&kind==='help arrived'){demand(!closed,409,'This case is closed. Request a human review instead.');changes.push(st(db,"UPDATE incident_cases SET stage='Resolved' WHERE report_id=?",id));}
  // A reporter's false-alarm notice withdraws community visibility and sends the case to staff review.
  if(owner&&kind==='false alarm'&&c.stage!=='False / Needs Review')changes.push(st(db,"UPDATE incident_cases SET stage='False / Needs Review',verified=0 WHERE report_id=?",id));
  if(owner&&['help arrived','false alarm'].includes(kind))changes.push(st(db,'DELETE FROM location_shares WHERE report=?',id));
  await participantBatch(changes);return reply({saved:true});
 }
 if(action==='status'){
  demand(staff,403,'Staff access required.');const next=choice(o.stage,stages,'status');demand(flow[c.stage]?.includes(stages.indexOf(next)),409,'That status transition is unavailable.');
  // Each write observes the same prior stage inside the batch. Change the stage last
  // so a stale request writes nothing and a failed write rolls back the whole event.
  const prior=' FROM incident_cases WHERE report_id=? AND stage=?';
  const results=await participantBatch([
   st(db,"INSERT INTO case_history(report,actor,kind,body,created) SELECT report_id,?,'status',?,?"+prior,u.id,next,t,id,c.stage),
   st(db,"INSERT INTO audit(actor,action,target,note,created) SELECT ?,'case_status',report_id,?,?"+prior,u.id,next,t,id,c.stage),
   st(db,"INSERT INTO notifications(account,report,kind,body,created) SELECT owner,report_id,'status',?,?"+prior,next,t,id,c.stage),
   st(db,"UPDATE incident_cases SET stage=?,verified=CASE WHEN ?='False / Needs Review' THEN 0 ELSE verified END,changed=? WHERE report_id=? AND stage=?",next,next,t,id,c.stage),
   st(db,"DELETE FROM location_shares WHERE report=? AND EXISTS(SELECT 1 FROM incident_cases WHERE report_id=? AND stage IN ('Resolved','False / Needs Review'))",id,id)
  ]);
  demand(results[3].meta.changes,409,'The case changed. Refresh it.');
  return reply({stage:next});
 }
 if(action==='verify'){
  demand(staff,403,'Staff access required.');await need(db,u,'verify_case');const result=choice(o.result,['valid','false','needs review'],'decision');
  // A valid review clears the hold. Operational stages advance separately through dispatch or status.
  const decision=st(db,`UPDATE incident_cases SET verified=?, stage=CASE
    WHEN ? <> 'valid' THEN 'False / Needs Review'
    WHEN stage='False / Needs Review' THEN 'Pending'
    ELSE stage END, changed=? WHERE report_id=?`,result==='valid'?1:0,result,t,id);
  const writes=[decision,history(db,u,id,'review',result),audit(db,u,'case_review',id,result),notice(db,c.owner,id,'review','Review decision: '+result)];
  if(result!=='valid')writes.push(st(db,'DELETE FROM location_shares WHERE report=?',id));
  if(result==='valid'&&c.visibility==='nearby'&&(c.sos||c.severity==='critical'))writes.push(st(db,"INSERT INTO notifications(account,report,kind,body,created) SELECT id,?,?,?,? FROM accounts WHERE id<>? AND status='active' AND json_extract(preferences,'$.area')=? COLLATE NOCASE AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.account=accounts.id AND n.report=? AND n.kind IN ('sos','nearby'))",id,c.sos?'sos':'nearby',c.category+' alert in '+c.area,t,c.owner,c.area,id));
  const alerting=result==='valid'&&c.visibility==='nearby'&&(c.sos||c.severity==='critical');const outside=alerting?await all(db,"SELECT * FROM accounts WHERE id<>? AND status='active' AND json_extract(preferences,'$.area')=? COLLATE NOCASE AND NOT EXISTS(SELECT 1 FROM notifications n WHERE n.account=accounts.id AND n.report=? AND n.kind IN ('sos','nearby'))",c.owner,c.area,id):[];
  await participantBatch(writes);await outward(env,outside,(c.sos?'SOS':'Critical')+' alert: '+c.category+' in '+c.area+'.');wake(env,ctx);return reply({review:result});
 }
 if(action==='assign'){demand(staff,403,'Staff access required.');return offerAssignment(db,u,c,o);}
 if(action==='handover'){demand(staff,403,'Staff access required.');return requestHandover(db,u,c,o);}
 if(action==='position'){
  demand(u.role==='responder'&&await allowed(db,u,'case_assigned'),403,'Responder access required.');
  const [lat,lon,accuracy]=coord(o);
  const result=await run(db,`UPDATE assignments SET lat=?,lon=?,accuracy=?,seen=? WHERE report=? AND responder=?
   AND EXISTS(SELECT 1 FROM current_case_assignments a JOIN incident_cases c ON c.report_id=a.report
    JOIN accounts u ON u.id=a.responder WHERE a.report=assignments.report AND a.responder=assignments.responder
    AND u.status='active' AND u.role='responder' AND u.department=c.department
    AND NOT EXISTS(SELECT 1 FROM role_rules WHERE role='responder' AND permission='case_assigned' AND enabled=0)
    AND (? IS NULL OR ((json_extract(u.preferences,'$.location')='always' OR (?=0 AND json_extract(u.preferences,'$.location')='report'))
      AND c.stage NOT IN ('Resolved','False / Needs Review'))))`,lat,lon,accuracy,lat==null?null:t,id,u.id,lat,+(o.foreground===true));
  demand(result.meta.changes,403,'Only an assigned responder with location enabled can share a position.');
  return reply({updated:t});
 }
 if(action==='evidence'&&req.method==='POST'){
  demand(env.EVIDENCE,503,'Private media storage is unavailable.');await throttleBucket(db,'evidence|'+u.id,20);
  const bytes=await readBytes(req,evidenceLimit);const mime=mediaType(bytes);demand(mime,415,'Upload a structurally valid JPEG, PNG, MP4 or WebM file.');
  const key=uid(), hash=await digest(bytes);await env.EVIDENCE.put(key,bytes,{httpMetadata:{contentType:mime}});
  try{await participantBatch([st(db,'INSERT INTO evidence VALUES(?,?,?,?,?,?,?)',key,id,u.id,mime,bytes.length,hash,t),history(db,u,id,'evidence','Evidence attached')]);}catch(e){await env.EVIDENCE.delete(key);throw e;}return reply({id:key,mime},201);
 }
 throw new Problem(404,'Case operation unavailable.');
}
function participantNotices(db,c,u,kind,text){return [st(db,'INSERT INTO notifications(account,report,kind,body,created) SELECT id,?,?,?,? FROM accounts WHERE id<>? AND status=\'active\' AND (id=? OR id IN (SELECT responder FROM current_case_assignments WHERE report=? AND accounts.role=\'responder\' AND accounts.department=? AND NOT EXISTS (SELECT 1 FROM role_rules WHERE role=accounts.role AND permission=\'case_assigned\' AND enabled=0)) OR (department=? AND role IN (\'supervisor\',\'agency_admin\') AND NOT EXISTS (SELECT 1 FROM role_rules WHERE role=accounts.role AND permission=\'case_queue\' AND enabled=0)))',c.id,kind,text,now(),u.id,c.owner,c.id,c.department,c.department)];}
