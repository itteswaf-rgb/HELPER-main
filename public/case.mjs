import {$,state,tr,api,show,esc,a,title,panel,field,select,area,form,bind,click,toast,navTo,stages,geo,empty,date,deviceLocationAllowed} from './ui.mjs';
import {paintCaseWork,confidenceText} from './responder-operations.mjs';
import {caseRoutes,validMapPoint} from './case-routes.mjs';
import {drawMap} from './citizen.mjs';
export async function detail(id){
 const base='cases/'+encodeURIComponent(id);let data=await api(base),c=data.item;
 show(title(c.title,c.category+' · '+c.area)+'<div class="row"><span class="tag" id="stage"></span><span class="tag" id="verification" hidden>Verified</span><small>'+esc(id)+'</small></div><div id="facts" class="panel"></div><div id="mapzone"></div><div id="ops"></div><div id="case-work"></div><div id="timeline"></div><div id="chat"></div>');const facts=$('#facts'),ops=$('#ops'),chat=$('#chat'),timeline=$('#timeline'),mzone=$('#mapzone');let lastMap='',lastWork,watcher;
 function stopWatch(){if(watcher!=null){navigator.geolocation.clearWatch(watcher);watcher=null;}}
 function paintMap(failed=false){
  const responders=failed?[]:data.responders||[];
  const routes=failed?[]:caseRoutes(data);
  const key=JSON.stringify([failed,c.lat,c.lon,c.stage,responders,routes,data.staff]);
  if(lastMap===key)return;
  lastMap=key;
  if(state.map){state.map.remove();state.map=null;}
  const pins=!failed&&(validMapPoint(c)||responders.some(validMapPoint));
  const legend=failed?'Case map update unavailable. Responder positions and route estimates will return after a successful refresh.':
   routes.length?'Dashed lines show straight-line route estimates between shared responder positions and the reported incident location. Road directions and travel times are unavailable.':
   'Route estimate unavailable. A distinct, recent shared responder position and an incident pin are required.';
  mzone.innerHTML=(data.staff||failed?'<p role="status">'+esc(legend)+'</p>':'')+
   (pins?'<div class="map" id="detail-map" aria-label="Case map"></div><p id="case-tile-error" role="status" hidden>Base map tiles unavailable. Available pins and route estimates are still shown.</p>':'')+
   responders.map(r=>'<p>'+esc(r.name)+' · '+(r.stale?'Location outdated':validMapPoint(r)&&r.seen?'Shared position · '+esc(date(r.seen)):'Location unavailable')+'</p>').join('');
  if(pins)drawMap($('#detail-map'),[c],responders,{routes,onTileError:()=>{const note=mzone.querySelector('#case-tile-error');if(note)note.hidden=false;}});
 }
 function paint(){
  const previousStage=c.stage;
  c=data.item;
  $('#stage').textContent=c.stage;
  $('#verification').hidden=c.verified!==1;
  const stageInput=ops.querySelector('#status [name=stage]');
  if(stageInput && c.stage!==previousStage)stageInput.value=c.stage;
  facts.innerHTML='<h2>Incident details</h2><p>'+esc(c.details||c.title)+'</p><p>'+esc(c.landmark||c.area)+' · '+esc(c.severity)+' priority</p><small>'+esc(date(c.created))+'</small>'+(c.affected!=null?'<p>People affected: '+esc(c.affected)+'</p>':'')+(data.reporter?'<p>Private reporter contact · '+esc(data.reporter.name)+' · '+esc(data.reporter.phone)+'</p>':'')+(data.media?.length?'<h3>Private evidence</h3>'+data.media.map(f=>'<p><a href="/api/v2/evidence/'+esc(f.id)+'">Download '+esc(f.mime)+' ('+Math.ceil(f.size/1024)+' KB)</a></p>').join(''):'');
 if(data.classification){const k=data.classification;facts.innerHTML+= '<h3>Category suggestion at submission</h3><p>'+esc(k.suggested)+' · '+esc(confidenceText(k.score))+'</p><small>'+esc(k.model)+(k.version?' · '+esc(k.version):'')+'</small>'+(k.review_requested?'<p>Low score flagged for human review at submission.</p>':'');}
 const work=JSON.stringify(data.operations);if(work!==lastWork){lastWork=work;paintCaseWork($('#case-work'),data.operations,base,reload);}
 paintMap();
 timeline.innerHTML=data.history?panel('Case history',data.history.map(h=>'<div class="item"><strong>'+esc(h.kind)+'</strong><p>'+esc(h.body)+'</p><small>'+esc(date(h.created))+'</small></div>').join('')):'';
 }
 paint();const permits=state.user.permissions||[];let staffForms=data.recommended?.cases?panel('Dispatch reference','Review available '+esc(c.department)+' teams. '+data.recommended.cases+' resolved cases in this category used '+data.recommended.responders+' distinct responders across those cases.') : '';
 if(data.staff){staffForms+=form('status',select('Case status','stage',stages,c.stage),'Update status');if(permits.includes('verify_case'))staffForms+=form('decision',select('Review outcome','result',['valid','needs review','false']),'Save review decision');}
 ops.innerHTML=(data.canMessage?form('update',select('Update type','kind',['update','worsening','injuries','false alarm','help arrived','human review'])+area('Additional information','body',2),'Post update')+form('upload','<label>Private image or video (up to 8 MB)<input name="evidence" type="file" accept="image/jpeg,image/png,video/mp4,video/webm" required></label>','Attach evidence'):'')+staffForms+((data.responders||[]).some(x=>x.responder===state.user.id)?'<button id="locate" '+(!deviceLocationAllowed()?'disabled':'')+'>'+tr('Share responder position','সাড়াদানকারীর অবস্থান শেয়ার করুন')+'</button> <button id="stop-position">'+tr('Clear responder position','সাড়াদানকারীর অবস্থান মুছুন')+'</button>':'')+(data.owner?'<div class="row"><button id="share" '+(!deviceLocationAllowed()?'disabled':'')+'>'+tr('Share location with trusted contacts','বিশ্বস্ত পরিচিতদের সাথে অবস্থান শেয়ার করুন')+'</button><button id="stop-share">'+tr('Stop sharing','শেয়ার বন্ধ করুন')+'</button></div>':'')+form('feedback',select('Feedback about','target',data.owner?['responders','scam']:['reporter','scam'])+select('Rating','rating',['5','4','3','2','1'])+area('Feedback','body',3),'Submit feedback');
 async function reload(){let v;try{v=await api(base);}catch(e){if([403,404].includes(e.status)&&facts.isConnected){stopWatch();state.refresh=null;show(title('Case unavailable')+a('home','Return to overview'));return;}if(facts.isConnected)paintMap(true);throw e;}if(!facts.isConnected)return;if(!v.responders?.some(r=>r.responder===state.user.id)||['Resolved','False / Needs Review'].includes(v.item.stage)){stopWatch();const button=ops.querySelector('#locate');if(button)button.hidden=true;}if(data.staff&&!v.staff){await detail(id);return;}data=v;paint();if(data.canMessage)await messages();}
 for(const [fid,action] of [['update','update'],['status','status'],['decision','verify'],['feedback','feedback']])bind(fid,async(o,f)=>{if(o.rating)o.rating=Number(o.rating);await api(base+'/'+action,o);f.reset();toast('Saved.');await reload();});
 bind('upload',async(o,f)=>{const file=f.elements.evidence.files[0];if(file.size>8388608)throw Error('Choose a file under 8 MB.');await api(base+'/evidence',{}, {headers:{'Content-Type':file.type},body:file});f.reset();toast('Evidence attached.');await reload();});
 click('locate',async()=>{
  const point=await geo();if(!facts.isConnected)return;
  await api(base+'/position',point);if(!facts.isConnected)return;
  if(state.user.preferences.location==='always'&&watcher==null){
   watcher=navigator.geolocation.watchPosition(p=>{
    if(document.hidden||!facts.isConnected||!deviceLocationAllowed())return;
    api(base+'/position',{lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy,foreground:true})
     .then(reload).catch(e=>{if([401,403,404,409].includes(e.status))stopWatch();toast(e.message);});
   },()=>{stopWatch();toast('GPS unavailable.');},{maximumAge:0,enableHighAccuracy:false});
   window.addEventListener('hashchange',stopWatch,{once:true});
  }
  toast(tr('Position shared for this case.','এই ঘটনার জন্য অবস্থান শেয়ার করা হয়েছে।'));await reload();
 });
 click('stop-position',async()=>{stopWatch();await api(base+'/position',{lat:null,lon:null});await reload();});
 click('share',async()=>{
  if(!confirm(tr('Share your current position with your verified trusted contacts for 15 minutes?','যাচাইকৃত বিশ্বস্ত পরিচিতদের সাথে ১৫ মিনিটের জন্য বর্তমান অবস্থান শেয়ার করবেন?')))return;
  const point=await geo();if(!facts.isConnected)return;
  await api('sharing/'+id,point);toast(tr('Location shared for 15 minutes.','১৫ মিনিটের জন্য অবস্থান শেয়ার করা হয়েছে।'));
 });
 click('stop-share',async()=>{await api('sharing/'+id,{stop:true});toast(tr('Location sharing stopped.','অবস্থান শেয়ার বন্ধ হয়েছে।'));});
 async function messages(){const msgs=await api(base+'/messages');const el=$('#message-list');if(!el||!chat.isConnected)return;const sig=msgs.map(x=>x.id+':'+(x.sender||'')).join(',');if(el.dataset.ids===sig)return;el.dataset.ids=sig;el.innerHTML=msgs.length?msgs.slice().reverse().map(m=>{
  const reportLink=m.sender!==state.user.id&&/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/.test(m.sender||'')
   ?'<p><a href="#complaints/'+esc(m.sender)+'">'+esc(tr('Report this account','এই অ্যাকাউন্ট সম্পর্কে রিপোর্ট করুন'))+'</a></p>':'';
  return '<article class="msg"><strong>'+esc(m.name)+'</strong> · '+esc(m.role)+'<p>'+esc(m.body)+'</p><small>'+esc(date(m.created))+'</small>'+reportLink+'</article>';
 }).join(''):empty('No messages yet.');}
 if(data.canMessage){chat.innerHTML=panel('Case conversation','<div id="message-list" aria-live="polite"></div>'+form('message',area('Message the case participants','body',1),'Send message'));bind('message',async(o,f)=>{await api(base+'/messages',o);f.reset();await messages();});await messages();}state.refresh=reload;
}
