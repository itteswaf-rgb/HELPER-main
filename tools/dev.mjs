import fs from 'node:fs';import path from 'node:path';import http from 'node:http';import {Readable} from 'node:stream';import {randomBytes} from 'node:crypto';
import {openDatabase,root} from './local-db.mjs';import worker from '../worker.mjs';import {password,uid,now} from '../platform/core.mjs';import {maintenance} from '../platform/api.mjs';import {drain} from '../platform/delivery.mjs';
const folder=path.resolve(process.env.HELPER_DEV_DATA||path.join(root,'.helper-local'));fs.mkdirSync(folder,{recursive:true});const db=openDatabase(path.join(folder,'helper.sqlite'));
function localSecret(name){const p=path.join(folder,name);if(!fs.existsSync(p))fs.writeFileSync(p,randomBytes(32).toString('hex'),{flag:'wx',mode:0o600});return fs.readFileSync(p,'utf8').trim();}
const env={DB:db,APP_SECRET:localSecret('app.key'),REVIEW_KEY:localSecret('review.key'),DEV_CAPTCHA:{verify:s=>s==='local-development'},DEV_DELIVERY:{send(channel,to,text){fs.appendFileSync(path.join(folder,'development-mailbox.jsonl'),JSON.stringify({channel,to,text,time:new Date().toISOString()})+'\n',{mode:0o600});return 'development';}}};
if(process.argv.includes('--admin')){
 const ident=process.env.HELPER_ADMIN_EMAIL,pw=process.env.HELPER_ADMIN_PASSWORD,phone=process.env.HELPER_ADMIN_PHONE;
 if(!ident||!pw||!phone)throw Error('Set HELPER_ADMIN_EMAIL, HELPER_ADMIN_PHONE and HELPER_ADMIN_PASSWORD first.');
 db.prepare("INSERT INTO accounts(id,name,email,phone,password,role,status,document_type,email_ok,phone_ok,identity_ok,created) VALUES(?,?,?,?,?,'super_admin','active','Local operator',1,1,1,?)").bind(uid(),'Local operator',ident.toLowerCase(),phone,await password(env,pw),now()).run();console.log('Local operator created.');process.exit(0);
}
const media=path.join(folder,'evidence');fs.mkdirSync(media,{recursive:true});env.EVIDENCE={put:(k,b)=>fs.promises.writeFile(path.join(media,k),b),delete:k=>fs.promises.rm(path.join(media,k),{force:true}),get:async k=>{try{const b=await fs.promises.readFile(path.join(media,k));return {arrayBuffer:()=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)};}catch{return null;}}};
const mime={'.html':'text/html; charset=utf-8','.mjs':'text/javascript','.js':'text/javascript','.css':'text/css','.png':'image/png','.svg':'image/svg+xml','.woff2':'font/woff2'};
const assetRoot=path.join(root,'public');env.ASSETS={async fetch(req){const url=new URL(req.url);const p=path.resolve(assetRoot,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!p.startsWith(assetRoot+path.sep)||!fs.existsSync(p)||!fs.statSync(p).isFile())return new Response('Not found',{status:404});return new Response(fs.readFileSync(p),{headers:{'Content-Type':mime[path.extname(p)]||'application/octet-stream','X-Content-Type-Options':'nosniff','Referrer-Policy':'strict-origin-when-cross-origin'}});}};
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

