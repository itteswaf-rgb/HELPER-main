import {after,before,test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {openDatabase,root} from '../tools/local-db.mjs';
import {issueSession} from '../platform/core.mjs';
import {day,seedGeography} from './geography-fixture.mjs';

const url='http://127.0.0.1:18996',tokens={},errors=[];
const complaintSubject='b47d11e2-8a7a-427d-9a0b-e6ea39b6233e';
let server,context,db;
before(async()=>{
 const data=fs.mkdtempSync(path.join(os.tmpdir(),'helper-audit-ui-'));
 server=spawn(process.execPath,['--experimental-sqlite','tools/dev.mjs'],{cwd:root,
  env:{...process.env,PORT:'18996',HELPER_DEV_DATA:data},stdio:['ignore','pipe','inherit']});
 await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Fixture server stopped');})]);
 const DB=openDatabase(path.join(data,'helper.sqlite'));db=DB.raw;
 const env={DB,APP_SECRET:fs.readFileSync(path.join(data,'app.key'),'utf8')};
 for(const [id,role,dept] of [['resident','citizen',null],['evidence-owner','citizen',null],['fire-desk','supervisor','fire'],['police-desk','supervisor','police'],['route-one','responder','fire'],['route-two','responder','fire'],[complaintSubject,'responder','fire'],['board-admin','system_admin',null]]){
  db.prepare("INSERT INTO accounts(id,name,email,phone,password,status,role,department,document_type,created) VALUES(?,?,?,?,?,'active',?,?,'fixture',?)")
   .run(id,id,id+'@example.test',id,'fixture',role,dept,Date.now());
  if(role==='responder')db.prepare("UPDATE accounts SET preferences=json_set(preferences,'$.location','report') WHERE id=?").run(id);
  tokens[id]=(await issueSession(env,{id},'audit-browser',false)).cookie.split(';')[0].slice('helper_session='.length);
 }
 const at=Date.now();seedGeography(db,'resident',at);
 // Browser time advances as pages load. Exact 28-day and seven-day cutoffs are asserted with a fixed clock in Node.
 db.prepare('UPDATE incident_cases SET created=created+? WHERE created=?').run(day,at-28*day);
 context=await chromium.launchPersistentContext('',{executablePath:process.env.HELPER_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',viewport:{width:390,height:900}});
 context.setDefaultTimeout(6500);
 await context.route('**/*',r=>new URL(r.request().url()).origin===url?r.continue():r.abort());
 context.on('page',page=>page.on('pageerror',err=>errors.push(err.message)));
});
after(async()=>{try{await context?.close();}finally{db?.close();server?.kill();}assert.deepEqual(errors,[]);});
async function visit(page,who,route){
 await page.goto('about:blank');await context.clearCookies();
 if(who)await context.addCookies([{url,name:'helper_session',value:tokens[who]}]);
 await page.goto(url+route);
}

test('private evidence accepts browser-generated media and serves it only to case participants',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 await visit(page,'evidence-owner','/workspace.html#mine');
 const response=await page.request.post(url+'/api/v2/cases',{data:{title:'Private evidence fixture',category:'Fire',
  details:'Synthetic photograph of a fixture.',area:'Mirpur',landmark:'Test stop',visibility:'authority'}});
 assert.equal(response.status(),201);
 const {id}=await response.json();
 await page.goto(url+'/workspace.html#case/'+id);
 const jpeg=Buffer.from(await page.evaluate(()=>{
  const canvas=document.createElement('canvas');canvas.width=16;canvas.height=16;
  const context=canvas.getContext('2d');context.fillStyle='red';context.fillRect(0,0,16,16);
  return canvas.toDataURL('image/jpeg').split(',')[1];
 }),'base64');
 const webm=Buffer.from(await page.evaluate(async()=>{
  const canvas=document.createElement('canvas');canvas.width=64;canvas.height=64;document.body.append(canvas);
  const context=canvas.getContext('2d'),stream=canvas.captureStream(0),track=stream.getVideoTracks()[0];
  const recorder=new MediaRecorder(stream,{mimeType:'video/webm;codecs=vp8'}),chunks=[];
  const complete=new Promise((resolve,reject)=>{
   recorder.ondataavailable=event=>chunks.push(event.data);
   recorder.onstop=()=>resolve(new Blob(chunks).arrayBuffer());recorder.onerror=reject;
  });
  recorder.start();
  for(let i=0;i<12;i++){
   context.fillStyle=i%2?'blue':'red';context.fillRect(0,0,64,64);track.requestFrame();
   await new Promise(resolve=>requestAnimationFrame(resolve));
   await new Promise(resolve=>setTimeout(resolve,50));
  }
  recorder.stop();
  const bytes=new Uint8Array(await complete);
  track.stop();canvas.remove();
  return btoa(String.fromCharCode(...bytes));
 }),'base64');
 const downloads=[];
 for(const [name,mimeType,buffer] of [['camera.jpg','image/jpeg',jpeg],['clip.webm','video/webm',webm]]){
  await page.locator('#upload input[type=file]').setInputFiles({name,mimeType,buffer});
  const uploaded=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/evidence'));
  await page.locator('#upload button').click();
  const result=await uploaded;assert.equal(result.status(),201,name+' '+await result.text());
  const href=await page.getByRole('link',{name:new RegExp('Download '+mimeType)}).getAttribute('href');
  const authorized=await page.request.get(url+href);
  assert.equal(authorized.status(),200);assert.equal(authorized.headers()['content-disposition'],'attachment');
  assert.deepEqual(await authorized.body(),buffer);
  downloads.push(href);
 }
 await visit(page,'police-desk','/workspace.html#staff');
 for(const href of downloads)assert.equal((await page.request.get(url+href)).status(),404);
});

test('browser enforces the deployed CSP on the local workspace and rejects unexpected HTTP hosts',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 await visit(page,'resident','/workspace.html#settings');
 await page.locator('#prefs').waitFor();
 const navigation=await page.request.get(url+'/workspace.html');
 assert.equal(navigation.headers()['x-frame-options'],'DENY');
 assert.match(navigation.headers()['permissions-policy'],/geolocation=\(self\)/);
 const directive=await page.evaluate(()=>new Promise(resolve=>{
  const timeout=setTimeout(()=>resolve(null),2500);
  document.addEventListener('securitypolicyviolation',event=>{
   if(event.blockedURI==='inline'){clearTimeout(timeout);resolve(event.effectiveDirective);}
  });
  const probe=document.createElement('script');
  probe.textContent='window.helperPolicyProbe = true';
  document.head.append(probe);
 }));
 assert.match(directive,/^script-src/);
 assert.equal(await page.evaluate(()=>window.helperPolicyProbe),undefined);
 const untrusted=await page.request.get(url+'/workspace.html',{headers:{Host:'non-loopback.fixture'}});
 assert.equal(untrusted.status(),421);
 const response=await page.request.get(url+'/api/v2/me');
 assert.equal(response.headers()['cache-control'],'no-store');
 assert.equal(response.headers()['cross-origin-resource-policy'],'same-origin');
});

test('C11 Bangla complaint submission and department review stay private on mobile',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 const initial=db.prepare("SELECT preferences FROM accounts WHERE id='resident'").get().preferences;
 const preferences=db.prepare("UPDATE accounts SET preferences=? WHERE id='resident'");
 preferences.run(JSON.stringify({lang:'bn'}));
 t.after(()=>preferences.run(initial));
 await visit(page,'resident','/workspace.html#settings');
 await page.getByRole('link',{name:'অ্যাকাউন্ট সম্পর্কে রিপোর্ট করুন'}).click();
 await page.getByLabel('অ্যাকাউন্ট রেফারেন্স',{exact:true}).fill(complaintSubject);
 await page.getByLabel('কারণ').selectOption('impersonation');
 const details='<b>Private allegation browser fixture</b>';
 await page.getByLabel('কী ঘটেছে? (ঐচ্ছিক)').fill(details);
 await page.getByRole('button',{name:'রিপোর্ট জমা দিন'}).click();
 await page.locator('#complaint-confirmation').getByText('রিপোর্ট পর্যালোচনার জন্য জমা হয়েছে।').waitFor();
 await page.locator('#my-complaints').getByText(/পর্যালোচনার অপেক্ষায়/).waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));

 await visit(page,'police-desk','/workspace.html#staff');
 await page.getByText('No account complaints in this queue.').waitFor();
 assert.equal(await page.locator('#complaint-queue').getByText(details,{exact:true}).count(),0);
 await visit(page,'fire-desk','/workspace.html#staff');
 const queue=page.locator('#complaint-queue');
 await queue.getByText(details,{exact:true}).waitFor();
 assert.equal(await queue.locator('b').count(),0);
 assert.ok(!(await queue.innerText()).includes('resident'));
 await queue.getByLabel('Outcome').selectOption('dismissed');
 await queue.getByLabel('Private review note').fill('Private browser review');
 await queue.getByRole('button',{name:'Save outcome'}).click();
 await queue.getByText('Private browser review',{exact:true}).waitFor();
 await visit(page,'resident','/workspace.html#complaints');
 await page.locator('#my-complaints').getByText(/খারিজ করা হয়েছে/).waitFor();
 assert.equal(await page.getByText('Private browser review',{exact:true}).count(),0);
 await visit(page,complaintSubject,'/workspace.html#complaints');
 await page.getByText('No account reports yet.').waitFor();
});

