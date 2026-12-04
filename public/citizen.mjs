import {validMapPoint} from './case-routes.mjs';
import {confidenceText} from './responder-operations.mjs';
import {$,state,tr,api,show,esc,a,title,panel,field,select,check,area,form,bind,click,toast,navTo,cats,stages,geo,empty,casesHtml,date,startOfDhakaDay,deviceLocationAllowed} from './ui.mjs';
export async function home(){
 const [mine,n]=await Promise.all([api('cases'),api('notifications')]);const u=state.user;
 show('<div class="hero"><h1>'+tr('Emergency workspace','জরুরি সহায়তা কেন্দ্র')+'</h1><p>'+tr('Report what happened, track help, and see alerts for your area.','ঘটনা জানান, সহায়তার অগ্রগতি দেখুন ও এলাকার সতর্কতা পান।')+'</p><div class="row">'+a('report',tr('Report an incident','ঘটনা জানান'))+a('sos',tr('Emergency SOS','জরুরি এসওএস'),'alt')+'</div></div><div class="grid">'+panel(tr('My open cases','আমার চলমান ঘটনা'),'<div class="stat">'+mine.items.filter(x=>!['Resolved','False / Needs Review'].includes(x.stage)).length+(mine.more?'+':'')+'</div>'+a('mine',tr('Track reports','রিপোর্ট দেখুন')))+panel(tr('Unread updates','অপঠিত বার্তা'),'<div class="stat">'+n.filter(x=>!x.seen).length+(n.length===100?'+':'')+'</div>'+a('alerts',tr('View alerts','সতর্কতা দেখুন')))+'</div>'+panel(tr('Recent reports','সাম্প্রতিক রিপোর্ট'),casesHtml(mine.items.slice(0,3)))+(!u.preferences.area?panel('Nearby alerts','Choose your neighbourhood in '+a('settings','Settings')+' to see verified local reports.'):''));
}
export async function report(sos=false){
 const p=state.user.preferences,requestId=crypto.randomUUID();let pin=null,seq=0;
 show(title(sos?tr('Emergency SOS','জরুরি এসওএস'):tr('Report an incident','ঘটনা জানান'),sos?'Confirm your location and send an SOS to HELPER. For immediate emergency services, call 999.':'Describe what you observed. You can add evidence after submission.')+
 form('report',select('Emergency category','category',cats)+(!sos?field('Short title','title','text','','required minlength="4" maxlength="100"'):'')+area('What happened?','details',sos?4:12)+'<div class="row"><button type="button" id="dictate">Dictate description</button><button type="button" id="suggest">Suggest a category</button></div>'+field('Neighbourhood or town','area','text',p.area||'','required minlength="2" maxlength="80"')+field('Nearest landmark','landmark','text','','maxlength="120"')+'<div class="row"><button type="button" id="gps">Use my location</button><button type="button" id="pick-map" aria-expanded="false">Choose on map</button><button type="button" id="clear-pin">Remove pin</button></div><div id="pick-area" hidden><p>Click a location, or move the map with the arrow keys and use its centre.</p><div id="pick-map-canvas" class="map" aria-label="Choose incident location"></div><button type="button" id="pick-centre">Use map centre</button></div><p id="gps-state" aria-live="polite">A landmark works without GPS.</p>'+field('People affected (if known)','affected','number','','min="0" max="100000"')+(!sos?select('Priority','severity',['routine','urgent','critical'],'urgent'):'')+select('Visibility after review','visibility',[['authority','Authorities only'],['nearby','Nearby community']],p.visibility||'authority')+check(tr('Hide my identity from case staff','ঘটনা পর্যালোচনাকারীদের কাছে আমার পরিচয় গোপন রাখুন'),'anonymous',p.anonymous!==false)+'<p>'+tr('Community reports always omit account identity. Keep identifying details out of your description and attachments.','এলাকার রিপোর্টে অ্যাকাউন্টের পরিচয় দেখানো হয় না। বিবরণ ও সংযুক্তিতে পরিচয় প্রকাশ করে এমন তথ্য দেবেন না।')+'</p>'+(sos?'<p>With contact notifications enabled, HELPER queues a check-in SMS to trusted contacts. The message omits your name, location and report details.</p><label class="check"><input type="checkbox" required> I confirm that I want to send an SOS.</label>':''),sos?'Confirm and send SOS':'Submit incident report'));
 const geoStatus=$('#gps-state');async function locate(){const i=++seq;geoStatus.textContent='Finding location…';try{const v=await geo();if(i!==seq)return;pin={...v,locationSource:'device'};if(picker){picker.panTo([v.lat,v.lon]);if(marker)marker.setLatLng([v.lat,v.lon]);else marker=L.marker([v.lat,v.lon]).addTo(picker);}geoStatus.textContent='Location attached. Estimated accuracy '+Math.round(v.accuracy)+' m.';}catch(e){if(i===seq)geoStatus.textContent=e.message;}}
 let picker, marker;
 function choosePoint(point){
  if(!Number.isFinite(point.lat)||!Number.isFinite(point.lng))return;
  seq++;
  pin={lat:point.lat,lon:((point.lng+180)%360+360)%360-180,accuracy:null,locationSource:'manual'};
  if(marker)marker.setLatLng([pin.lat,pin.lon]);
  else marker=L.marker([pin.lat,pin.lon]).addTo(picker);
  geoStatus.textContent='Manually selected location: '+pin.lat.toFixed(4)+', '+pin.lon.toFixed(4)+'.';
 }
 click('pick-map',()=>{
  const container=$('#pick-area'),toggle=$('#pick-map');
  if(!window.L){geoStatus.textContent='Map unavailable. Enter a landmark instead.';return;}
  container.hidden=!container.hidden;
  toggle.setAttribute('aria-expanded',String(!container.hidden));
  if(container.hidden)return;
  if(!picker){
   picker=state.map=L.map($('#pick-map-canvas'),{scrollWheelZoom:false}).setView(pin?[pin.lat,pin.lon]:[23.7,90.4],pin?14:7);
   L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(picker);
   picker.on('click',e=>choosePoint(e.latlng));
  }
  picker.invalidateSize();
  if(pin){picker.panTo([pin.lat,pin.lon]);if(marker)marker.setLatLng([pin.lat,pin.lon]);else marker=L.marker([pin.lat,pin.lon]).addTo(picker);}
 });
 click('pick-centre',()=>{if(picker)choosePoint(picker.getCenter());});
 click('gps',locate);click('clear-pin',()=>{seq++;pin=null;if(marker){marker.remove();marker=null;}geoStatus.textContent='Location removed.';});
 if(!deviceLocationAllowed()){$('#gps').disabled=true;geoStatus.textContent=tr('Device location is off. Enter a landmark or choose a point on the map.','ডিভাইসের অবস্থান বন্ধ। একটি পরিচিত স্থান লিখুন বা মানচিত্রে স্থান বেছে নিন।');}
 const Speech=window.SpeechRecognition||window.webkitSpeechRecognition;if(!Speech)$('#dictate').hidden=true;else click('dictate',()=>{const s=new Speech();s.lang=p.lang==='bn'?'bn-BD':'en-GB';s.onresult=e=>{$('#report').elements.details.value+=' '+e.results[0][0].transcript;};s.onerror=()=>toast('Voice input unavailable. Type your description.');s.start();});
 click('suggest',async()=>{const f=$('#report');const r=await api('assistant',{details:f.elements.details.value});f.elements.category.value=r.category;toast('Suggested '+r.category+'. '+confidenceText(r.confidence)+'. You can change the category.');});
 bind('report',async(o)=>{const r=await api('cases',{...o,...pin,requestId,sos,title:sos?'Emergency SOS':o.title,anonymous:!!o.anonymous,affected:o.affected===''?null:Number(o.affected)});show(title('Report received')+panel('Your private receipt','<p>Save this receipt to track your report.</p><pre>'+esc(r.receipt)+'</pre>'+a('case/'+r.id,'Open case')));});
}
export function drawMap(el,items,responders=[],{routes=[],onTileError}={}){
 if(!window.L){el.textContent='Map unavailable. Locations appear in the list.';return;}
 if(state.map){state.map.remove();state.map=null;}
 const map=state.map=L.map(el,{scrollWheelZoom:false}).setView([23.76,90.39],10);
 L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).on('tileerror',()=>onTileError?.()).addTo(map);
 for(const route of routes)L.polyline(route,{className:'estimated-case-route',color:'#174e77',weight:4,dashArray:'8 6',interactive:false}).addTo(map);
 const points=[];for(const v of [...items,...responders]){if(!validMapPoint(v))continue;const label=v.title||v.name||'Responder';const node=document.createElement('div');const b=document.createElement('strong');b.textContent=label;node.append(b,document.createElement('br'),document.createTextNode(v.stage||'Assigned responder'));if(v.changed)node.append(document.createElement('br'),document.createTextNode(date(v.changed)));if(v.id){const link=document.createElement('a');link.href='#case/'+encodeURIComponent(v.id);link.textContent='Open case';node.append(document.createElement('br'),link);}
 const cls=v.name?'responder':v.stage==='Resolved'?'resolved':({'Fire':'fire','Medical Emergency':'medical','Accident':'accident','Natural Disaster':'disaster'}[v.category]||'');L.marker([v.lat,v.lon],{title:label,icon:L.divIcon({className:'',html:'<div class="dot '+cls+'"></div>',iconSize:[16,16]})}).bindPopup(node).addTo(map);points.push([v.lat,v.lon]);}if(points.length)map.fitBounds(points,{padding:[30,30],maxZoom:14,animate:false});return map;
}
export async function listing(scope){
 const isMap=scope==='nearby', q=new URLSearchParams({scope});let offset=0,rows=[];
 show(title(isMap?tr('Nearby incident map','আশপাশের ঘটনার মানচিত্র'):scope==='desk'?'Authority desk':tr('My reports','আমার রিপোর্ট'),isMap?'Verified community reports for your saved neighbourhood. Locations are approximate.':'')+form('filters','<div class="grid">'+field('Search reports','q','search')+select('Category','category',[['','All categories'],...cats])+select('Status','stage',[['','All statuses'],...stages])+select('Time range','hours',[['','Any time'],['24','Last 24 hours'],['168','Last 7 days']])+field('From date','from','date')+field('Through date','to','date')+field('Area','area')+'</div>','Apply filters')+(isMap?'<div id="map" class="map" aria-label="Incident locations"></div>':'')+'<section class="panel"><h2>Cases</h2><div id="results" aria-live="polite"></div><button id="more" hidden>Load more</button></section>');
 const results=$('#results');let version=0;async function load(append=false){const v=++version;const r=await api('cases?'+q+'&offset='+offset);if(!results.isConnected||v!==version)return;rows=append?[...rows,...r.items]:r.items;results.innerHTML=casesHtml(rows);$('#more').hidden=!r.more;if(isMap&&(!state.map||JSON.stringify(rows.map(x=>[x.id,x.changed]))!==load.last)){drawMap($('#map'),rows);load.last=JSON.stringify(rows.map(x=>[x.id,x.changed]));}}
 bind('filters',async o=>{
  offset=0;
  for(const k of ['q','category','stage','area'])q.set(k,o[k]);
  q.delete('since');q.delete('before');
  if(o.from)q.set('since',startOfDhakaDay(o.from));
  else if(o.hours)q.set('since',Date.now()-Number(o.hours)*3600000);
  if(o.to)q.set('before',startOfDhakaDay(o.to,1));
  await load();
 });
 click('more',async()=>{offset+=50;await load(true);});state.refresh=()=>{if(offset===0)return load();};await load();
}
export async function alerts(){
 show(title(tr('Notification center','বিজ্ঞপ্তি কেন্দ্র'))+'<div class="row"><button id="read-all">Mark all read</button></div><section class="panel" id="notices" aria-live="polite"></section><button id="older" hidden>Load older notifications</button>');const el=$('#notices'),rows=new Map();let exhausted=false;
 function draw(){const data=[...rows.values()].sort((x,y)=>y.id-x.id);el.innerHTML=data.length?data.map(n=>'<article class="item"><span class="tag">'+esc(n.kind)+'</span><h3>'+esc(n.body)+'</h3><small>'+esc(date(n.created))+'</small><div class="row">'+(state.user.role==='responder'&&['handover','assignment'].includes(n.kind)?a('responder','Responder duty'):n.report?a('case/'+n.report,'Open case'):'')+(!n.seen?'<button data-read="'+n.id+'">Mark read</button>':'')+'</div></article>').join(''):empty('No alerts yet.');$('#older').hidden=exhausted;
  el.querySelectorAll('[data-read]').forEach(b=>b.onclick=async()=>{try{const id=Number(b.dataset.read);await api('notifications',{id});rows.get(id).seen=1;draw();}catch(e){toast(e.message);}});}
 async function load(before){const data=await api('notifications'+(before?'?before='+before:''));if(!el.isConnected)return;if(data.length<100&&(before||!rows.size))exhausted=true;for(const n of data)rows.set(n.id,n);draw();}
 click('older',()=>load(Math.min(...rows.keys())));
 click('read-all',async()=>{if(!rows.size)return;const through=Math.max(...rows.keys());await api('notifications',{all:true,through});for(const n of rows.values())n.seen=1;draw();});
 state.refresh=()=>load();await load();
}
