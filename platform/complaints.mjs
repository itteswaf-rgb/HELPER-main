import {Problem, all, audit, central, choice, demand, need, now, reply, run, st, str, throttle, uid} from './core.mjs';

const reasons=['suspected_scam','impersonation','harassment','other'];
const reference=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/;

export async function accountComplaints(db,req,u,input){
 if(req.method==='GET'){
  return reply(await all(db,`SELECT id,reason,created,status,reviewed FROM account_complaints
   WHERE reporter=? ORDER BY created DESC,id LIMIT 100`,u.id));
 }
 await throttle(db,req,'account-complaint:'+u.id,15);
 const subject=str(input,'reference',36,36).toLowerCase();
 demand(reference.test(subject),400,'Enter a valid account reference.');
 const reason=choice(input.reason,reasons,'reason'),details=str(input,'details',0,1600);
 const id=uid(),t=now();
 try {
  const result=await run(db,`INSERT INTO account_complaints(id,reporter,subject,department,reason,details,created)
   SELECT ?,?,id,department,?,?,? FROM accounts WHERE id=? AND id<>? AND status<>'deleted'`,
   id,u.id,reason,details,t,subject,u.id);
  demand(result.meta.changes,404,'This account cannot be reported.');
 } catch(error){
  const message=String(error)+' '+String(error.cause);
  if(message.includes('HELPER_COMPLAINT_LIMIT'))throw new Problem(429,'You can submit five reports per hour.');
  if(message.includes('UNIQUE constraint failed: account_complaints.reporter, account_complaints.subject'))
   throw new Problem(409,'You already have an open report for this account.');
  throw error;
 }
 return reply({id,status:'pending'},201);
}

export async function reviewComplaints(db,req,u,input){
 await need(db,u,'verify_case');
 const scope=` FROM account_complaints c JOIN accounts a ON a.id=c.subject
   WHERE (? OR (a.department=? AND c.department=a.department AND a.role IN ('citizen','responder')))
   AND c.reporter<>? AND c.subject<>?`;
 const scoped=[+central(u),u.department,u.id,u.id];
 if(req.method==='GET'){
  return reply(await all(db,`SELECT c.id,c.subject,a.name AS subject_name,c.reason,c.details,c.created,
    c.status,c.reviewer,c.reviewed,c.review_note`+scope+`
    ORDER BY (c.status='pending') DESC,c.created DESC,c.id LIMIT 100`,...scoped));
 }
 const id=str(input,'id',36,36);
 const decision=choice(input.decision,['dismissed','concern_recorded'],'outcome');
 const note=str(input,'note',3,1600),t=now();
 const available=scope+' AND c.id=?';
 const [logged,rejected,updated]=await db.batch([
  st(db,`INSERT INTO audit(actor,action,target,note,created)
    SELECT ?,'account_complaint_review',c.id,?,?`+available+" AND c.status='pending'",u.id,decision,t,...scoped,id),
  st(db,`INSERT INTO audit(actor,action,target,note,created)
    SELECT ?,'account_complaint_review_rejected',c.id,'already reviewed',?`+available+" AND c.status<>'pending'",u.id,t,...scoped,id),
  st(db,`UPDATE account_complaints SET status=?,reviewer=?,reviewed=?,review_note=? WHERE id IN
    (SELECT c.id`+available+" AND c.status='pending')",decision,u.id,t,note,...scoped,id)
 ]);
 demand(!rejected.meta.changes,409,'This report has already been reviewed.');
 if(!logged.meta.changes){
  await audit(db,u,'access_denied','staff/complaints','404').run();
  throw new Problem(404,'Report unavailable.');
 }
 demand(updated.meta.changes,409,'This report has already been reviewed.');
 return reply({status:decision});
}