test('B11 signed-in board review and audit panel display an attributed decision',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 const id=crypto.randomUUID(),time=new Date().toISOString();
 db.prepare("INSERT INTO reports VALUES(?,?,'other','Board accountability browser fixture','Mirpur','Bus stop','Synthetic review fixture',?,?,'pending',NULL,NULL,'','')")
  .run(id,id,time,time);
 await visit(page,'board-admin','/#review');
 await page.getByRole('button',{name:'Open review desk'}).click();
 const report=page.locator('.review-card').filter({hasText:'Board accountability browser fixture'});
 await report.getByRole('button',{name:'Withhold'}).click();
 await page.locator('#queue').selectOption('withdrawn');
 await report.getByRole('heading',{name:'Board accountability browser fixture'}).waitFor();
 await page.goto(url+'/workspace.html#staff');
 const record=page.locator('.item').filter({hasText:'pending -> withdrawn (account)'});
 await record.getByText(/board-admin/).waitFor();
 assert.equal(db.prepare("SELECT state FROM reports WHERE id=?").get(id).state,'withdrawn');
});

test('Privacy controls preserve manual pins and mask anonymous reporters in case views',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 await page.addInitScript(()=>{
  window.gpsRequests=0;
  navigator.geolocation.getCurrentPosition=()=>{window.gpsRequests++;};
 });
 db.prepare("UPDATE accounts SET preferences=? WHERE id='resident'").run(JSON.stringify({location:'off',anonymous:true}));
 await visit(page,'resident','/workspace.html#report');
 const gps=page.locator('#gps');await gps.waitFor();assert.equal(await gps.isDisabled(),true);
 await page.locator('#pick-map').click();await page.locator('#pick-centre').click();
 assert.equal(await page.evaluate(()=>window.gpsRequests),0);
 await page.locator('#report [name=category]').selectOption('Fire');
 for(const [name,value] of [['title','Manual privacy fixture'],['details','Smoke was reported at the fixture'],['area','Mirpur']])
  await page.locator('#report [name='+name+']').fill(value);
 const [response]=await Promise.all([
  page.waitForResponse(r=>r.url().endsWith('/api/v2/cases')&&r.request().method()==='POST'),
  page.getByRole('button',{name:'Submit incident report'}).click()
 ]);
 assert.equal(response.status(),201);assert.equal(response.request().postDataJSON().locationSource,'manual');
 const {id}=await response.json();
 await page.getByRole('link',{name:'Open case'}).click();
 await page.locator('#share').waitFor();assert.equal(await page.locator('#share').isDisabled(),true);
 assert.equal(await page.locator('#stop-share').isEnabled(),true);
 await page.locator('#message textarea').fill('Anonymous fixture follow-up');
 await page.locator('#message button').click();await page.getByText('Anonymous fixture follow-up').waitFor();
 await visit(page,'fire-desk','/workspace.html#case/'+id);
 await page.locator('#message-list').getByText('Anonymous fixture follow-up').waitFor();
 await page.locator('#message-list').getByText('Anonymous reporter',{exact:true}).waitFor();
 assert.equal(await page.getByText(/Private reporter contact/).count(),0);
 assert.equal(await page.locator('#detail-map .leaflet-marker-icon').count(),1);
});

