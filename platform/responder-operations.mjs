import {Problem,all,one,st,need,allowed,central,demand,choice,str,now,uid,audit,reply} from './core.mjs';
import {notice} from './delivery.mjs';

const openCase="verified=1 AND stage NOT IN ('Resolved','False / Needs Review')";
const activeWork="state IN ('legacy','pending','accepted')";
const eligible="availability IN ('available','unreported')";
const guard=(db,sql,...args)=>st(db,'INSERT INTO operations_precondition(satisfied) SELECT EXISTS('+sql+')',...args);
const history=(db,actor,report,kind,text,t)=>st(db,'INSERT INTO case_history(report,actor,kind,body,created) VALUES(?,?,?,?,?)',report,actor.id,kind,text,t);

export async function commit(db,writes){
 try{return await db.batch(writes);}
 catch(e){
  if([e,e.cause].some(err=>String(err).includes('HELPER_OPERATIONS_CONFLICT')))throw new Problem(409,'The case, duty status or assignment has changed. Refresh and try again.');
  throw e;
 }
}
export function participantGuard(db,id,person){
 return guard(db,'SELECT 1 FROM current_case_assignments WHERE report=? AND responder=?',id,person);
}
function eligibleRecipient(db,person,dept,team){
 return guard(db,"SELECT 1 FROM responder_availability WHERE id=? AND department=? AND "+eligible+
  " AND NOT EXISTS(SELECT 1 FROM role_rules WHERE role='responder' AND permission='case_assigned' AND enabled=0)"+
  " AND (? IS NULL OR EXISTS(SELECT 1 FROM teams WHERE id=? AND department=? AND available=1))",person,dept,team,team,dept);
}
function dispatchLink(db,report,person,actor,team,t){
 return st(db,`INSERT INTO assignments(report,responder,assigned_by,team,created) VALUES(?,?,?,?,?)
  ON CONFLICT(report,responder) DO UPDATE SET assigned_by=excluded.assigned_by,team=excluded.team,
  lat=NULL,lon=NULL,accuracy=NULL,seen=NULL`,report,person,actor,team,t);
}
const targetNotAssigned=(db,report,target)=>guard(db,'SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM responder_work WHERE report=? AND responder=? AND '+activeWork+')',report,target);
const caseOpen=(db,id)=>guard(db,'SELECT 1 FROM incident_cases WHERE report_id=? AND '+openCase,id);
const clearPosition=(db,id,person)=>st(db,'UPDATE assignments SET lat=NULL,lon=NULL,accuracy=NULL,seen=NULL WHERE report=? AND responder=? AND NOT EXISTS(SELECT 1 FROM responder_work WHERE report=? AND responder=? AND '+activeWork+')',id,person,id,person);

export async function offerAssignment(db,u,c,o){
 await need(db,u,'dispatch');
 demand(central(u)||u.department===c.department,403,'Case outside your department.');
 const responder=str(o,'responder'),team=str(o,'team',0)||null,t=now();
 const person=await one(db,'SELECT * FROM responder_availability WHERE id=? AND department=?',responder,c.department);
 demand(person,400,'Select an active responder from the responding department.');
 if(team)demand(await one(db,'SELECT id FROM teams WHERE id=? AND department=? AND available=1',team,c.department),400,'This team is unavailable.');
 demand(c.verified===1 && !['Resolved','False / Needs Review'].includes(c.stage),409,'Verify and open the case before assignment.');
 const prior=await one(db,'SELECT id,team,state FROM responder_work WHERE report=? AND responder=? AND '+activeWork,c.id,responder);
 if(o.assignmentId!=null)demand(prior&&prior.id===str(o,'assignmentId'),409,'This assignment has changed.');
 if(prior){
  if(prior.team!==team){
   const note=(prior.team||'Individual assignment')+' → '+(team||'Individual assignment');
   await commit(db,[caseOpen(db,c.id),
    guard(db,"SELECT 1 FROM responder_work WHERE id=? AND state=? AND team IS ? AND NOT EXISTS(SELECT 1 FROM work_handovers WHERE source=? AND state='pending')",prior.id,prior.state,prior.team,prior.id),
    guard(db,'SELECT 1 WHERE ? IS NULL OR EXISTS(SELECT 1 FROM teams WHERE id=? AND department=? AND available=1)',team,team,c.department),
    st(db,'UPDATE responder_work SET team=? WHERE id=?',team,prior.id),
    st(db,'UPDATE assignments SET team=? WHERE report=? AND responder=?',team,c.id,responder),
    history(db,u,c.id,'team','Assignment team changed: '+note,t),audit(db,u,'assignment_team',c.id,prior.id+' '+note),
    notice(db,responder,c.id,'assignment','Your assignment team changed.')]);
  }
  return reply({assigned:true,id:prior.id,state:prior.state});
 }
 const id=uid();
 await commit(db,[caseOpen(db,c.id),eligibleRecipient(db,responder,c.department,team),targetNotAssigned(db,c.id,responder),
  st(db,"INSERT INTO responder_work(id,report,responder,team,assigned_by,offered,state) VALUES(?,?,?,?,?,?,'pending')",id,c.id,responder,team,u.id,t),
  dispatchLink(db,c.id,responder,u.id,team,t),
  st(db,"UPDATE incident_cases SET stage=CASE WHEN stage='Help on the Way' THEN stage ELSE 'Responders Dispatched' END,changed=? WHERE report_id=?",t,c.id),
  history(db,u,c.id,'dispatch','Responder assignment offered',t),audit(db,u,'assign',c.id,responder),
  notice(db,responder,c.id,'assignment','A HELPER assignment awaits your decision.'),notice(db,c.owner,c.id,'dispatch','HELPER offered a responder assignment.')]);
 return reply({assigned:true,id,state:'pending'});
}

