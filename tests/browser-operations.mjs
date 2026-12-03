// Browser checks for the new screens, using disposable data.
import {spawn} from 'node:child_process';import {once} from 'node:events';import fs from 'node:fs';import os from 'node:os';import path from 'node:path';import assert from 'node:assert/strict';
import {fileURLToPath} from 'node:url';const root=fileURLToPath(new URL('../',import.meta.url));const {chromium}=await import('playwright-core');const {openDatabase}=await import('../tools/local-db.mjs');const {issueSession,password}=await import('../platform/core.mjs');
const data=fs.mkdtempSync(path.join(os.tmpdir(),'helper-ui-')),url='http://127.0.0.1:18991',shots=process.env.HELPER_SCREENSHOTS;
const child=spawn(process.execPath,['--experimental-sqlite','tools/dev.mjs'],{cwd:root,env:{...process.env,PORT:'18991',HELPER_DEV_DATA:data},stdio:['ignore','pipe','inherit']});let browser;const errors=[];
try{await once(child.stdout,'data');const db=openDatabase(data+'/helper.sqlite'),env={DB:db,APP_SECRET:fs.readFileSync(data+'/app.key','utf8')},tok={};
for(const [i,[id,role]] of [['resident','citizen'],['operator','super_admin']].entries()){db.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,document_type,identity_ok,email_ok,phone_ok,preferences,created) VALUES(?,?,?,?,?,?,'active','test',1,1,1,'{\"area\":\"Mirpur\"}',?)").bind(id,id,id+'@helper.test','+880171000003'+i,await password(env,'Only-in-test-123'),role,Date.now()).run();tok[id]=(await issueSession(env,{id},'ui',false)).cookie.split(';')[0].slice(15);}
browser=await chromium.launch({executablePath:process.env.HELPER_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
if(shots)fs.mkdirSync(shots,{recursive:true});
for(const width of [390,1440]){const ctx=await browser.newContext({viewport:{width,height:900},acceptDownloads:true}),page=await ctx.newPage();page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));await page.route(/openstreetmap/,r=>r.abort());
const fit=async n=>{assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),n+' overflow '+width);if(shots)await page.screenshot({path:shots+'/'+width+'-'+n+'.png',fullPage:true});};
const as=async who=>{await page.goto('about:blank');await ctx.addCookies([{url,name:'helper_session',value:tok[who]}]);};
await as('operator');await page.goto(url+'/workspace.html#staff');const svc=page.locator('#svc');await svc.waitFor();await page.locator('#system').getByText('Last maintenance').waitFor();
await svc.locator('[name=name]').fill('Fixture station '+width);await svc.locator('[name=source]').fill('https://example.test/c');await svc.locator('[name=area]').fill('Mirpur');await svc.locator('[name=phone]').fill('01234');await svc.locator('[name=lat]').fill('23.8041');await svc.locator('[name=lon]').fill('90.3667');await svc.locator('button').click();await page.getByText('Directory contact published.').waitFor();
await page.locator('#people-search [name=q]').fill('resident');await page.locator('#people-search button').click();await page.locator('#people-results').getByText('resident@helper.test').waitFor();
await as('resident');await page.goto(url+'/workspace.html#report');await page.locator('[name=title]').fill('UI fixture '+width);await page.locator('[name=details]').fill('Smoke observed at the stand '+width);await page.locator('[name=area]').fill('Mirpur');await page.locator('[name=landmark]').fill('Stand');await page.getByRole('button',{name:'Submit incident report'}).click();await page.getByRole('link',{name:'Open case'}).click();
await page.locator('#feedback [name=target]').selectOption('scam');await page.locator('#feedback textarea').fill('Fixture scam note '+width);await page.locator('#feedback button').click();await page.getByText('Saved.').waitFor();
await page.locator('#update [name=kind]').selectOption('human review');await page.locator('#update textarea').fill('Please review '+width);await page.locator('#update button').click();await page.locator('#timeline').getByText('Please review '+width).waitFor();
await page.goto(url+'/workspace.html#services');await page.locator('#service-list').getByText('Fixture station '+width).waitFor();await page.locator('#service-map .leaflet-marker-icon').first().waitFor();await fit('services');
await page.goto(url+'/workspace.html#alerts');await page.locator('#notices article').first().waitFor();await page.locator('#read-all').click();await page.waitForFunction(()=>!document.querySelector('[data-read]'));await fit('alerts');
await page.goto(url+'/workspace.html#settings');const ex=page.locator('#export');await ex.locator('input').fill('Only-in-test-123');const [dl]=await Promise.all([page.waitForEvent('download'),ex.locator('button').click()]);const json=JSON.parse(fs.readFileSync(await dl.path()));assert.ok(json.reports.length);await fit('settings');
await as('operator');await page.goto(url+'/workspace.html#staff');await page.getByText('Fixture scam note '+width).waitFor();await page.getByText('Please review '+width).first().waitFor();
const item=page.locator('.item',{hasText:'Fixture scam note '+width});await item.locator('summary').click();await item.locator('[name=note]').fill('Checked');await item.locator('button').click();await page.locator('.item',{hasText:'Fixture scam note '+width}).getByText('upheld').first().waitFor();await fit('staff');
console.log('PASS new screens at '+width);await ctx.close();}
// Deliberately use a browser timezone different from the application's timezone.
const ctx=await browser.newContext({timezoneId:'America/Los_Angeles'}),page=await ctx.newPage();
page.setDefaultTimeout(8000);
page.on('pageerror',e=>errors.push(e.message));
await page.route(/openstreetmap/,r=>r.abort());
async function signAs(who){
 await page.goto('about:blank');
 await ctx.addCookies([{url,name:'helper_session',value:tok[who]}]);
}
const instants=[
 '2026-12-01T23:59:00','2026-12-02T00:00:00','2026-12-02T01:00:00',
 '2026-12-02T23:59:00','2026-12-02T23:59:59.999','2026-12-03T00:00:00'
];
for(const [i,local] of instants.entries()){
 const id='h-boundary-'+i,ms=Date.parse(local+'+06:00'),iso=new Date(ms).toISOString();
 db.raw.prepare("INSERT INTO reports (id,receipt,category,title,area,landmark,details,occurred,updated,state,lat,lon,reference,contact) VALUES(?,?,'Fire',?,'Mirpur','Station','Calendar fixture',?,?,'pending',23.8,90.4,'','')").run(id,id,'Dhaka boundary '+i,iso,iso);
 db.raw.prepare("INSERT INTO incident_cases (report_id,owner,visibility,anonymous,severity,sos,stage,verified,department,created,changed) VALUES(?,'resident','nearby',1,'routine',0,'Pending',1,'fire',?,?)").run(id,ms,ms);
}
await signAs('resident');
for(const route of ['mine','nearby']){
 await page.goto(url+'/workspace.html#'+route);
 const filters=page.locator('#filters');
 await page.locator('#results .item').filter({hasText:'Dhaka boundary 2'}).getByText(/2 Dec 2026, 01:00/).waitFor();
 await filters.locator('[name=q]').fill('Dhaka boundary');
 const seen=[];
 let previousSince=null;
 for(const [day,indices] of [['2026-12-01',[0]],['2026-12-02',[1,2,3,4]],['2026-12-03',[5]]]){
  await filters.locator('[name=from]').fill(day);
  await filters.locator('[name=to]').fill(day);
  const reply=page.waitForResponse(r=>{
   const target=new URL(r.url()),params=target.searchParams;
   return target.pathname==='/api/v2/cases' && params.get('q')==='Dhaka boundary' && params.get('since')!==previousSince;
  });
  await filters.getByRole('button',{name:'Apply filters'}).click();
  const response=await reply;
  previousSince=new URL(response.url()).searchParams.get('since');
  const ids=(await response.json()).items.map(row=>row.id).sort();
  const expected=indices.map(i=>'h-boundary-'+i);
  assert.deepEqual(ids,expected,route+' on '+day);
  await page.waitForFunction(expectedIds=>JSON.stringify([...document.querySelectorAll('#results h3 a')].map(a=>a.hash.slice(6)).sort())===JSON.stringify(expectedIds),expected);
  if(route==='nearby')assert.equal(await page.locator('#map .leaflet-marker-icon').count(),ids.length);
  seen.push(...ids);
 }
 assert.equal(new Set(seen).size,instants.length);
 assert.equal(seen.length,instants.length);
}
console.log('PASS Dhaka calendar boundaries in My reports and Nearby map');