test('Notification settings and foreground batches preserve urgent alerts and pace ordinary alerts',async t=>{
 const page=await context.newPage();t.after(async()=>{
  // Playwright's fixed clock belongs to the browser context. Restore it before later tests compare GPS times with the server.
  try{await page.clock.setSystemTime(Date.now());}finally{await page.close();}
 });
 db.exec("INSERT OR REPLACE INTO platform_config VALUES('alert_interval_seconds','60'),('alert_cooldown_seconds','20')");
 db.prepare("UPDATE accounts SET preferences=? WHERE id='resident'").run(JSON.stringify({lang:'bn',theme:'system',mode:'all',area:'Mirpur',location:'off'}));
 const at=Date.now();
 await page.clock.setFixedTime(at);
 const baseline=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v2/notifications'&&!new URL(r.url()).search);
 await visit(page,'resident','/workspace.html#settings');await baseline;
 await page.getByText('সতর্কতার ধরন',{exact:true}).waitFor();
 await page.locator('[name=alertCategories-0]').uncheck();
 await page.locator('[name=alertSeverities-1]').uncheck();
 await page.getByRole('button',{name:'পছন্দ সংরক্ষণ করুন'}).click();
 await page.getByText('পছন্দ সংরক্ষিত হয়েছে।').waitFor();
 const preferences=JSON.parse(db.prepare("SELECT preferences FROM accounts WHERE id='resident'").get().preferences);
 assert.ok(!preferences.alertCategories.includes('Crime'));assert.ok(!preferences.alertSeverities.includes('urgent'));
 const insert=db.prepare("INSERT INTO notifications(account,kind,body,created) VALUES('resident',?,?,?)");
 const tick=async()=>{
  const response=page.waitForResponse(r=>r.url().includes('notifications?stream=1&after='));
  await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
  await response;
 };
 insert.run('Announcement','First ordinary alert',at);
 await tick();await page.locator('#toast').getByText('First ordinary alert').waitFor();
 insert.run('Announcement','Delayed ordinary alert',at+1);
 await tick();assert.equal(await page.locator('#toast').innerText(),'First ordinary alert');
 insert.run('Emergency warning','Earlier essential fixture',at+2);
 insert.run('Announcement','Newer ordinary fixture',at+3);
 await tick();await page.locator('#toast').getByText('Earlier essential fixture').waitFor();
 await page.clock.setFixedTime(at+21000);
 await tick();await page.locator('#toast').getByText('নতুন বিজ্ঞপ্তি · 2').waitFor();
 await page.locator('[name=mode]').selectOption('silent');
 await page.getByRole('button',{name:'পছন্দ সংরক্ষণ করুন'}).click();
 await page.getByText('পছন্দ সংরক্ষিত হয়েছে।').waitFor();
 insert.run('Evacuation','Muted evacuation fixture',at+21001);
 insert.run('Announcement','Muted ordinary fixture',at+21002);
 await tick();await page.locator('#toast').getByText('Muted evacuation fixture').waitFor();
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
});