export async function caseOperations(db,u,c){
 const own=await one(db,'SELECT * FROM responder_work WHERE report=? AND responder=? ORDER BY rowid DESC LIMIT 1',c.id,u.id);
 const dispatch=await allowed(db,u,'dispatch')&&(central(u)||u.department===c.department);
 if(!own&&!dispatch)return null;
 const handovers=await all(db,`SELECT h.id,h.source,h.state,h.reason,h.requested,h.decided,h.decision_note,
   a.name AS sender,b.name AS recipient,t.name AS team FROM work_handovers h JOIN responder_work w ON w.id=h.source
   JOIN accounts a ON a.id=w.responder JOIN accounts b ON b.id=h.target LEFT JOIN teams t ON t.id=h.target_team
   WHERE w.report=? AND (? OR w.responder=? OR h.target=?) ORDER BY (h.state='pending') DESC,h.requested DESC,h.rowid DESC LIMIT 50`,c.id,+dispatch,u.id,u.id);
 const canTransfer=own && ['accepted','legacy'].includes(own.state) && c.verified===1 && !['Resolved','False / Needs Review'].includes(c.stage);
 const candidates=canTransfer?await all(db,'SELECT id,name,availability FROM responder_availability WHERE department=? AND id<>? AND '+eligible+
  ' AND NOT EXISTS(SELECT 1 FROM responder_work w WHERE w.report=? AND w.responder=responder_availability.id AND '+activeWork+') ORDER BY name',c.department,u.id,c.id):[];
 const roster=dispatch?await all(db,'SELECT id,name,duty,availability,changed FROM responder_availability WHERE department=? ORDER BY name,id',c.department):null;
 const teams=canTransfer||dispatch?await all(db,'SELECT id,name FROM teams WHERE department=? AND available=1 ORDER BY name',c.department):[];
 const assignments=dispatch?await all(db,`SELECT w.id,w.state,w.offered,w.accepted,w.rejected,w.rejection_reason,w.ended,w.outcome,w.completion_note,
  a.id AS person,w.team AS teamId,a.name AS responder,t.name AS team FROM responder_work w JOIN accounts a ON a.id=w.responder LEFT JOIN teams t ON t.id=w.team
  WHERE w.report=? ORDER BY w.rowid DESC`,c.id):[];
 return {own,handovers,candidates,teams,assignments,roster,canOffer:c.verified===1&&!['Resolved','False / Needs Review'].includes(c.stage),canTransfer:!!canTransfer};
}

