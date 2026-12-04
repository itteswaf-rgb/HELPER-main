import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {Readable} from 'node:stream';import {randomBytes} from 'node:crypto';
import {openDatabase,root} from './local-db.mjs';import worker from '../worker.mjs';import {password,uid,now} from '../platform/core.mjs';import {maintenance} from '../platform/api.mjs';import {drain} from '../platform/delivery.mjs';
import {localEvidence,staticAssets} from './local-storage.mjs';
const folder=path.resolve(process.env.HELPER_DEV_DATA||path.join(root,'.helper-local'));fs.mkdirSync(folder,{recursive:true});const db=openDatabase(path.join(folder,'helper.sqlite'));
function localSecret(name,required=false){
 const file=path.join(folder,name);
 if(!fs.existsSync(file)){
  if(required)throw Error('The existing database requires its original application key. Restore it from a trusted backup.');
  fs.writeFileSync(file,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});
 }
 if(!fs.lstatSync(file).isFile())throw Error('A local secret must be a regular file.');
 const value=fs.readFileSync(file,'utf8').trim();
 if(name==='app.key'&&value.length<32)throw Error('The local application key is invalid.');
 return value;
}
const existingKeyData=db.prepare(`SELECT EXISTS(SELECT 1 FROM accounts WHERE password<>'' OR document_enc IS NOT NULL OR totp_enc IS NOT NULL)
 OR EXISTS(SELECT 1 FROM delivery) OR EXISTS(SELECT 1 FROM case_requests) AS present`).first().present;
const env={DB:db,APP_SECRET:localSecret('app.key',existingKeyData),REVIEW_KEY:localSecret('review.key'),DEV_CAPTCHA:{verify:s=>s==='local-development'},DEV_DELIVERY:{send(channel,to,text){fs.appendFileSync(path.join(folder,'development-mailbox.jsonl'),JSON.stringify({channel,to,text,time:new Date().toISOString()})+'\n',{mode:0o600});return 'development';}}};
if(process.argv.includes('--admin')){
 const ident=process.env.HELPER_ADMIN_EMAIL,pw=process.env.HELPER_ADMIN_PASSWORD,phone=process.env.HELPER_ADMIN_PHONE;
 if(!ident||!pw||!phone)throw Error('Set HELPER_ADMIN_EMAIL, HELPER_ADMIN_PHONE and HELPER_ADMIN_PASSWORD first.');
 db.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,document_type,email_ok,phone_ok,identity_ok,created) VALUES(?,?,?,?,?,'super_admin','active','Local operator',1,1,1,?)").bind(uid(),'Local operator',ident.toLowerCase(),phone,await password(env,pw),now()).run();console.log('Local operator created.');process.exit(0);
}
env.EVIDENCE=localEvidence(path.join(folder,'evidence'));
env.ASSETS=staticAssets(path.join(root,'public'));
const port=Number(process.env.PORT||8787),origin='http://127.0.0.1:'+port;
// Stands in for the hosted cron trigger: retries queued work and applies retention policies.
function every(ms,task){let busy=false;const tick=async()=>{if(busy)return;busy=true;try{await task(env);}catch(e){console.error('HELPER background task failed',e.name);}finally{busy=false;}};setInterval(tick,ms).unref();tick();}
every(60000,maintenance);every(3000,drain);
http.createServer(async (incoming,res)=>{try{
 const host=incoming.headers.host;
 if(!['127.0.0.1:'+port,'localhost:'+port].includes(host)||!/^\/(?![\/\\])/.test(incoming.url)||incoming.url.includes('\\')){
  res.writeHead(421,{'Cache-Control':'no-store','Content-Type':'text/plain; charset=utf-8','X-Content-Type-Options':'nosniff'});
  res.end('Use the local HELPER address.');return;
 }
 const headers={...incoming.headers};delete headers['cf-connecting-ip'];
 const init={method:incoming.method,headers};if(!['GET','HEAD'].includes(incoming.method)){init.body=Readable.toWeb(incoming);init.duplex='half';}
 const req=new Request('http://'+host+incoming.url,init);
 const response=await worker.fetch(req,env,{waitUntil:p=>p.catch(()=>{})});
 res.writeHead(response.status,Object.fromEntries(response.headers));if(response.body)Readable.fromWeb(response.body).pipe(res);else res.end();
}catch{res.writeHead(500);res.end('Local server error.');}}).listen(port,'127.0.0.1',()=>console.log('HELPER '+origin+' · Development only. OTP messages go to '+path.join(folder,'development-mailbox.jsonl')));

