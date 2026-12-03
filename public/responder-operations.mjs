import {$,a,api,bind,click,date,empty,esc,field,form,panel,select,show,state,title,toast} from './ui.mjs';

const dutyChoices=[['available','Available'],['busy','Busy'],['unavailable','Unavailable'],['off_duty','Off duty']];
const outcomes=[['assistance_provided','Assistance provided'],['referred','Referred'],['unable_to_complete','Unable to complete'],['other','Other']];
export const label=value=>value==='legacy'?'Existing assignment · decision unrecorded':String(value||'').replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
export function confidenceText(score){
 return typeof score==='number'&&Number.isFinite(score)&&score>=0&&score<=1
  ?'Model confidence '+new Intl.NumberFormat('en',{style:'percent',maximumFractionDigits:1}).format(score)+' (uncalibrated)'
  :'No confidence score available';
}
const stamped=(event,t)=>t==null?'':'<p>'+esc(event)+' · '+esc(date(t))+'</p>';
const reasonField=field('Reason','reason','text','','required minlength="3" maxlength="500"');

function operationForm(id,submit){
 bind(id,async (values,el)=>{
  const button=el.querySelector('[type=submit]'),original=button.textContent;
  el.setAttribute('aria-busy','true');button.textContent='Saving…';
  try{await submit(values);}finally{el.removeAttribute('aria-busy');button.textContent=original;}
 });
}
function workCard(w){
 const open=['legacy','pending','accepted'].includes(w.state);
 let html='<h3>'+esc(w.title||w.report)+'</h3><p>'+esc(label(w.state))+' · '+esc(w.team||'Individual assignment')+'</p>'+
  stamped('Assigned',w.offered)+stamped('Accepted',w.accepted)+stamped('Rejected',w.rejected)+
  (w.rejection_reason?'<p>'+esc(w.rejection_reason)+'</p>':'');
 if(open)html+=a('case/'+w.report,'Open case');
 if(['pending','legacy'].includes(w.state)&&!['Resolved','False / Needs Review'].includes(w.case_stage))html+=form('accept-'+w.id,'','Accept assignment')+
  '<details><summary>Reject assignment</summary>'+form('reject-'+w.id,reasonField,'Confirm rejection')+'</details>';
 if(w.state==='accepted'||(w.state==='released'&&w.accepted!=null))html+='<details><summary>Record completion</summary>'+
  form('complete-'+w.id,select('Outcome','outcome',outcomes)+field('Completion notes','note','text','','required minlength="3" maxlength="1200"'),'Save completion')+'</details>';
 if(w.outcome)html+=stamped(label(w.outcome),w.ended)+'<p>'+esc(w.completion_note)+'</p>';
 return '<article class="item">'+html+'</article>';
}
function transferCard(h,actions){
 let html='<strong>'+esc(h.sender)+' → '+esc(h.recipient)+'</strong><p>'+esc(label(h.state))+' · '+esc(h.team||'Individual assignment')+'</p>'+
  '<p>'+esc(h.reason)+'</p>'+stamped('Requested',h.requested)+stamped('Decision',h.decided)+(h.decision_note?'<p>'+esc(h.decision_note)+'</p>':'');
 if(actions&&h.state==='pending'){
  if(h.incoming)html+=form('receive-'+h.id,'','Accept handover')+'<details><summary>Reject handover</summary>'+form('decline-'+h.id,reasonField,'Confirm rejection')+'</details>';
  else html+='<details><summary>Cancel handover</summary>'+form('cancel-'+h.id,reasonField,'Confirm cancellation')+'</details>';
 }
 return '<article class="item">'+html+'</article>';
}
export async function responderDesk(){
 const epoch=state.epoch;
 show(title('Responder duty')+'<p role="status">Loading duty and assignments…</p>');
 let snapshot;
 try{snapshot=await api('responder');}catch(e){
  if(epoch!==state.epoch)return;
  if(e.status===401||e.status===403)throw e;
  show(title('Responder duty')+'<p role="alert">'+esc(e.message)+'</p><button id="refresh-work">Retry loading assignments</button>');
  click('refresh-work',responderDesk);return;
 }
 if(epoch!==state.epoch)return;
 const {duty,work,handovers}=snapshot;
 show(title('Responder duty','Manage your availability and work assigned through HELPER.')+'<button id="refresh-work">Refresh duty and assignments</button>'+ 
  panel('Duty status','<p>Declared duty · <strong>'+esc(label(duty.duty))+'</strong></p><p>Availability for dispatch · '+esc(label(duty.availability))+'</p>'+
   stamped('Last duty change',duty.changed)+form('duty',select('New duty status','status',dutyChoices,duty.duty),'Save duty status'))+
  panel('Handovers',handovers.map(h=>transferCard(h,true)).join('')||empty('No handovers.'))+
  panel('My assignments',work.map(workCard).join('')||empty('No assignments.')));
 click('refresh-work',responderDesk);
 function action(id,path,defaults,message){
  operationForm(id,async values=>{await api('responder/'+path,{...defaults,...values});if(epoch===state.epoch){toast(message);await responderDesk();}});
 }
 action('duty','duty',{},'Duty status saved.');
 for(const {id} of work){
  action('accept-'+id,'decision',{id,decision:'accepted'},'Assignment accepted.');
  action('reject-'+id,'decision',{id,decision:'rejected'},'Assignment rejected.');
  action('complete-'+id,'complete',{id},'Completion recorded.');
 }
 for(const {id} of handovers){
  for(const [prefix,decision] of [['receive','accepted'],['decline','rejected'],['cancel','cancelled']])
   action(prefix+'-'+id,'handover',{id,decision},'Handover '+decision+'.');
 }
}
export function paintCaseWork(el,info,base,refresh){
 if(!info){el.replaceChildren();return;}
 let html=info.own?'<p>Your assignment · '+esc(label(info.own.state))+'</p>'+a('responder','Manage my assignment'):'';
 if(info.roster){
  const roster=info.roster.map(p=>'<p>'+esc(p.name)+' · '+esc(label(p.availability))+
   (p.duty!==p.availability?' (declared '+esc(label(p.duty))+')':'')+(p.changed?' · '+esc(date(p.changed)):'')+'</p>').join('');
  const assigned=new Set(info.assignments.filter(w=>['pending','legacy','accepted'].includes(w.state)).map(w=>w.person));
  const eligible=info.roster.filter(p=>!assigned.has(p.id)&&['available','unreported'].includes(p.availability));
  html+=panel('Responder availability',roster||empty('No responders in this department.'));
  html+=!info.canOffer?empty('Dispatch opens on verified, open cases.'):eligible.length?form('dispatch',select('Responder','responder',eligible.map(p=>[p.id,p.name+' · '+label(p.availability)]))+
   select('Team','team',[['','Individual assignment'],...info.teams.map(t=>[t.id,t.name])]),'Assign responder'):empty('No responders are eligible for a new assignment.');
 }
 for(const w of info.assignments){
  html+='<article class="item"><strong>'+esc(w.responder)+'</strong><p>'+esc(label(w.state))+' · '+esc(w.team||'Individual assignment')+'</p>'+
  stamped('Assigned',w.offered)+stamped('Accepted',w.accepted)+stamped('Rejected',w.rejected)+(w.rejection_reason?'<p>'+esc(w.rejection_reason)+'</p>':'')+
  (w.outcome?stamped(label(w.outcome),w.ended)+'<p>'+esc(w.completion_note)+'</p>':'');
  if(info.canOffer&&['pending','legacy','accepted'].includes(w.state))html+='<details><summary>Change assigned team</summary>'+
   form('team-'+w.id,select('Assigned team','team',[['','Individual assignment'],...info.teams.map(t=>[t.id,t.name])],w.teamId||''),'Save assigned team')+'</details>';
  html+='</article>';
 }
 if(info.handovers.length)html+='<h3>Handover history</h3>'+info.handovers.map(h=>transferCard(h,false)).join('');
 if(info.canTransfer&&!info.handovers.some(h=>h.source===info.own.id&&h.state==='pending')){
  html+=info.candidates.length?form('handover','<h3>Request handover</h3><p>You retain responsibility until the receiving responder accepts.</p>'+
   select('Receiving responder','target',info.candidates.map(p=>[p.id,p.name+' · '+label(p.availability)]))+
   select('Receiving team','team',[['','Individual assignment'],...info.teams.map(t=>[t.id,t.name])])+reasonField,'Request handover'):
   empty('No eligible receiving responder in this department.');
 }
 el.innerHTML=html?panel('Assignment coordination',html):'';
 for(const w of info.assignments)operationForm('team-'+w.id,async values=>{
  await api(base+'/assign',{...values,responder:w.person,assignmentId:w.id});toast('Assigned team updated.');await refresh();
 });
 operationForm('dispatch',async values=>{await api(base+'/assign',values);toast('Assignment saved.');await refresh();});
 operationForm('handover',async values=>{await api(base+'/handover',{...values,source:info.own.id});toast('Handover requested.');await refresh();});
}