test('D9 Edge hands public and signed-in 999 activations to a recording protocol handler',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 const sink='https://dialer.test',received=[];
 // Route the entire test-only origin inside Playwright. The handler has no telephony or external network access.
 await page.route(sink+'/**',route=>{
  const endpoint=new URL(route.request().url());
  if(endpoint.pathname==='/received')received.push(endpoint.searchParams.get('uri'));
  return route.fulfill({contentType:'text/html',body:endpoint.pathname==='/install'?
   '<button>Install test dialer</button><script>document.querySelector("button").onclick=()=>navigator.registerProtocolHandler("tel",location.origin+"/received?uri=%s")</script>':'Recorded'});
 });
 const cdp=await context.newCDPSession(page);
 await cdp.send('Page.setRPHRegistrationMode',{mode:'autoAccept'});
 await page.goto(sink+'/install');await page.getByRole('button').click();
 // Prove native browser protocol translation from the application origin using an EMPTY number first.
 // A failed probe stops the test before any HELPER emergency link can be activated.
 await page.route(url+'/dialer-probe',r=>r.fulfill({contentType:'text/html',body:'<a href="tel:">Probe empty number</a>'}));
 await page.goto(url+'/dialer-probe');
 async function handoff(link,uri,keyboard=false){
  assert.equal(await link.getAttribute('href'),uri);
  const n=received.length;
  const navigation=page.waitForURL(u=>u.origin===sink&&u.pathname==='/received'&&u.searchParams.get('uri')===uri);
  if(keyboard)await link.focus();
  await Promise.all([navigation,keyboard?link.press('Enter'):link.click()]);
  assert.deepEqual(received.slice(n),[uri]);
 }
 await handoff(page.getByRole('link'),'tel:');
 await visit(page,null,'/');await handoff(page.locator('#contacts .call'),'tel:999');
 await visit(page,null,'/directory.html');await handoff(page.locator('#entries a[href="tel:999"]'),'tel:999');
 await visit(page,null,'/directory.html');await page.locator('.qg-launch').click();
 await page.locator('#qg-panel select').selectOption('bn');await handoff(page.locator('.qg-call'),'tel:999',true);
 await page.route('**/api/v2/directory',r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"Fixture outage"}'}),{times:1});
 await visit(page,null,'/directory.html');await page.getByText(/The directory is unavailable/).waitFor();
 await handoff(page.locator('.hotline'),'tel:999');
 await visit(page,null,'/workspace.html#signin');await handoff(page.locator('.hotline'),'tel:999');
 await visit(page,'resident','/workspace.html#services');await handoff(page.locator('#service-list a[href="tel:999"]'),'tel:999');
 assert.deepEqual(received,['tel:',...Array(6).fill('tel:999')]);
});

