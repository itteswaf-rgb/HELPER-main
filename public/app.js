"use strict";
const $ = (id) => document.getElementById(id);
const icons = {
  accident:'<path d="m4 13 2-6h10l3 6M3 13h17v5H3zM6 18v2m11-2v2M6 15h2m7 0h2"/>',
  roadblock:'<path d="M3 8h18v7H3zM6 15v5m12-5v5M5 13l4-5m3 6 4-6m2 5 2-3"/>',
  child:'<circle cx="12" cy="7" r="3"/><path d="M6 11l6 3 6-3m-6 3v3m0 0-3 5m3-5 3 5"/>',
  item:'<rect x="4" y="8" width="16" height="12" rx="2"/><path d="M8 8V6a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M4 13h16m-9 0v2h2v-2"/>',
  theft:'<path d="m12 3 8 3v6c0 4-4 7-8 9-4-2-8-5-8-9V6z"/><path d="M12 8v5m0 3h.01"/>',
  other:'<path d="m12 3 10 17H2zM12 9v4m0 3h.01"/>',
  search:'<circle cx="10" cy="10" r="6"/><path d="m15 15 5 5"/>',
  phone:'<path d="M7 3H4c-1 0-1 2-1 3 0 8 7 15 15 15 1 0 3 0 3-1v-4l-5-2-2 2c-3-1-5-3-6-6l2-2z"/>'
};
const cats = {
  accident:["Road accident","Describe the vehicles or road users involved, the direction of travel, and the lanes affected. Leave out private medical details."],
  roadblock:["Roadblock","Name the road, direction, obstruction and any known access restrictions."],
  child:["Missing child","Use details from a confirmed missing-person notice and a broad last-seen public area. Keep home addresses, schools, contact numbers and new sightings private."],
  item:["Lost or found","Say whether the item was lost or found. Describe its type, colour and public landmark. Keep one identifying feature private for the owner."],
  theft:["Theft","Describe the missing property and where it was taken. Leave out names or accusations."],
  other:["Other incident","Describe what you observed, who may be affected, and the nearest public landmark."]
};
const statusNames = {pending:"Awaiting review",active:"Active",resolved:"Resolved",withdrawn:"Withdrawn"};
const examples = [
  {id:"ex-road",category:"roadblock",title:"Fallen tree across the eastbound lane",area:"Dhanmondi, Dhaka",landmark:"Lake Road junction",details:"A tree is blocking one eastbound lane at the junction. The footpath remains open.",state:"active",occurred:"2026-03-12T03:10:00Z",updated:"2026-03-12T03:30:00Z"},
  {id:"ex-item",category:"item",title:"Blue backpack found at the bus stand",area:"Mirpur, Dhaka",landmark:"Mirpur 10 bus stand",details:"A blue backpack was handed to the desk beside the bus stand. The owner can identify it by its contents.",state:"active",occurred:"2026-03-11T11:20:00Z",updated:"2026-03-11T11:40:00Z"},
  {id:"ex-car",category:"accident",title:"Junction reopened after a collision",area:"Uttara, Dhaka",landmark:"Sector 7 junction",details:"The two vehicles have been moved and both lanes have reopened.",state:"resolved",occurred:"2026-03-10T06:30:00Z",updated:"2026-03-10T08:15:00Z"}
];
const icon = (key) => '<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[key]+'</svg>';
const esc = (v) => String(v ?? "").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
const fmt = (d) => new Intl.DateTimeFormat("en-GB",{dateStyle:"medium",timeStyle:"short",timeZone:"Asia/Dhaka"}).format(new Date(d))+" BD";
const modal=$("modal"), body=$("modal-body");
modal.setAttribute("aria-labelledby","modal-title");
let rows=[], selected="", demo=false, feedError="", loaded=false, loadID=0, reviewKey="", modalVersion=0;
function contents(title,html){
  modalVersion++;
  $("modal-title").textContent=title; body.innerHTML=html;
  if(!modal.open) modal.showModal();
  modal.scrollTop=0;
}
$("close").onclick=()=>modal.close();
modal.addEventListener("close",()=>{reviewKey="";modalVersion++;if(location.hash==="#reports"||location.hash==="#review")history.replaceState(null,"",location.pathname);navigation();});
async function api(path, data, admin=false){
  const headers={}; if(data)headers["Content-Type"]="application/json";if(admin&&reviewKey)headers["X-Review-Key"]=reviewKey;
  const res=await fetch("/api/"+path,{method:data?"POST":"GET",headers,body:data?JSON.stringify(data):undefined,cache:"no-store"});
  let result;try{result=await res.json()}catch{throw Error("The board is unavailable. Check that the host is running.")}
  if(!res.ok)throw Error(result.error||"Request failed. Please try again.");
  return result;
}
function handleForm(form, task){
  form.onsubmit=async e=>{
    e.preventDefault();const button=form.querySelector('[type="submit"]'), error=form.querySelector(".form-error");
    button.disabled=true;error.textContent="";
    try{await task(Object.fromEntries(new FormData(form)))}catch(ex){error.textContent=ex.message}finally{button.disabled=false}
  };
}
function renderCategories(){
  const box=$("categories");box.replaceChildren();
  for(const [key,[name]] of Object.entries(cats)){
    const b=document.createElement("button");b.className="category";b.innerHTML='<span class="icon-box '+key+'">'+icon(key)+'</span>'+name;
    b.setAttribute("aria-pressed",String(selected===key));
    b.onclick=()=>{selected=selected===key?"":key;renderCategories();renderFeed();}; box.append(b);
  }
}
function setMode(value){demo=value;renderFeed();}
$("examples").onclick=()=>setMode(true);$("community").onclick=()=>setMode(false);
function renderFeed(){
  $("community").setAttribute("aria-pressed",String(!demo));$("examples").setAttribute("aria-pressed",String(demo));
  const feed=$("feed");feed.replaceChildren();
  const search=$("search").value.trim().toLowerCase(),state=$("status").value;
  const matching=(demo?examples:rows).filter(r=>(!selected||r.category===selected)&&(!state||r.state===state)&&[r.title,r.landmark,r.area,r.details,cats[r.category][0]].join(" ").toLowerCase().includes(search));
  $("count").textContent=matching.length+" "+(demo?"example":"report")+(matching.length===1?"":"s");
  if(!demo&&feedError){const p=document.createElement("p");p.className="note";p.textContent=feedError;feed.append(p)}
  if(!matching.length){
    const block=document.createElement("div");block.className="empty";
    let title="No community reports yet",message="Approved reports will appear here. You can submit an incident or explore example reports.";
    if(!loaded&&!demo){title=feedError?"Community feed unavailable":"Loading reports…";message="";}
    else if(search||selected||state){title="No matching reports";message="Try another area, category or status.";}
    block.innerHTML="<h3>"+title+"</h3><p>"+message+"</p>";feed.append(block);
    if(search||selected||state){const b=document.createElement("button");b.className="text-button";b.textContent="Clear filters";b.onclick=()=>{selected="";$("search").value="";$("status").value="";renderCategories();renderFeed()};block.append(b)}
    return;
  }
  for(const r of matching){
    const b=document.createElement("button");b.className="record";
    b.innerHTML='<span class="icon-box '+r.category+'">'+icon(r.category)+'</span><span class="info"><span class="tag">'+(demo?"Example · ":"")+cats[r.category][0]+'</span><strong>'+esc(r.title)+'</strong><span class="subtext loc">'+esc(r.area)+' · '+esc(r.landmark)+'</span><span class="subtext loc">Updated '+fmt(r.updated)+'</span></span><span class="badge '+r.state+'">'+statusNames[r.state]+'</span>';
    b.onclick=()=>showDetail(r,demo);feed.append(b);
  }
}
async function reload(){
  const request=++loadID;
  try{const incoming=await api("reports");if(request!==loadID)return;rows=incoming;loaded=true;feedError="";}
  catch{if(request!==loadID)return;feedError=loaded?"Refresh failed. Showing the last loaded reports.":"Could not reach the host. Try Refresh when the board is running.";}
  renderFeed();
}
$("search").oninput=renderFeed;$("status").onchange=renderFeed;$("refresh").onclick=reload;
function mapLink(r){
  const query=r.lat!=null&&r.lon!=null?r.lat+","+r.lon:r.landmark+", "+r.area+", Bangladesh";
  return "https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(query);
}
function detailsGrid(r){
  return '<div class="meta-grid">'+[["Area",r.area],["Public landmark",r.landmark],["Incident time",fmt(r.occurred)],["Last update",fmt(r.updated)]].map(([k,v])=>'<div><strong>'+k+'</strong>'+esc(v)+'</div>').join("")+'</div>';
}
function showDetail(r,isDemo){
  contents(r.title,'<div class="detail"><div class="tag">'+(isDemo?"Fictional example · ":"")+cats[r.category][0]+' · '+statusNames[r.state]+'</div>'+detailsGrid(r)+'<p>'+esc(r.details)+'</p><a target="_blank" rel="noreferrer" href="'+esc(mapLink(r))+'">Open '+(r.lat!=null?"approximate location":"public landmark")+' in Maps</a>'+(r.category==="child"?'<p class="note">For urgent help, call Bangladesh Police on <a href="tel:999">999</a>. Sightings sent here go privately to the board reviewer.</p>':'')+(!isDemo&&r.state==="active"?'<button class="minor" id="send-tip">Send a private tip</button>':'')+'</div>');
  if($("send-tip"))$("send-tip").onclick=()=>tip(r);
}
function tip(r){
  contents("Send a private tip",'<form><p class="note">About “'+esc(r.title)+'”. Only the board reviewer can read this message. For urgent help call <a href="tel:999">999</a>.</p><label>What did you observe?<textarea name="message" minlength="10" maxlength="1600" rows="4" required></textarea></label><label>Contact details (optional)<input name="contact" maxlength="160"></label><p class="form-error" role="alert"></p><button class="primary" type="submit">Send to reviewer</button></form>');
  const version=modalVersion;handleForm(body.querySelector("form"),async data=>{await api("tips",{id:r.id,...data});if(version===modalVersion)contents("Tip received",'<p>Your tip is saved for the reviewer and stays private.</p>');});
}
const localTime=()=>{const d=new Date();return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16)};
function receipts(){try{return JSON.parse(localStorage.getItem("helper-receipts")||"[]")}catch{return []}}
function storeReceipt(v){try{const previous=receipts().filter(x=>x!==v);localStorage.setItem("helper-receipts",JSON.stringify([v,...previous].slice(0,50)));}catch{}}
function report(){
  contents("Report an incident",$("report-form").innerHTML);
  const form=body.querySelector("form"), f=form.elements;let pin=null,gpsVersion=0;
  for(const [key,[name]] of Object.entries(cats))f.category.add(new Option(name,key));
  f.category.value=selected||"accident";f.occurred.max=localTime();f.occurred.value=f.occurred.max;
  function change(){
    const child=f.category.value==="child";$("detail-hint").textContent=cats[f.category.value][1];
    $("ref-label").hidden=!child;f.reference.required=child;f.reference.disabled=!child;
    $("gps-block").hidden=child;pin=null;gpsVersion++;$("gps-result").textContent="";$("gps").disabled=false;$("gps").textContent="Use my current location";
  }
  f.category.onchange=change;change();
  $("gps").onclick=()=>{
    const out=$("gps-result"), btn=$("gps");
    if(pin){pin=null;out.textContent="Location removed.";btn.textContent="Use my current location";return}
    if(!navigator.geolocation){out.textContent="Location is unavailable here. Your neighbourhood and landmark are sufficient.";return}
    const v=++gpsVersion;btn.disabled=true;out.textContent="Finding your location…";
    navigator.geolocation.getCurrentPosition(pos=>{if(v!==gpsVersion)return;btn.disabled=false;pin={lat:+pos.coords.latitude.toFixed(3),lon:+pos.coords.longitude.toFixed(3)};out.textContent="Approximate public pin: "+pin.lat+", "+pin.lon+". Use it only if you are at the incident.";btn.textContent="Remove location";},()=>{if(v!==gpsVersion)return;btn.disabled=false;out.textContent="Location unavailable. You can submit using the neighbourhood and landmark.";},{timeout:9000});
  };
  const version=modalVersion;handleForm(form,async data=>{
    const result=await api("reports",{...data,occurred:new Date(data.occurred).toISOString(),...pin});
    storeReceipt(result.receipt);if(version!==modalVersion)return;
    contents("Report submitted",'<div class="detail"><p>A reviewer will check your report. Keep this private receipt to check its status in <strong>My reports</strong>.</p><div class="receipt">'+esc(result.receipt)+'</div><button class="minor" id="track-new">View report status</button></div>');$("track-new").onclick=()=>myReports();});
}
$("report").onclick=report;
function trackCard(r){return '<article class="review-card"><div class="tag">'+statusNames[r.state]+'</div><h3>'+esc(r.title)+'</h3><p class="subtext">Updated '+fmt(r.updated)+'</p></article>';}
async function myReports(){
  contents("My reports",'<div id="saved"></div><form class="topspace"><label>Look up a private receipt<input name="receipt" required minlength="10" maxlength="100" autocomplete="off"></label><p role="alert" class="form-error"></p><button class="minor" type="submit">Check status</button></form>');
  const saved=$("saved"),keys=receipts(),form=body.querySelector("form");
  handleForm(form,async data=>{const r=await api("track",data);storeReceipt(data.receipt);saved.innerHTML=trackCard(r);form.reset()});
  saved.textContent=keys.length?"Loading saved reports…":"Reports submitted in this browser will appear here.";
  if(keys.length){const results=await Promise.allSettled(keys.map(receipt=>api("track",{receipt})));saved.innerHTML=results.map(x=>x.status==="fulfilled"?trackCard(x.value):'<p class="note">A saved receipt could not be loaded from this board.</p>').join("");}
}
let reviewFilter="pending";
async function review(){
  contents("Review desk",'<p class="subtext">Loading the private queue…</p>');
  const version=modalVersion;
  try{
    const data=await api("review",null,true);if(version!==modalVersion)return;
    body.innerHTML='<p class="note">Check that the location is accurate and the public fields are safe to share. For a missing child, confirm the public notice and case reference with the police station independently. Withhold the report if details cannot be shared safely.</p><label class="filter-label">Show <select id="queue"><option value="pending">Awaiting review</option><option value="active">Active reports</option><option value="resolved">Resolved</option><option value="withdrawn">Withdrawn</option><option value="tips">Private tips</option></select></label><div id="queue-list"></div><p class="form-error" id="review-error" role="alert"></p><button class="minor" id="review-refresh">Refresh desk</button>';
    const queue=$("queue"),list=$("queue-list");queue.value=reviewFilter;$("review-refresh").onclick=review;
    function draw(){
      reviewFilter=queue.value;list.replaceChildren();
      if(reviewFilter==="tips"){
        for(const t of data.tips){const r=data.reports.find(x=>x.id===t.report_id);const article=document.createElement("article");article.className="review-card";article.innerHTML='<div class="tag">Private tip · '+fmt(t.created)+'</div><h3>'+esc(r?.title||t.report_id)+'</h3><p>'+esc(t.message)+'</p><p class="subtext">Contact: '+esc(t.contact||"Not supplied")+'</p>';list.append(article);}
      }else{
        for(const r of data.reports.filter(x=>x.state===reviewFilter)){
          const article=document.createElement("article");article.className="review-card";
          article.innerHTML='<div class="tag">'+cats[r.category][0]+'</div><h3>'+esc(r.title)+'</h3>'+detailsGrid(r)+'<p>'+esc(r.details)+'</p><a target="_blank" rel="noreferrer" href="'+esc(mapLink(r))+'">View public location</a><p class="subtext">Private contact: '+esc(r.contact||"Not supplied")+'</p>'+(r.reference?'<p class="subtext">Police reference: '+esc(r.reference)+'</p>':'')+'<div class="actions"></div>';
          const actions=r.state==="pending"?[["Publish","active"],["Withhold","withdrawn"]]:r.state==="active"?[["Mark resolved","resolved"],["Withdraw","withdrawn"]]:r.state==="resolved"?[["Withdraw","withdrawn"]]:[];
          for(const [label,state] of actions){const b=document.createElement("button");b.className="minor";b.textContent=label;b.onclick=async()=>{b.disabled=true;try{await api("review",{id:r.id,state},true);reload();if(version===modalVersion)await review()}catch(ex){if(version===modalVersion)$("review-error").textContent=ex.message;b.disabled=false}};article.querySelector(".actions").append(b);}
          list.append(article);
        }
      }
      if(!list.children.length)list.innerHTML='<p class="subtext empty-queue">Nothing in this queue.</p>';
    }
    queue.onchange=draw;draw();
  }catch(ex){
    if(version!==modalVersion)return;
    reviewKey="";
    route();
    body.querySelector(".form-error").textContent=ex.message;
  }
}
function navigation(){
  const hash=location.hash;
  for(const a of document.querySelectorAll("nav a")){if(a.hash===(hash||"#board"))a.setAttribute("aria-current","page");else a.removeAttribute("aria-current");}
}
function route(){
  const hash=location.hash;
  if(hash==="#review"){
    contents("Review desk", '<p><a href="/workspace.html#signin">Sign in as a central reviewer</a> to record your account with each decision.</p><form><label>Legacy reviewer password (leave blank when signed in)<input type="password" name="password" autocomplete="current-password"></label><p role="alert" class="form-error"></p><button class="primary" type="submit">Open review desk</button></form>');
    handleForm(body.querySelector("form"),async ({password})=>{
      reviewKey=password;
      await review();
    });
  }
  else if(hash==="#reports")myReports();
  else if(modal.open)modal.close();
  navigation();
}
window.addEventListener("hashchange",route);
document.querySelectorAll("[data-icon]").forEach(n=>n.innerHTML=icon(n.dataset.icon));
renderCategories();renderFeed();reload();route();
setInterval(()=>{if(!document.hidden)reload()},30000);