async function decideAssignment(db,u,o){
 const id=str(o,'id'),decision=choice(o.decision,['accepted','rejected'],'decision'),reason=decision==='rejected'?str(o,'reason',3,500):null;
 const w=await one(db,'SELECT w.*,c.department,c.owner FROM responder_work w JOIN incident_cases c ON c.report_id=w.report WHERE w.id=? AND w.responder=?',id,u.id);
 demand(w&&w.department===u.department,404,'Assignment unavailable.');
 if((decision==='accepted'&&w.accepted!=null)||(decision==='rejected'&&w.rejected!=null))return reply({state:w.state});
 const t=now(),writes=[caseOpen(db,w.report),guard(db,"SELECT 1 FROM responder_work WHERE id=? AND responder=? AND state IN ('pending','legacy')",id,u.id)];
 if(decision==='accepted'){
  writes.push(eligibleRecipient(db,u.id,w.department,w.team),st(db,"UPDATE responder_work SET state='accepted',accepted=? WHERE id=?",t,id));
 }else{
  writes.push(st(db,"UPDATE responder_work SET state='rejected',rejected=?,ended=?,rejection_reason=? WHERE id=?",t,t,reason,id),
   clearPosition(db,w.report,u.id),st(db,"UPDATE incident_cases SET stage='Pending',changed=? WHERE report_id=? AND stage='Responders Dispatched' AND NOT EXISTS(SELECT 1 FROM responder_work WHERE report=? AND "+activeWork+")",t,w.report,w.report));
 }
 writes.push(history(db,u,w.report,'assignment',decision,t),audit(db,u,'assignment_'+decision,w.report,id),
  notice(db,w.assigned_by,w.report,'assignment','Responder '+decision+' the assignment.'),notice(db,w.owner,w.report,'assignment','Assignment decision: '+decision+'.'));
 await commit(db,writes);return reply({state:decision});
}

export async function requestHandover(db,u,c,o){
 demand(u.role==='responder',403,'The assigned responder must request a handover.');await need(db,u,'case_assigned');
 const source=str(o,'source'),target=str(o,'target'),team=str(o,'team',0)||null,reason=str(o,'reason',3,500);
 const w=await one(db,'SELECT * FROM responder_work WHERE id=? AND report=? AND responder=?',source,c.id,u.id);
 demand(w&&u.department===c.department,403,'Only the responsible responder can transfer their assignment.');
 demand(target!==u.id,400,'Choose a different receiving responder.');
 const id=uid(),t=now();
 await commit(db,[caseOpen(db,c.id),guard(db,"SELECT 1 FROM responder_work WHERE id=? AND state IN ('accepted','legacy') AND NOT EXISTS(SELECT 1 FROM work_handovers WHERE source=? AND state='pending')",source,source),
  eligibleRecipient(db,target,c.department,team),targetNotAssigned(db,c.id,target),
  st(db,"INSERT INTO work_handovers(id,source,target,target_team,requested_by,reason,requested,state) VALUES(?,?,?,?,?,?,?,'pending')",id,source,target,team,u.id,reason,t),
  history(db,u,c.id,'handover','Handover requested',t),audit(db,u,'handover_requested',c.id,id),
  notice(db,target,c.id,'handover','A HELPER handover awaits your decision in Responder duty.')]);
 return reply({id,state:'pending'},201);
}

async function decideHandover(db,u,o){
 const id=str(o,'id'),state=choice(o.decision,['accepted','rejected','cancelled'],'handover decision');
 const h=await one(db,`SELECT h.*,w.report,w.responder AS sender,c.department,c.owner FROM work_handovers h
  JOIN responder_work w ON w.id=h.source JOIN incident_cases c ON c.report_id=w.report WHERE h.id=?`,id);
 demand(h&&h.department===u.department&&(state==='cancelled'?h.sender:h.target)===u.id,404,'Handover unavailable.');
 if(h.state===state && h.decided_by===u.id)return reply({state});
 const note=state==='accepted'?null:str(o,'reason',3,500),t=now(),next=state==='accepted'?uid():null;
 const writes=[guard(db,"SELECT 1 FROM work_handovers WHERE id=? AND state='pending'",id)];
 if(next){
  writes.push(caseOpen(db,h.report),guard(db,"SELECT 1 FROM responder_work WHERE id=? AND state IN ('accepted','legacy')",h.source),
   eligibleRecipient(db,h.target,h.department,h.target_team),targetNotAssigned(db,h.report,h.target),
   st(db,"UPDATE responder_work SET state='transferred',ended=? WHERE id=?",t,h.source),clearPosition(db,h.report,h.sender),
   st(db,"INSERT INTO responder_work(id,report,responder,team,assigned_by,offered,state,accepted,origin) VALUES(?,?,?,?,?,?,'accepted',?,'handover')",next,h.report,h.target,h.target_team,h.requested_by,h.requested,t),
   dispatchLink(db,h.report,h.target,h.requested_by,h.target_team,t));
 }
 writes.push(st(db,'UPDATE work_handovers SET state=?,decided_by=?,decided=?,decision_note=?,successor=? WHERE id=?',state,u.id,t,note,next,id),
  history(db,u,h.report,'handover','Handover '+state,t),audit(db,u,'handover_'+state,h.report,id),
  notice(db,state==='cancelled'?h.target:h.sender,h.report,'handover','Handover '+state+'.'));
 if(next)writes.push(notice(db,h.owner,h.report,'handover','The receiving responder accepted the handover.'));
 await commit(db,writes);return reply({state});
}