const reviewed=db.raw.prepare("SELECT id FROM reports WHERE title='UI fixture 390'").get().id;
const caseUrl=url+'/workspace.html#case/'+reviewed;
await signAs('operator');
await page.goto(caseUrl);
await page.locator('#decision [name=result]').selectOption('false');
await page.locator('#decision button').click();
await page.locator('#stage').getByText('False / Needs Review',{exact:true}).waitFor();
await signAs('resident');
await page.goto(caseUrl);
await page.locator('#update [name=kind]').selectOption('human review');
await page.locator('#update textarea').fill('Reconsideration browser fixture');
await page.locator('#update button').click();
await page.locator('#timeline').getByText('Reconsideration browser fixture').waitFor();
await signAs('operator');
await page.goto(url+'/workspace.html#staff');
await page.locator('.item').filter({hasText:'Reconsideration browser fixture'}).getByRole('link').click();
await page.locator('#decision [name=result]').selectOption('valid');
await page.locator('#decision button').click();
await page.locator('#stage').getByText('Pending',{exact:true}).waitFor();
await page.getByText('Verified',{exact:true}).waitFor();
assert.equal(await page.locator('#status [name=stage]').inputValue(),'Pending');
await page.goto(url+'/workspace.html#staff');
await page.getByRole('heading',{name:'Human review requests'}).waitFor();
assert.equal(await page.getByText('Reconsideration browser fixture').count(),0);
console.log('PASS reviewer reconsideration from the queue to verified case detail');
await ctx.close();
assert.deepEqual(errors,[]);db.raw.close();}finally{await browser?.close();child.kill();}
