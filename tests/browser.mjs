import {chromium} from 'playwright-core';import {spawn} from 'node:child_process';import {once} from 'node:events';import fs from 'node:fs';import path from 'node:path';import os from 'node:os';import assert from 'node:assert/strict';import {root,openDatabase} from '../tools/local-db.mjs';import {issueSession,password} from '../platform/core.mjs';
const data=fs.mkdtempSync(path.join(os.tmpdir(),'helper-browser-')),port=Number(process.env.HELPER_TEST_PORT||18987),url='http://127.0.0.1:'+port;
const child=spawn(process.execPath,['--experimental-sqlite','tools/dev.mjs'],{cwd:root,env:{...process.env,PORT:String(port),HELPER_DEV_DATA:data},stdio:['ignore','pipe','inherit']});let browser;const errors=[];
try{await Promise.race([once(child.stdout,'data'),once(child,'exit').then(()=>{throw Error('Server stopped');})]);
 const db=openDatabase(path.join(data,'helper.sqlite')),env={DB:db,APP_SECRET:fs.readFileSync(path.join(data,'app.key'),'utf8')};
 async function seed(id,role){db.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,document_type,identity_ok,email_ok,phone_ok,created) VALUES(?,?,?,?,?,?,'active','test',1,1,1,?)").bind(id,id,id+'@helper.test',id==='resident'?'+8801710000011':'+8801710000022',await password(env,'Only-in-test-123'),role,Date.now()).run();return (await issueSession(env,{id},'browser',false)).cookie.split(';')[0].slice(15);}
 const citizen=await seed('resident','citizen'),admin=await seed('operator','super_admin');
 const bin=process.env.HELPER_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe';browser=await chromium.launch({executablePath:bin,headless:true,args:['--disable-gpu','--no-first-run','--disable-background-networking']});
 const shots=process.env.HELPER_SCREENSHOTS;if(shots)fs.mkdirSync(shots,{recursive:true});
 for(const width of [390,1440]){const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:'reduce'}),page=await ctx.newPage();page.setDefaultTimeout(7000);page.on('pageerror',e=>errors.push(e.message));
 if(process.env.HELPER_TEST_IMPORT_ONLY==='1'){
 await ctx.addCookies([{url,name:'helper_session',value:admin}]);await page.goto(url+'/workspace.html#staff');const form=page.locator('#bulk');try{await form.waitFor();}catch(e){console.error('Import page errors',errors);console.error((await page.locator('body').innerText()).slice(0,1400));throw e;}
 assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Admin import viewport overflow at '+width);
 const suffix=String(width);const csv='name,email,phone,password,department,designation,office,document\nFixture Import,import'+suffix+'@helper.test,+88017000'+suffix.padStart(6,'0')+',Import-password-21,fire,Officer,Test office,TEST-'+suffix;
 await form.locator('input[type=file]').setInputFiles({name:'personnel.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});await form.getByRole('button',{name:'Import pending accounts'}).click();await form.locator('#import-result').getByText('Row 1 · pending').waitFor();
 const saved=db.prepare('SELECT status,department FROM accounts WHERE email=?').bind('import'+suffix+'@helper.test').first();assert.equal(saved.status,'pending');assert.equal(saved.department,'fire');assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Import result overflow at '+width);
 console.log('PASS admin CSV import and layout at '+width+'px');await ctx.close();continue;
 }
 async function visit(route,selector,name){await page.goto(url+route);await page.locator(selector).first().waitFor();assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),name+' overflow');if(shots)await page.screenshot({path:path.join(shots,width+'-'+name+'.png')});}
 await visit('/','#report','board');await page.getByRole('button',{name:'Report an incident'}).click();await page.locator('dialog[open]').waitFor();await page.keyboard.press('Escape');await visit('/directory.html','#entries a[href="tel:999"]','directory');await visit('/workspace.html#register','#register','register');await visit('/workspace.html#signin','#login','login');
 if(width===390){
 await page.goto(url+'/workspace.html#register');const f=page.locator('#register');await f.locator('[name=name]').fill('Browser Applicant');await f.locator('[name=email]').fill('browser@helper.test');await f.locator('[name=phone]').fill('+8801700000999');await f.locator('[name=password]').fill('Browser-password-77');await f.locator('[name=document]').fill('TEST-7719');await f.locator('button[type=submit]').click();await page.locator('#v-email').waitFor();
 async function code(channel,kind){for(let n=0;n<80;n++){const file=path.join(data,'development-mailbox.jsonl');if(fs.existsSync(file)){const msg=fs.readFileSync(file,'utf8').trim().split('\n').map(x=>JSON.parse(x)).filter(x=>x.channel===channel&&x.text.includes('HELPER '+kind+' code')).at(-1);if(msg)return msg.text.match(/code is (\d+)/)[1];}await new Promise(r=>setTimeout(r,50));}throw Error('Development OTP unavailable');}
 for(const channel of ['email','sms']){const v=page.locator('#v-'+channel);await v.locator('input').fill(await code(channel,'verify'));await v.locator('button').click();await v.getByText('Contact verified.').waitFor();}
 const applicant=db.prepare("SELECT id FROM accounts WHERE email='browser@helper.test'").first();
 const approved=await fetch(url+'/api/v2/staff/person',{method:'POST',headers:{Cookie:'helper_session='+admin,'Content-Type':'application/json'},body:JSON.stringify({id:applicant.id,action:'approve',note:'Fixture identity reviewed'})});assert.equal(approved.status,200);
 await page.goto(url+'/workspace.html#signin');await page.locator('[name=identifier]').fill('browser@helper.test');await page.locator('[name=password]').fill('Browser-password-77');await page.locator('#login button[type=submit]').click();await page.locator('#otp input').fill(await code('email','login'));await page.locator('#otp button').click();await page.getByRole('link',{name:'My reports',exact:true}).waitFor();
 }
 // Hold GPS callbacks until after a manual selection to exercise the real race.
 await page.addInitScript(() => {
   window.pendingGps = [];
   navigator.geolocation.getCurrentPosition = success => window.pendingGps.push(success);
 });
 async function selectPin(sos) {
   const map = page.locator('#pick-map-canvas');
   const status = page.locator('#gps-state');
   const toggle = page.getByRole('button', {name:'Choose on map'});
   await toggle.focus();
   await page.keyboard.press('Enter');
   await map.waitFor();
   assert.equal(await page.evaluate(() => pendingGps.length), 0);
   await page.getByRole('button', {name:'Use my location'}).click();
   assert.equal(await page.evaluate(() => pendingGps.length), 1);
   await map.click({position:{x:100,y:120}});
   const readPin = async () => {
     const match = (await status.innerText()).match(/Manually selected location: ([-\d.]+), ([-\d.]+)\./);
     assert.ok(match, 'selection announces coordinates');
     return match.slice(1).map(Number);
   };
   const clicked = await readPin();
   await page.evaluate(() => pendingGps.shift()({coords:{latitude:1, longitude:2, accuracy:10}}));
   assert.deepEqual(await readPin(), clicked);
   if (sos) {
     await page.locator('#clear-pin').click();
     assert.equal(await map.locator('.leaflet-marker-icon').count(), 0);
     await toggle.focus();
     await page.keyboard.press('Tab'); // Remove pin
     await page.keyboard.press('Tab'); // Map canvas
     assert.equal(await map.evaluate(el => el === document.activeElement), true);
     await page.keyboard.press('ArrowRight');
     const centre = page.getByRole('button', {name:'Use map centre'});
     for (let i=0; i<10 && !await centre.evaluate(el => el === document.activeElement); i++) {
       await page.keyboard.press('Tab');
     }
     assert.equal(await centre.evaluate(el => el === document.activeElement), true);
     await page.keyboard.press('Enter');
     const keyboardPin = await readPin();
     assert.ok(keyboardPin[1] > 90.4, 'arrow key moved the map east');
     return keyboardPin;
   }
   if (width === 390) {
     await page.locator('#clear-pin').click();
     assert.equal(await status.innerText(), 'Location removed.');
     assert.equal(await map.locator('.leaflet-marker-icon').count(), 0);
     return null;
   }
   return clicked;
 }
 async function submitCase(sos) {
   const pin = await selectPin(sos);
   const [response] = await Promise.all([
     page.waitForResponse(r => r.url() === url+'/api/v2/cases' && r.request().method() === 'POST'),
     page.getByRole('button',{name:sos?'Confirm and send SOS':'Submit incident report'}).click()
   ]);
   assert.equal(response.status(), 201);
   const payload = response.request().postDataJSON();
   assert.equal(payload.sos, sos);
   const {id} = await response.json();
   const row = db.prepare('SELECT lat,lon,sos,accuracy FROM reports JOIN incident_cases ON report_id=id WHERE id=?').bind(id).first();
   assert.equal(row.sos, Number(sos));
   assert.equal(row.accuracy, null);
   if (pin) {
     assert.ok(Math.abs(payload.lat-pin[0]) <= 0.000051 && Math.abs(payload.lon-pin[1]) <= 0.000051);
     assert.deepEqual([row.lat,row.lon], [payload.lat,payload.lon]);
   } else {
     assert.deepEqual([payload.lat,payload.lon,row.lat,row.lon], [undefined,undefined,null,null]);
   }
 }
 async function sign(token){await page.goto("about:blank");await ctx.addCookies([{url,name:'helper_session',value:token}]);}
 await sign(citizen);
 const locationConsent=await page.request.post(url+'/api/v2/preferences',{data:{location:'report'}});assert.equal(locationConsent.status(),200);
 await visit('/workspace.html#home','.hero h1','overview');await visit('/workspace.html#report','#report textarea','report');await page.locator('[name=title]').fill('Browser fixture report');await page.locator('[name=details]').fill('Smoke observed at the public bus stand.');await page.locator('[name=area]').fill('Mirpur');await page.locator('[name=landmark]').fill('Bus stand');await submitCase(false);await page.getByRole('link',{name:'Open case'}).click();await page.locator('#message').waitFor();await page.locator('#message textarea').fill('Private browser follow-up.');await page.locator('#message button').click();await page.locator('#message-list').getByText('Private browser follow-up.').waitFor();if(shots)await page.screenshot({path:path.join(shots,width+'-case.png')});if (width === 1440) {
   await visit('/workspace.html#sos','#report','sos');
   await page.getByText(/queues a check-in SMS to trusted contacts/).waitFor();
   await page.locator('[name=details]').fill('SOS browser fixture.');
   await page.locator('[name=area]').fill('Mirpur');
   await page.locator('#report input[required][type=checkbox]').check();
   await submitCase(true);
   await page.getByRole('link',{name:'Open case'}).waitFor();
 }
 await visit('/workspace.html#alerts','#notices article','alerts');await visit('/workspace.html#settings','#prefs','settings');await page.getByLabel(/Send a check-in SMS to trusted contacts/).waitFor();await sign(admin);await visit('/workspace.html#staff','#system p','admin');await page.locator('#bulk').waitFor();await visit('/workspace.html#desk','#filters','authority');await ctx.close();}
 assert.deepEqual(errors,[]);console.log(process.env.HELPER_TEST_IMPORT_ONLY==='1'?'PASS focused import checks, no browser JavaScript errors.':'PASS desktop and mobile board, registration, login, directory, report to receipt, case messaging, alerts, settings and staff screens.');db.raw.close();
}finally{await browser?.close();child.kill();}