async function completeWork(db,u,o){
 const id=str(o,'id'),outcome=choice(o.outcome,['assistance_provided','referred','unable_to_complete','other'],'outcome'),note=str(o,'note',3,1200);
 const w=await one(db,'SELECT w.*,c.department,c.owner FROM responder_work w JOIN incident_cases c ON c.report_id=w.report WHERE w.id=? AND w.responder=?',id,u.id);
 demand(w&&w.department===u.department,404,'Assignment unavailable.');
 if(w.state==='completed'){demand(w.outcome===outcome&&w.completion_note===note,409,'Completion is already recorded.');return reply({state:'completed'});}
 const t=now();
 await commit(db,[guard(db,"SELECT 1 FROM responder_work WHERE id=? AND accepted IS NOT NULL AND state IN ('accepted','released')",id),
  st(db,"UPDATE responder_work SET state='completed',ended=?,outcome=?,completion_note=?,completed_by=? WHERE id=?",t,outcome,note,u.id,id),
  st(db,"UPDATE work_handovers SET state='cancelled',decided=?,decided_by=?,decision_note='Source assignment completed' WHERE source=? AND state='pending'",t,u.id,id),
  clearPosition(db,w.report,u.id),history(db,u,w.report,'completion','Responder completed assignment: '+outcome,t),
  audit(db,u,'assignment_completed',w.report,id),notice(db,w.assigned_by,w.report,'assignment','Responder completion recorded.'),notice(db,w.owner,w.report,'assignment','Responder completion recorded.')]);
 return reply({state:'completed'});
}

export async function responderRoute(db,u,path,method,o){
 demand(u.role==='responder',403,'Responder access required.');await need(db,u,'case_assigned');
 if(path==='responder'&&method==='GET'){
  const duty=await one(db,'SELECT duty,availability,changed,changed_by FROM responder_availability WHERE id=?',u.id);
  const work=await all(db,`SELECT w.id,w.report,w.state,w.offered,w.accepted,w.rejected,w.ended,w.rejection_reason,w.outcome,w.completion_note,t.name AS team,
    CASE WHEN w.state IN ('legacy','pending','accepted') THEN r.title END AS title,
    CASE WHEN w.state IN ('legacy','pending','accepted') THEN c.stage END AS case_stage
   FROM responder_work w JOIN incident_cases c ON c.report_id=w.report JOIN reports r ON r.id=w.report LEFT JOIN teams t ON t.id=w.team
   WHERE w.responder=? AND c.department=? AND (w.state IN ('pending','accepted','legacy')
    OR (w.state='released' AND w.accepted IS NOT NULL)
    OR w.id IN (SELECT id FROM responder_work WHERE responder=? ORDER BY rowid DESC LIMIT 100))
   ORDER BY (w.state IN ('pending','accepted','legacy')) DESC,w.rowid DESC`,u.id,u.department,u.id);
  const handovers=await all(db,`SELECT h.id,h.reason,h.state,h.requested,h.decided,h.decision_note,(h.target=?) AS incoming,w.report,a.name AS sender,b.name AS recipient,t.name AS team FROM work_handovers h
   JOIN responder_work w ON w.id=h.source JOIN incident_cases c ON c.report_id=w.report JOIN accounts a ON a.id=h.requested_by JOIN accounts b ON b.id=h.target LEFT JOIN teams t ON t.id=h.target_team
   WHERE (h.target=? OR h.requested_by=?) AND c.department=? AND (h.state='pending' OR h.id IN
    (SELECT id FROM work_handovers WHERE target=? OR requested_by=? ORDER BY rowid DESC LIMIT 100))
   ORDER BY (h.state='pending') DESC,h.rowid DESC`,u.id,u.id,u.id,u.department,u.id,u.id);
  return reply({duty,work,handovers});
 }
 demand(method==='POST',405,'Use POST.');
 if(path==='responder/duty'){
  const status=choice(o.status,['available','unavailable','off_duty','busy'],'duty status'),t=now();
  await db.batch([st(db,'INSERT INTO responder_duty(responder,status,changed_by,changed) VALUES(?,?,?,?) ON CONFLICT(responder) DO UPDATE SET status=excluded.status,changed_by=excluded.changed_by,changed=excluded.changed',u.id,status,u.id,t),audit(db,u,'duty_change',u.id,status)]);return reply({status});
 }
 if(path==='responder/decision')return decideAssignment(db,u,o);
 if(path==='responder/handover')return decideHandover(db,u,o);
 if(path==='responder/complete')return completeWork(db,u,o);
 throw new Problem(404,'Responder operation unavailable.');
}

