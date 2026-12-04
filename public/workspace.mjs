import {$,state,tr,api,esc,a,title,show,toast,field,form,bind,cats,area,select,navTo,panel} from './ui.mjs';
import {responderDesk,confidenceText} from './responder-operations.mjs';
import {authscreen} from './signin.mjs';
import {home,report,listing,alerts} from './citizen.mjs';
import {detail} from './case.mjs';
import {settings} from './settings.mjs';
import {complaintsPage} from './complaints.mjs';
import {staff} from './staff.mjs';
import {services} from './services.mjs';
import {essentialAlert,notificationBatch} from './notification-policy.mjs';
let timer,source,busy=false,lastNotice=null,lastOrdinary=-Infinity,pending=[];
function chrome(route){
 const u=state.user,theme=u?.preferences.theme||'system';
 document.documentElement.lang=u?.preferences.lang||'en';
 document.documentElement.dataset.theme=theme==='system'?(matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'):theme;
 const items=u?[['home',tr('Overview','সারসংক্ষেপ')],['report',tr('Report incident','ঘটনা জানান')],['mine',tr('My reports','আমার রিপোর্ট')],['nearby',tr('Nearby map','নিকটবর্তী মানচিত্র')],['alerts',tr('Notifications','বিজ্ঞপ্তি')],['services',tr('Nearby services','নিকটবর্তী সেবা')],['assistant','Reporting assistant'],['settings',tr('Settings','সেটিংস')],...(u.role!=='citizen'?[['desk','Authority desk']]:[]),...(u.role==='responder'&&u.permissions?.includes('case_assigned')?[['responder','Responder duty']]:[]),...(u.permissions?.length&&u.role!=='responder'?[['staff','Agency controls']]:[]),['logout','Sign out']]:[['signin','Sign in'],['register','Register'],['forgot','Reset password']];
 $('#nav').innerHTML=items.map(([id,label])=>'<a href="#'+id+'" '+(id===route?'aria-current="page"':'')+'>'+esc(label)+'</a>').join('');
}
async function assistant(){
 show(title('Reporting assistant')+form('guide',area('What is happening?','details',12),'Continue'));
 bind('guide',async draft=>{
  const suggestion=await api('assistant',draft);
  show(title('Where is it happening?')+form('where',field('Neighbourhood','area','text',state.user.preferences.area||'','required')+field('Public landmark','landmark','text','','required'),'Continue'));
  bind('where',async location=>{
   show(title('Review your incident')+form('send',field('Short title','title','text','','required minlength="4"')+select('Confirm category','category',cats,suggestion.category)+'<p>'+esc(confidenceText(suggestion.confidence))+'</p><p>'+esc(draft.details)+'</p>','Submit private report'));
   bind('send',async fields=>{
    const r=await api('cases',{...draft,...location,...fields,anonymous:true,visibility:'authority'});
    show(title('Report received')+panel('Private receipt','<pre>'+esc(r.receipt)+'</pre>'+a('case/'+r.id,'Open case')));
   });
  });
 });
}
async function route(){
 state.epoch++;state.refresh=null;
 const parts=location.hash.slice(1).split('/'),page=parts[0]||'home';chrome(page);
 try{
  if(page==='logout'){await api('auth/logout',{});state.user=null;foregroundLocation();clearInterval(timer);timer=null;source?.close();lastNotice=null;lastOrdinary=-Infinity;pending=[];navTo('signin');return;}
  if(!state.user||['verify','resend','forgot','receipt'].includes(page)){
   await authscreen(['signin','register','verify','forgot','resend','receipt'].includes(page)?page:'signin',parts);return;
  }
  if(!state.user.permissions)state.user=await api('me');
  chrome(page);if(!timer)startLive();
  if(page==='home'||page==='signin')await home();
  else if(page==='report'||page==='sos')await report(page==='sos');
  else if(['mine','nearby','desk'].includes(page))await listing(page);
  else if(page==='responder')await responderDesk();
  else if(page==='case')await detail(parts[1]);
  else if(page==='alerts')await alerts();
  else if(page==='settings')await settings();
  else if(page==='complaints')await complaintsPage(parts[1]);
  else if(page==='services')await services();
  else if(page==='staff')await staff();
  else if(page==='assistant')await assistant();
  else await home();
 }catch(e){
  if(e.status===401){state.user=null;navTo('signin');}
  else show(title('Could not open this page')+'<p class="error">'+esc(e.message)+'</p>'+a('home','Return to overview'));
 }
}
function presentAlerts(alerts,preferences){
 const first=alerts[0],urgent=essentialAlert(first);
 const message=alerts.length===1?first.body:urgent
  ?first.body+' · '+(alerts.length-1)+' '+tr('more essential alerts in Notifications','টি অতিরিক্ত জরুরি সতর্কতা বিজ্ঞপ্তিতে আছে')
  :tr('New notifications','নতুন বিজ্ঞপ্তি')+' · '+alerts.length;
 toast(message);
 if(!matchMedia('(prefers-reduced-motion:reduce)').matches)window.Motion?.animate?.($('#toast'),{opacity:[0.4,1]},{duration:0.15});
 if(preferences.web&&'Notification' in window&&Notification.permission==='granted')
  new Notification('HELPER',{body:tr('Open HELPER to view new notifications.','নতুন বিজ্ঞপ্তি দেখতে HELPER খুলুন।')});
 const sound=preferences.categoryAlerts?.[first.category]||preferences;
 playTone(preferences.siren&&urgent?'siren':sound.tone);
 if(sound.vibration==='short'||sound.vibration==='long')navigator.vibrate?.(sound.vibration==='short'?100:[150,80,150]);
}
async function refresh(){
 if(!state.user||document.hidden||busy)return;
 busy=true;
 const userId=state.user.id;
 try{
  if(lastNotice===null){
   const recent=await api('notifications');
   if(state.user?.id!==userId)return;
   lastNotice=recent[0]?.id??0;
  }else{
   let page;
   do{
    page=await api('notifications?stream=1&after='+lastNotice);
    if(state.user?.id!==userId)return;
    if(page.length){pending.push(...page);lastNotice=page.at(-1).id;}
   }while(page.length===100);
  }
 }catch{}finally{busy=false;}
 if(state.user?.id===userId){
  const preferences=state.user.preferences;
  const batch=notificationBatch(pending,preferences,lastOrdinary,Date.now(),(state.cap.alertCooldown??20)*1000);
  pending=batch.remaining;lastOrdinary=batch.lastOrdinary;
  if(batch.show.length)presentAlerts(batch.show,preferences);
  try{await state.refresh?.();}catch{}
 }
}

let geoWatch=null,positionSent=0,audio;
document.addEventListener('pointerdown',()=>{if(!audio&&window.AudioContext)audio=new AudioContext();audio?.resume().catch(()=>{});},{passive:true});
function playTone(tone){
 if(audio?.state!=='running')return;
 const osc=audio.createOscillator(),gain=audio.createGain(),t=audio.currentTime,duration=tone==='siren'?.9:.18;
 osc.frequency.setValueAtTime(tone==='soft'?392:660,t);if(tone==='siren')osc.frequency.linearRampToValueAtTime(980,t+.45);
 gain.gain.setValueAtTime(.001,t);gain.gain.exponentialRampToValueAtTime(.09,t+.025);gain.gain.exponentialRampToValueAtTime(.001,t+duration);
 osc.connect(gain);gain.connect(audio.destination);osc.start(t);osc.stop(t+duration);
}
function foregroundLocation(){
 if(geoWatch!=null){navigator.geolocation?.clearWatch(geoWatch);geoWatch=null;}
 if(!document.hidden&&state.user?.preferences.location==='always'&&navigator.geolocation)
 geoWatch=navigator.geolocation.watchPosition(p=>{if(Date.now()-positionSent<60000)return;positionSent=Date.now();api('alert-location',{lat:p.coords.latitude,lon:p.coords.longitude}).catch(()=>{});},()=>{},{maximumAge:60000,enableHighAccuracy:false});
}
document.addEventListener('visibilitychange',foregroundLocation);
function startLive(){foregroundLocation();

 timer=setInterval(refresh,Math.max(2,Math.min(60,state.cap.alertInterval||4))*1000);
 if(state.cap.live){source=new EventSource('/api/v2/live');source.addEventListener('change',refresh);}
 refresh();
}
window.addEventListener('hashchange',route);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();});
async function init(){try{state.cap=await api('capabilities');state.user=await api('me');}catch{}await route();}
init();