test('G11 agency controls render scoped historical summaries and the rounded Leaflet centroid',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 for(const [who,area,total,lat,lon,crime] of [['fire-desk','Badda',6,23.76,90.38,0],['police-desk','Police area',5,20,80,5]]){
  await visit(page,who,'/workspace.html#staff');
  const history=page.locator('section').filter({has:page.getByRole('heading',{name:'Historical patterns',exact:true})});
  await history.getByText(new RegExp(area+' · '+total+' verified reports','i')).waitFor();
  const text=await history.innerText();assert.doesNotMatch(text,/Tejgaon/i);
  if(who==='fire-desk'){assert.match(text,/Kalshi · 5 verified reports/i);assert.doesNotMatch(text,/Police area/i);}
  else assert.doesNotMatch(text,/Kalshi|Badda/i);
  const circle=page.locator('#riskmap path.leaflet-interactive');await circle.waitFor();assert.equal(await circle.count(),1);
  const actual=await page.evaluate(async()=>{
   const {state}=await import('/ui.mjs'),positions=[];
   state.map.eachLayer(layer=>{if(layer instanceof L.Circle){const {lat,lng}=layer.getLatLng();positions.push([lat,lng]);}});
   return positions;
  });
  assert.deepEqual(actual,[[lat,lon]]);await circle.click();
  await page.locator('.leaflet-popup-content').getByText(new RegExp(area+' · '+crime+' verified crime reports','i')).waitFor();
 }
 await visit(page,'resident','/workspace.html#staff');await page.getByRole('heading',{name:'Agency workspace'}).waitFor();
 assert.equal(await page.getByRole('heading',{name:'Historical patterns'}).count(),0);assert.equal(await page.locator('#riskmap').count(),0);
});

