export const $=s=>document.querySelector(s);
export const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const state={user:null,cap:{},map:null,refresh:null,epoch:0};export const tr=(a,b)=>state.user?.preferences?.lang==='bn'?b:a;
const reportingZone='Asia/Dhaka';
const calendarDay=new Intl.DateTimeFormat('en-GB',{timeZone:reportingZone,year:'numeric',month:'numeric',day:'numeric'});
export const date=n=>new Intl.DateTimeFormat(state.user?.preferences?.lang==='bn'?'bn-BD':'en-GB',{dateStyle:'medium',timeStyle:'short',timeZone:reportingZone}).format(new Date(n));

export function startOfDhakaDay(isoDay,daysAfter=0){
 const dayMs=86_400_000;
 const utcMidnight=Date.parse(isoDay+'T00:00:00Z')+daysAfter*dayMs;
 // Dhaka is east of UTC. Its day has already begun at UTC midnight.
 // Find its first millisecond using the same IANA clock as the displayed date.
 const wanted=calendarDay.format(utcMidnight);
 let low=utcMidnight-dayMs,high=utcMidnight;
 while(low<high){
  const mid=low+Math.floor((high-low)/2);
  if(calendarDay.format(mid)===wanted)high=mid;
  else low=mid+1;
 }
 return low;
}
export async function api(path,data,options={}){const r=await fetch('/api/v2/'+path,{credentials:'same-origin',cache:'no-store',method:data===undefined?'GET':'POST',...(data!==undefined?{headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{}),...options});let out;try{out=await r.json();}catch{throw Error('The service could not be reached.');}if(!r.ok){const e=Error(out.error||'Request failed.');e.status=r.status;throw e;}return out;}
export function toast(text){const p=$('#toast');p.textContent=text;clearTimeout(toast.timer);toast.timer=setTimeout(()=>p.textContent='',4800);}
export function show(html){if(state.map){state.map.remove();state.map=null;}$('#view').innerHTML=html;$('#view').setAttribute('aria-busy','false');}
export const a=(to,label,style='')=>'<a class="button '+style+'" href="#'+esc(to)+'">'+esc(label)+'</a>';
export const title=(h,p='')=>'<h1>'+esc(h)+'</h1>'+(p?'<p class="lead">'+esc(p)+'</p>':'');
export const panel=(h,html)=>'<section class="panel"><h2>'+esc(h)+'</h2>'+html+'</section>';
export const field=(label,name,type='text',value='',extra='')=>'<label>'+esc(label)+'<input type="'+type+'" name="'+name+'" value="'+esc(value)+'" '+extra+'></label>';
export const select=(label,name,items,value='')=>'<label>'+esc(label)+'<select name="'+name+'">'+items.map(i=>{const [v,l]=Array.isArray(i)?i:[i,i];return '<option value="'+esc(v)+'" '+(v===value?'selected':'')+'>'+esc(l)+'</option>';}).join('')+'</select></label>';
export const check=(label,name,on=false)=>'<label class="check"><input type="checkbox" name="'+name+'" '+(on?'checked':'')+'>'+esc(label)+'</label>';
export const area=(label,name,min=0)=>'<label>'+esc(label)+'<textarea name="'+name+'" minlength="'+min+'" maxlength="1600" '+(min?'required':'')+'></textarea></label>';
export const form=(id,html,button)=>'<form class="card" id="'+id+'">'+html+'<p class="error" role="alert"></p><button class="primary" type="submit">'+esc(button)+'</button></form>';
export function bind(id,fn){const f=$('#'+id);if(!f)return;f.onsubmit=async ev=>{ev.preventDefault();const b=ev.submitter??f.querySelector('[type=submit]'),error=f.querySelector('.error');error.textContent='';b.disabled=true;try{await fn(Object.fromEntries(new FormData(f)),f);}catch(e){error.textContent=e.message;}finally{b.disabled=false;}};}
export function click(id,fn){const el=$('#'+id);if(el)el.onclick=async e=>{try{await fn(e);}catch(err){toast(err.message);}};}
export const cats=['Crime','Fire','Medical Emergency','Accident','Natural Disaster','Other Critical Emergencies'];
export const stages=['Pending','In Progress','Responders Dispatched','Help on the Way','Resolved','False / Needs Review'];
export const depts=['police','fire','medical','ambulance','army','disaster','other'];
export const empty=t=>'<p class="muted">'+esc(t)+'</p>';
export function casesHtml(list){return list.length?list.map(c=>'<article class="item"><span class="tag">'+esc(c.stage)+'</span><h3><a href="#case/'+esc(c.id)+'">'+esc(c.title)+'</a></h3><p>'+esc(c.category)+' · '+esc(c.area)+'</p><small>'+tr('Reported','রিপোর্টের সময়')+' '+esc(date(c.created))+(c.changed!==c.created?' · '+tr('Updated','আপডেট')+' '+esc(date(c.changed)):'')+'</small></article>').join(''):empty(tr('No matching cases.','কোনো মিল পাওয়া যায়নি।'));}
export const navTo=(p)=>{location.hash=p;};
export const deviceLocationAllowed=()=>['report','always'].includes(state.user?.preferences?.location);
export function geo(){return new Promise((resolve,reject)=>{if(!deviceLocationAllowed())return reject(Error(tr('Enable device location in Settings.','সেটিংস থেকে ডিভাইসের অবস্থান চালু করুন।')));if(!navigator.geolocation)return reject(Error('Location unavailable. Enter a landmark.'));navigator.geolocation.getCurrentPosition(p=>deviceLocationAllowed()?resolve({lat:p.coords.latitude,lon:p.coords.longitude,accuracy:p.coords.accuracy}):reject(Error('Device location permission changed.')),()=>reject(Error('Location unavailable. You can enter a landmark.')),{enableHighAccuracy:false,timeout:9000,maximumAge:30000});});}

