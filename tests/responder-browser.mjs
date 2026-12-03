import {chromium} from 'playwright-core';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {openDatabase,root} from '../tools/local-db.mjs';
import {issueSession} from '../platform/core.mjs';

const data=fs.mkdtempSync(path.join(os.tmpdir(),'helper-responder-ui-'));
const port=18995,url='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['--experimental-sqlite','tools/dev.mjs'],{cwd:root,env:{...process.env,PORT:String(port),HELPER_DEV_DATA:data},stdio:['ignore','pipe','inherit']});
let browser,db;
try{
 await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Disposable server stopped');})]);
 const DB=openDatabase(path.join(data,'helper.sqlite'));db=DB.raw;
 const env={DB,APP_SECRET:fs.readFileSync(path.join(data,'app.key'),'utf8')},cookies={};
 for(const [id,role] of [['dispatcher','supervisor'],['sender','responder'],['receiver','responder'],['resident','citizen']]){
  db.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,department,document_type,created) VALUES(?,?,?,?,?,?,'active','fire','fixture',?)").run(id,id,id+'@example.test',id,'fixture',role,Date.now());
  cookies[id]=(await issueSession(env,{id},'browser',false)).cookie.split(';')[0].slice('helper_session='.length);
 }
 db.exec("INSERT INTO teams VALUES('deskteam','fire','Duty team',1)");
 const fallback=await post('resident','cases',{category:'Fire',details:'Smoke outside the station',title:'Fallback fixture',area:'Mirpur',landmark:'Station'});
 for(let i=0;i<20;i++){
  const id='h-training-'+i,category=i%2?'Fire':'Crime';
  db.prepare("INSERT INTO reports VALUES(?,?,?,?,'Area','Station',?,'date','date','pending',NULL,NULL,'','')").run(id,id,category,id,i%2?'common signal smoke':'common signal theft');
  db.prepare("INSERT INTO incident_cases(report_id,owner,visibility,anonymous,severity,sos,stage,verified,department,created,changed) VALUES(?,'resident','authority',1,'routine',0,'Pending',1,'fire',1,1)").run(id);
 }
 async function post(who,route,body){
  const r=await fetch(url+'/api/v2/'+route,{method:'POST',headers:{Cookie:'helper_session='+cookies[who],'Content-Type':'application/json'},body:JSON.stringify(body)});const out=await r.json();assert.ok(r.ok,JSON.stringify(out));return out;
 }
 browser=await chromium.launch({executablePath:process.env.HELPER_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 for(const width of [390,1440]){
  const ctx=await browser.newContext({viewport:{width,height:900},timezoneId:'America/Los_Angeles'}),page=await ctx.newPage(),errors=[];
  page.setDefaultTimeout(8000);page.on('pageerror',e=>errors.push(e.message));await page.route(/openstreetmap/,r=>r.abort());
  const {id}=await post('resident','cases',{category:'Fire',details:'common signal reported',title:'Shift fixture '+width,area:'Mirpur',landmark:'Station'});
  const view=async(who,route)=>{
   await page.goto('about:blank');await ctx.addCookies([{url,name:'helper_session',value:cookies[who]}]);
   await page.goto(url+'/workspace.html#'+route);
  };
  const fit=async()=>assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Overflow at '+width);
  await view('resident','case/'+fallback.id);
  await page.locator('#facts').getByText(/No confidence score available/).waitFor();
  assert.ok(!(await page.locator('#facts').innerText()).includes('%'));
  assert.equal(await page.locator('#nav a[href="#responder"],#nav a[href="#staff"],#dispatch,#handover,#case-work form').count(),0);
  await view('resident','report');await page.locator('[name=details]').fill('zzznomatchingtokens');
  await page.locator('#suggest').click();await page.locator('#toast').getByText(/No confidence score available/).waitFor();
  assert.ok(!(await page.locator('#toast').innerText()).includes('%'));
  await view('dispatcher','case/'+id);
  await page.locator('#facts').getByText(/Model confidence [\d.]+% \(uncalibrated\)/).waitFor();
  await page.getByText('Low score flagged for human review at submission.').waitFor();
  await page.locator('#decision button').click();await page.locator('#verification').waitFor();
  await page.route('**/api/v2/responder',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Duty service unavailable.'})}),{times:1});
  await view('sender','responder');await page.getByRole('alert').getByText('Duty service unavailable.').waitFor();
  await page.getByRole('button',{name:'Retry loading assignments'}).click();
  await page.locator('#duty [name=status]').selectOption('off_duty');
  let release;const gate=new Promise(resolve=>{release=resolve;});
  await page.route('**/api/v2/responder/duty',async r=>{await gate;await r.continue();},{times:1});
  await page.locator('#duty button').click();
  try{await page.getByRole('button',{name:'Saving…'}).waitFor();assert.ok(await page.locator('#duty button').isDisabled());}finally{release();}
  await page.getByText('Duty status saved.').waitFor();
  await view('dispatcher','case/'+id);await page.getByText(/sender · Off duty/).waitFor();assert.equal(await page.locator('#dispatch option[value=sender]').count(),0);
  await view('sender','responder');await page.locator('#duty [name=status]').selectOption('available');await page.locator('#duty button').click();await page.getByText('Duty status saved.').waitFor();
  await view('dispatcher','case/'+id);
  await page.locator('#dispatch [name=responder]').selectOption('sender');await page.locator('#dispatch [name=team]').selectOption('deskteam');await page.locator('#dispatch button').click();
  await page.locator('#case-work').getByText('Pending · Duty team',{exact:true}).waitFor();
  await view('sender','responder');
  const work=page.locator('article').filter({has:page.getByRole('heading',{name:'Shift fixture '+width})});
  if(width===390){
   await post('sender','responder/duty',{status:'off_duty'});await work.getByRole('button',{name:'Accept assignment'}).click();
   await work.locator('[role=alert]').getByText(/has changed/).waitFor();assert.ok(await work.getByRole('button',{name:'Accept assignment'}).isEnabled());
   await post('sender','responder/duty',{status:'available'});
   await work.getByText('Reject assignment',{exact:true}).click();await work.getByLabel('Reason',{exact:true}).fill('Fixture coverage conflict');
   await work.getByRole('button',{name:'Confirm rejection'}).click();await page.getByText('Fixture coverage conflict',{exact:true}).waitFor();
   await view('dispatcher','case/'+id);await page.locator('#dispatch [name=responder]').selectOption('sender');await page.locator('#dispatch [name=team]').selectOption('deskteam');
   await page.locator('#dispatch button').click();await page.locator('#case-work').getByText('Pending · Duty team',{exact:true}).waitFor();
   await view('sender','responder');
  }
  await work.getByRole('button',{name:'Accept assignment'}).click();await work.getByText('Accepted · Duty team').waitFor();await fit();
  if(width===390){
   await view('dispatcher','case/'+id);
   const assignment=page.locator('#case-work article').filter({hasText:'Accepted · Duty team'});
   await assignment.getByText('Change assigned team').click();await assignment.locator('[name=team]').selectOption('');await assignment.getByRole('button',{name:'Save assigned team'}).click();
   await page.locator('#case-work').getByText('Accepted · Individual assignment',{exact:true}).waitFor();await view('sender','responder');
  }
  await work.getByRole('link',{name:'Open case'}).click();await page.locator('#handover [name=target]').selectOption('receiver');
  await page.locator('#handover [name=team]').selectOption('deskteam');await page.locator('#handover [name=reason]').fill('Cover shift '+width);await page.locator('#handover button').click();
  await page.locator('#case-work').getByText('Cover shift '+width).waitFor();
  await view('receiver','alerts');await page.locator('#notices article').filter({hasText:'handover awaits your decision'}).first().getByRole('link',{name:'Responder duty'}).click();
  const transfer=page.locator('article').filter({hasText:'Cover shift '+width});await transfer.getByRole('button',{name:'Accept handover'}).click();
  await work.getByText('Accepted · Duty team').waitFor();await work.getByText('Record completion').click();
  await work.getByLabel('Outcome').selectOption('referred');await work.getByLabel('Completion notes').fill('Referred fixture '+width);
  await work.getByRole('button',{name:'Save completion'}).click();await page.getByText('Referred fixture '+width,{exact:true}).waitFor();
  if(width===390)await page.route('**/api/v2/staff/performance',r=>r.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'Metrics unavailable.'})}),{times:1});
  await view('dispatcher','staff');
  if(width===390){await page.getByText('Metrics unavailable.',{exact:true}).waitFor();await page.getByRole('button',{name:'Retry report'}).click();}
  const filter=page.locator('#performance-filter');
  try{await filter.waitFor();}catch(e){console.error('Staff screen:',await page.locator('#view').innerText());throw e;}
  await filter.locator('select[name=team]').selectOption('deskteam');await filter.locator('select[name=responder]').selectOption('receiver');
  const days=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Dhaka'}),range=db.prepare("SELECT min(offered) AS earliest,max(offered) AS latest FROM responder_work WHERE responder='receiver'").get();
  await filter.getByLabel('From date (Dhaka)').fill(days.format(range.earliest));await filter.getByLabel('Through date (Dhaka)').fill(days.format(range.latest));
  const filtered=page.waitForResponse(r=>r.url().includes('staff/performance?')&&r.url().includes('receiver'));await filter.getByRole('button').click();await filtered;
  const row=page.locator('#performance-results details').filter({hasText:'receiver'});await row.locator('summary').click();
  await row.getByText(new RegExp('Accepted '+(width===390?1:2)+' · Rejected 0 · Completed '+(width===390?1:2))).waitFor();
  await fit();assert.deepEqual(errors,[]);await ctx.close();console.log('PASS integrated responder workflow at '+width+'px');
 }
}finally{await browser?.close();db?.close();server.kill();}
