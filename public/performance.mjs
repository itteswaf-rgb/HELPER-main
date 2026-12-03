import {$,api,bind,click,empty,esc,field,form,panel,select,startOfDhakaDay} from './ui.mjs';

function duration(ms,n){
 if(!n||ms==null)return 'No recorded intervals';
 return (ms<60000?Math.round(ms/1000)+' sec':(ms/60000).toFixed(1)+' min')+' ('+n+' recorded)';
}
function group(heading,rows){
 return '<h3>'+esc(heading)+'</h3>'+ (rows.map(r=>'<details class="item"><summary>'+esc(r.name)+' · '+r.total+' assignments</summary>'+
  '<p>Pending '+r.pending+' · Accepted '+r.accepted+' · Rejected '+r.rejected+' · Completed '+r.completed+'</p>'+
  '<p>Transferred '+r.transferred+' · Released '+r.released+' · Migrated assignments '+r.legacy+'</p>'+
  '<p>Handovers requested '+r.handovers+' · Pending '+(r.handovers-r.handovers_accepted-r.handovers_rejected-r.handovers_cancelled)+
  ' · Accepted '+r.handovers_accepted+' · Rejected '+r.handovers_rejected+' · Cancelled '+r.handovers_cancelled+'</p>'+
  '<p>Mean time to first update · '+duration(r.mean_update_ms,r.update_samples)+'</p>'+
  '<p>Mean time to recorded completion · '+duration(r.mean_completion_ms,r.completion_samples)+'</p></details>').join('')||empty('No matching assignments.'));
}
export async function loadPerformance(){
 const el=$('#performance');
 if(!el)return;
 el.innerHTML=panel('Responder and team performance','<p role="status">Loading assignment counts…</p>');
 let initial;
 try{initial=await api('staff/performance');}catch(e){
  el.innerHTML=panel('Responder and team performance','<p role="alert">'+esc(e.message)+'</p><button id="retry-performance">Retry report</button>');
  if(el.isConnected)click('retry-performance',loadPerformance);
  return;
 }
 if(!el.isConnected)return;
 const options=rows=>rows.map(r=>[r.id,r.name]);
 el.innerHTML=panel('Responder and team performance',empty('Activity recorded by HELPER accounts. Times describe activity in this application.')+
  form('performance-filter',field('From date (Dhaka)','from','date')+field('Through date (Dhaka)','through','date')+
   select('Responder','responder',[['','All responders'],...options(initial.people)])+
   select('Team','team',[['','All teams'],...options(initial.teamChoices)]),'Filter performance')+
  '<div id="performance-results" aria-live="polite"></div><details><summary>How these metrics are calculated</summary>'+
  '<p>Dates select assignments by offer time, including the full through date in Dhaka. Each offer counts once, including a new assignment when a handover is accepted. Each assignment is grouped under its latest recorded team. Individuals and teams are two views of the same work.</p>'+
  '<p>Pending counts open offers. Accepted and rejected count recorded decisions. Completed counts submitted outcomes. Accepted work can later be completed, transferred or released when a case closes. Migrated assignments retain their recorded dates and can have an unknown decision.</p>'+
  '<p>Handovers count requests against the sending assignment and its team. Each mean starts at explicit acceptance and ends at the first case update or status posted by that responder, or at their recorded completion. Each mean shows its own sample size.</p></details>');
 const results=el.querySelector('#performance-results');
 const render=data=>{results.innerHTML=group('By responder',data.responders)+group('By team',data.teams);};
 render(initial);
 bind('performance-filter',async values=>{
  const q=new URLSearchParams();
  if(values.from&&values.through&&values.through<values.from)throw Error('Choose a through date on or after the from date.');
  if(values.from)q.set('since',startOfDhakaDay(values.from));
  if(values.through)q.set('before',startOfDhakaDay(values.through,1));
  for(const key of ['responder','team'])if(values[key])q.set(key,values[key]);
  results.innerHTML='<p role="status">Loading assignment counts…</p>';
  try{render(await api('staff/performance?'+q));}catch(e){results.replaceChildren();throw e;}
 });
}