test('J3 Settings uploads, decodes, replaces and reloads owner-specific PNG and JPEG images',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 await visit(page,'resident','/workspace.html#settings');
 const form=page.locator('#picture'),picture=form.getByAltText('Your profile picture');
 await form.waitFor();assert.equal(await picture.count(),0);
 async function imageFile(width,height,type,color){
  const data=await page.evaluate(({width,height,type,color})=>{
   const c=document.createElement('canvas');c.width=width;c.height=height;
   const g=c.getContext('2d');g.fillStyle=color;g.fillRect(0,0,width,height);
   return c.toDataURL(type).split(',')[1];
  },{width,height,type,color});
  return {name:'fixture.'+(type==='image/png'?'png':'jpg'),mimeType:type,buffer:Buffer.from(data,'base64')};
 }
 async function upload(file,expected){
  await form.locator('input[type=file]').setInputFiles(file);
  const response=page.waitForResponse(r=>new URL(r.url()).pathname==='/api/v2/avatar'&&r.request().method()==='POST');
  await Promise.all([response.then(r=>assert.equal(r.status(),expected)),form.getByRole('button',{name:'Update picture'}).click()]);
 }
 async function displayed(file,width,height){
  await page.waitForFunction(([w,h])=>{const i=document.querySelector('#picture img');return i?.complete&&i.naturalWidth===w&&i.naturalHeight===h;},[width,height]);
  await picture.evaluate(i=>i.decode());const res=await page.request.get(url+'/api/v2/avatar');
  assert.equal(res.headers()['content-type'],file.mimeType);assert.deepEqual(await res.body(),file.buffer);
 }
 const png=await imageFile(2,3,'image/png','red'),jpeg=await imageFile(4,2,'image/jpeg','blue');
 await upload(png,200);await displayed(png,2,3);await page.reload();await displayed(png,2,3);
 await upload(jpeg,200);await displayed(jpeg,4,2);
 await upload({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('not an image')},415);
 await form.getByRole('alert').getByText(/JPEG or PNG/).waitFor();await displayed(jpeg,4,2);await page.reload();await displayed(jpeg,4,2);
 await visit(page,'fire-desk','/workspace.html#settings');await form.waitFor();assert.equal(await picture.count(),0);
 await upload(png,200);await displayed(png,2,3);
 await visit(page,'resident','/workspace.html#settings');await displayed(jpeg,4,2);
});

