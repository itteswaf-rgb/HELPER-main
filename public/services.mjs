import {$,state,api,show,esc,title,panel,select,click,geo,empty,date,depts} from './ui.mjs';
const km=(a,b)=>{const r=Math.PI/180,x=Math.sin((b.lat-a.lat)*r/2),y=Math.sin((b.lon-a.lon)*r/2);return 12742*Math.asin(Math.min(1,Math.sqrt(x*x+Math.cos(a.lat*r)*Math.cos(b.lat*r)*y*y)));};
export async function services(){
 const rows=await api('directory');let here=null;
 show(title('Nearby services','Contacts published by an administrator with a source link. Station positions are not live personnel locations. For an emergency, call 999.')+
 '<div class="row">'+select('Agency','agency',[['','All agencies'],...depts,'Police, fire and ambulance'])+'<button type="button" id="near">Sort by distance from me</button></div><p id="near-state" aria-live="polite">Your position stays in this browser.</p><div id="service-map" class="map" aria-label="Published station locations"></div><section class="panel" id="service-list"></section>');
 const choice=$('[name=agency]'),list=$('#service-list');
 function draw(){
  let shown=rows.filter(r=>!choice.value||r.department===choice.value);
  if(here)shown=shown.map(r=>({...r,distance:r.lat==null?null:km(here,r)})).sort((a,b)=>(a.distance??1e9)-(b.distance??1e9));
  list.innerHTML=shown.length?shown.map(r=>'<article class="item"><span class="tag">'+esc(r.department)+'</span><h3>'+esc(r.name)+'</h3><p>'+esc(r.area)+(r.distance!=null?' · about '+r.distance.toFixed(1)+' km in a straight line':r.lat==null?' · no map position published':'')+'</p><div class="row"><a class="button" href="tel:'+esc(r.phone.replace(/[^+0-9]/g,''))+'">Call '+esc(r.phone)+'</a><a href="'+esc(r.source)+'" rel="noreferrer">Source</a></div>'+(r.checked?'<small>Entry updated '+esc(date(r.checked))+'</small>':'')+'</article>').join(''):empty('No published services for this agency.');
  const el=$('#service-map');if(!window.L){el.textContent='Map unavailable. Use the list below.';return;}
  if(state.map){state.map.remove();state.map=null;}
  const map=state.map=L.map(el,{scrollWheelZoom:false}).setView([23.76,90.39],10);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'}).addTo(map);
  const points=[];for(const r of shown.filter(r=>r.lat!=null)){const label=document.createElement('span');label.textContent=r.name+' · '+r.phone;L.marker([r.lat,r.lon],{title:r.name,icon:L.divIcon({className:'',html:'<div class="dot responder"></div>',iconSize:[16,16]})}).bindPopup(label).addTo(map);points.push([r.lat,r.lon]);}
  if(here){L.circleMarker([here.lat,here.lon],{radius:7}).bindPopup('Your position').addTo(map);points.push([here.lat,here.lon]);}
  if(points.length)map.fitBounds(points.slice(0,200),{padding:[30,30],maxZoom:14,animate:false});
 }
 choice.onchange=draw;
 const near=$('#near');if(!['report','always'].includes(state.user.preferences.location)){near.disabled=true;$('#near-state').textContent='Location is disabled in your settings.';}
 click('near',async()=>{here=await geo();$('#near-state').textContent='Sorted by straight-line distance. Accuracy about '+Math.round(here.accuracy)+' m.';draw();});
 draw();
}
