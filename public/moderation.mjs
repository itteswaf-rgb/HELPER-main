import {$,api,esc,a,panel,field,select,form,bind,toast,empty,date,click} from './ui.mjs';
import {complaintQueue} from './complaints.mjs';
// Extra Agency controls sections. The server checks every permission again.
export async function moderation(has,refresh){
 const view=$('#view'),add=html=>view.insertAdjacentHTML('beforeend',html);
 if(has('personnel')){
  add(panel('Find an account',form('people-search',field('Name, email or phone','q','search')+select('Status','status',[['','Any status'],'pending','active','suspended','banned','inactive','rejected'],''),'Search')+'<div id="people-results" aria-live="polite"></div>'));
  bind('people-search',async o=>{const rows=await api('staff/people?'+new URLSearchParams(o));$('#people-results').innerHTML=rows.length?rows.map(p=>'<div class="item"><strong>'+esc(p.name)+'</strong> · '+esc(p.status)+' · '+esc(p.role)+'<br><small>'+esc(p.email)+' · '+esc(p.phone)+'</small></div>').join('')+(rows.length===100?empty('First 100 matches. Narrow the search.'):''):empty('No matching accounts.');});
 }
 if(has('verify_case')){
  const [reviews,feedback]=await Promise.all([api('staff/reviews'),api('staff/feedback')]);
  add(panel('Human review requests',reviews.length?reviews.map(r=>'<div class="item">'+a('case/'+r.id,r.title)+' · '+esc(r.stage)+'<p>'+esc(r.body)+'</p><small>'+esc(date(r.created))+'</small></div>').join(''):empty('No open requests.'))+
  panel('Feedback and scam reports',feedback.length?feedback.map((f,i)=>'<div class="item"><span class="tag">'+esc(f.target)+' · '+f.rating+'/5</span><p>'+esc(f.body)+'</p><small>'+esc(f.author)+' · '+esc(date(f.created))+' · '+esc(f.status||'awaiting review')+'</small><p>'+a('case/'+f.report,'Open case')+'</p><details><summary>Review</summary>'+form('fb-'+i,select('Decision','decision',['upheld','dismissed'])+field('Review reason','note','text','','required minlength="3"'),'Save decision')+'</details></div>').join(''):empty('No feedback yet.')));
  feedback.forEach((f,i)=>bind('fb-'+i,async o=>{await api('staff/feedback',{...o,id:f.id});toast('Decision saved.');await refresh();}));
  await complaintQueue(view);
 }
 if(has('announce')){const rows=await api('staff/announcements');add(panel('Announcement history',rows.length?rows.map(n=>'<div class="item"><span class="tag">'+esc(n.kind)+'</span><p>'+esc(n.body)+'</p><small>'+esc(n.area)+' · '+esc(n.author)+' · '+esc(date(n.created))+'</small></div>').join(''):empty('No announcements sent.')));}
 if(has('config')){
  add(panel('System status','<div id="system" aria-live="polite"></div><button type="button" id="system-refresh">Refresh status</button>'));
  const load=async()=>{const s=await api('staff/system');$('#system').innerHTML='<p>Database query '+s.queryMs+' ms'+(s.uptimeSeconds!=null?' · server up '+Math.floor(s.uptimeSeconds/60)+' min':'')+(s.memoryBytes?' · memory '+Math.round(s.memoryBytes/1048576)+' MB':'')+'</p><p>Last maintenance: '+(s.lastMaintenance?esc(date(s.lastMaintenance)):'not run')+' · case alerts waiting: '+s.pendingCaseJobs+'</p>'+(s.delivery.length?s.delivery.map(d=>'<p>'+esc(d.channel)+' · '+esc(d.state)+' · '+d.total+'</p>').join(''):empty('Delivery queue is empty.'))+Object.entries(s.adapters).map(([k,v])=>'<p><strong>'+esc(k)+'</strong>: '+esc(v)+'</p>').join('');};
  click('system-refresh',load);await load();
 }
}