export async function performanceReport(db,u,params){
 await need(db,u,'analytics');
 const scope=central(u)?'1=1':'c.department=?',scopeArgs=central(u)?[]:[u.department];
 const clauses=[scope],args=[...scopeArgs];
 for(const [key,col] of [['responder','w.responder'],['team','w.team']]){
  if(params.get(key)){clauses.push(col+'=?');args.push(params.get(key));}
 }
 let start;
 for(const [key,op] of [['since','>='],['before','<']]){
  if(!params.has(key))continue;
  const n=Number(params.get(key));demand(params.get(key)!==''&&Number.isSafeInteger(n),400,'Invalid reporting period.');
  if(key==='since')start=n;else demand(start==null||n>start,400,'Through date precedes From date.');
  clauses.push('w.offered'+op+'?');args.push(n);
 }
 const base=' FROM responder_work w JOIN incident_cases c ON c.report_id=w.report ';
 const names=' JOIN accounts a ON a.id=w.responder LEFT JOIN teams t ON t.id=w.team ';
 const counts=`count(*) AS total,sum(w.state='pending') AS pending,sum(w.accepted IS NOT NULL) AS accepted,
  sum(w.rejected IS NOT NULL) AS rejected,sum(w.state='completed') AS completed,
  sum(w.origin='legacy') AS legacy,
  sum(w.state='released') AS released,sum(w.state='transferred') AS transferred,
  sum(coalesce(h.requests,0)) AS handovers,sum(coalesce(h.accepts,0)) AS handovers_accepted,
  sum(coalesce(h.rejects,0)) AS handovers_rejected,sum(coalesce(h.cancels,0)) AS handovers_cancelled,
  count(w.first_update) AS update_samples,avg(w.first_update-w.accepted) AS mean_update_ms,
  count(CASE WHEN w.state='completed' THEN w.accepted END) AS completion_samples,
  avg(CASE WHEN w.state='completed' THEN w.ended-w.accepted END) AS mean_completion_ms`;
 const handovers=` LEFT JOIN (SELECT source,count(*) AS requests,sum(state='accepted') AS accepts,
  sum(state='rejected') AS rejects,sum(state='cancelled') AS cancels FROM work_handovers GROUP BY source) h ON h.source=w.id `;
 const groups=(id,name)=>all(db,'SELECT '+id+' AS id,'+name+' AS name,'+counts+base+names+handovers+
  ' WHERE '+clauses.join(' AND ')+' GROUP BY '+id+' ORDER BY name,'+id,...args);
 const [responders,teams,people,teamChoices]=await Promise.all([
  groups('w.responder','a.name'),groups('w.team',"coalesce(t.name,'Individual assignment')"),
  all(db,'SELECT DISTINCT a.id,a.name'+base+names+' WHERE '+scope+' ORDER BY a.name,a.id',...scopeArgs),
  all(db,'SELECT DISTINCT t.id,t.name'+base+names+' WHERE '+scope+' AND w.team IS NOT NULL ORDER BY t.name,t.id',...scopeArgs)
 ]);
 return reply({responders,teams,people,teamChoices});
}