test('G10 case map shows only authorized current route estimates and recovers from map-data failure',async t=>{
 const page=await context.newPage();t.after(()=>page.close());
 const {id}=await (async()=>{
  await visit(page,'resident','/workspace.html#mine');
  const response=await page.request.post(url+'/api/v2/cases',{data:{title:'Route fixture',details:'Smoke near the route fixture station',category:'Fire',area:'Mirpur',lat:23.8,lon:90.4,visibility:'authority'}});
  assert.equal(response.status(),201);return response.json();
 })();
 const route='/workspace.html#case/'+id, endpoint=url+'/api/v2/cases/'+id;
 const post=async(who,action,data)=>{
  const r=await page.request.post(endpoint+'/'+action,{data,headers:{Cookie:'helper_session='+tokens[who]}});
  assert.equal(r.status(),200,await r.text());
 };
 await post('fire-desk','verify',{result:'valid'});
 for(const [person,lat,lon] of [['route-one',23.71,90.31],['route-two',23.73,90.33]]){
  await post('fire-desk','assign',{responder:person});
  await post(person,'position',{lat,lon});
 }
 const paths=page.locator('#detail-map path[stroke-dasharray]');
 const readPaths=()=>page.evaluate(async()=>{
  const {state}=await import('/ui.mjs'),lines=[];
  state.map.eachLayer(layer=>{if(layer instanceof L.Polyline)lines.push(layer.getLatLngs().map(p=>[p.lat,p.lng]));});
  return lines.sort((a,b)=>a[0][0]-b[0][0]);
 });
 for(const [width,who] of [[390,'fire-desk'],[1440,'route-one']]){
  await page.setViewportSize({width,height:900});await visit(page,who,route);
  const payload=await (await page.request.get(endpoint)).json();
  assert.equal(payload.staff,true,JSON.stringify(payload));
  assert.equal(payload.responders.filter(r=>r.lat!=null).length,2,JSON.stringify(payload.responders));
  await paths.first().waitFor();
  assert.deepEqual(await readPaths(),[[[23.71,90.31],[23.8,90.4]],[[23.73,90.33],[23.8,90.4]]]);
  await page.getByText(/Dashed lines show straight-line/).waitFor();
  await page.getByText(/Base map tiles unavailable/).waitFor();
  assert.equal(await page.locator('#detail-map .leaflet-marker-icon').count(),3);
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
 }
 await visit(page,'resident',route);await page.locator('#detail-map .leaflet-marker-icon').first().waitFor();
 assert.equal(await paths.count(),0);
 await visit(page,'police-desk',route);await page.getByText('Case unavailable.',{exact:true}).waitFor();
 assert.equal(await paths.count(),0);
 const denied=await page.request.get(endpoint);assert.equal(denied.status(),404);
 const nearby=await (async()=>{
  db.prepare("UPDATE incident_cases SET visibility='nearby' WHERE report_id=?").run(id);
  db.exec(`UPDATE accounts SET preferences='{"area":"Mirpur"}' WHERE id='police-desk'`);
  const r=await page.request.get(endpoint);assert.equal(r.status(),200);return r.json();
 })();
 assert.equal(nearby.responders,undefined);assert.equal(nearby.staff,undefined);
 await page.reload();await page.locator('#detail-map .leaflet-marker-icon').waitFor();assert.equal(await paths.count(),0);
 await visit(page,'fire-desk',route);await paths.first().waitFor();
 await page.route(endpoint,r=>r.fulfill({status:503,contentType:'application/json',body:'{"error":"Fixture outage"}'}),{times:1});
 const refresh=async()=>{
  await page.waitForFunction(async()=>typeof (await import('/ui.mjs')).state.refresh==='function');
  await page.evaluate(async()=>{const {state}=await import('/ui.mjs');await state.refresh().catch(()=>{});});
 };
 await refresh();await page.getByText(/Case map update unavailable/).waitFor();assert.equal(await paths.count(),0);
 await refresh();await paths.first().waitFor();
 // A duplicate origin is drawn once. A coincident incident/position produces no line.
 await post('route-two','position',{lat:23.71,lon:90.31});await refresh();assert.equal(await paths.count(),1);
 await post('route-two','position',{lat:23.8,lon:90.4});
 db.prepare("UPDATE assignments SET seen=? WHERE report=? AND responder='route-one'").run(Date.now()-120001,id);
 await refresh();assert.equal(await paths.count(),0);
 await page.getByText(/Route estimate unavailable/).waitFor();
 await post('route-one','position',{lat:23.71,lon:90.31});await refresh();assert.equal(await paths.count(),1);
 db.prepare("UPDATE assignments SET lat=91 WHERE report=? AND responder='route-one'").run(id);
 await refresh();assert.equal(await paths.count(),0);
 assert.equal((await (await page.request.get(endpoint)).json()).responders.find(x=>x.responder==='route-one').lat,null);
 db.prepare('UPDATE reports SET lat=NULL WHERE id=?').run(id);
 await refresh();assert.equal(await paths.count(),0);
 db.prepare('UPDATE reports SET lat=23.8 WHERE id=?').run(id);
 await post('route-one','position',{lat:23.71,lon:90.31});await refresh();assert.equal(await paths.count(),1);
 const other=await page.request.post(url+'/api/v2/cases',{
  headers:{Cookie:'helper_session='+tokens.resident},
  data:{title:'Second route fixture',details:'Private report with no responders assigned',category:'Fire',area:'Mirpur',lat:23.83,lon:90.43}
 });
 assert.equal(other.status(),201);
 await page.goto(url+'/workspace.html#case/'+(await other.json()).id);
 await page.getByRole('heading',{name:'Second route fixture'}).waitFor();
 assert.equal(await readPaths().then(lines=>lines.length),0);
 await page.goto(url+route);await paths.first().waitFor();
 await post('fire-desk','status',{stage:'Resolved'});await refresh();assert.equal(await paths.count(),0);
});
