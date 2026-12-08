import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import {chromium} from 'playwright-core';
import worker from '../worker.mjs';
import {issueSession,password} from '../platform/core.mjs';
import {openDatabase,root} from '../tools/local-db.mjs';

test('virtual passkeys sign in and cannot complete across credential or session revocation',async t=>{
 const DB=openDatabase(),env={DB,APP_SECRET:'disposable virtual passkey fixture secret'};
 t.after(()=>DB.raw.close());
 const id='passkey-fixture',origin='https://helper.test',pw='Disposable passkey password 2026';
 DB.raw.prepare("INSERT INTO accounts(id,name,email,phone,password,status,document_type,created) VALUES(?,'Fixture','passkey@fixture.invalid','fixture',?,'active','fixture',?)")
  .run(id,await password(env,pw),Date.now());
 const session=await issueSession(env,{id},'fixture',false),cookie=session.cookie.split(';')[0];
 const browser=await chromium.launch({executablePath:process.env.HELPER_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
 t.after(()=>browser.close());
 const page=await browser.newPage();
 await page.route('**/*',route=>{
  const target=new URL(route.request().url());
  if(target.origin!==origin)return route.abort();
  if(target.pathname==='/vendor/passkeys.js')return route.fulfill({path:path.join(root,'public','vendor','passkeys.js'),contentType:'text/javascript'});
  return route.fulfill({contentType:'text/html',body:'<!doctype html><script src="/vendor/passkeys.js"></script>'});
 });
 await page.goto(origin);
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('WebAuthn.enable');
 await cdp.send('WebAuthn.addVirtualAuthenticator',{options:{protocol:'ctap2',transport:'internal',
  hasResidentKey:true,hasUserVerification:true,isUserVerified:true,automaticPresenceSimulation:true}});

 const api=(route,body,token)=>worker.fetch(new Request(origin+'/api/v2/passkeys/'+route,{
  method:'POST',headers:{'Content-Type':'application/json',...(token?{Cookie:token}:{})},body:JSON.stringify(body)
 }),env);
 async function start(register){
  const result=await api(register?'enroll-start':'login-start',register?{currentPassword:pw}:{},register?cookie:null);
  assert.equal(result.status,200);
  const {id,options}=await result.json();
  const response=await page.evaluate(({register,options})=>register
   ?window.SimpleWebAuthnBrowser.startRegistration({optionsJSON:options})
   :window.SimpleWebAuthnBrowser.startAuthentication({optionsJSON:options}),{register,options});
  return {id,response,...(register?{currentPassword:pw}:{})};
 }
 const enrolled=await start(true);
 assert.equal((await api('enroll-finish',enrolled,cookie)).status,200);
 assert.equal((await api('enroll-finish',enrolled,cookie)).status,400);
 const proof=await start(false);
 const signed=await api('login-finish',proof);
 assert.equal(signed.status,200);
 assert.match(signed.headers.get('Set-Cookie'),/^helper_session=/);
 assert.equal((await api('login-finish',proof)).status,400);

 const prepare=DB.prepare.bind(DB);
 const revokeAt=(pattern,sql)=>{
  DB.prepare=(query,...args)=>{
   if(pattern.test(query)){DB.prepare=prepare;DB.raw.prepare(sql).run(id);}
   return prepare(query,...args);
  };
 };
 const beforeRemoval=await start(false);
 const sessionCount=()=>DB.raw.prepare('SELECT count(*) AS n FROM sessions WHERE account=?').get(id).n;
 const prior=sessionCount();
 revokeAt(/^INSERT INTO sessions\(/,'DELETE FROM public_keys WHERE account=?');
 assert.equal((await api('login-finish',beforeRemoval)).status,401);
 assert.equal(sessionCount(),prior);

 const beforeRevocation=await start(true);
 revokeAt(/^INSERT INTO public_keys /,'UPDATE sessions SET revoked=1 WHERE account=?');
 assert.equal((await api('enroll-finish',beforeRevocation,cookie)).status,409);
 assert.equal(DB.raw.prepare('SELECT count(*) AS n FROM public_keys WHERE account=?').get(id).n,0);
});
