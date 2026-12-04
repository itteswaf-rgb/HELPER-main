import {Problem,demand,str,choice,email,phone,uid,now,one,st,run,seal,open,mac,password,validatePassword,issueSession,reply,throttle,throttleBucket,audit,publicUser,actor,credentialFilter,credentials,clearSession} from './core.mjs';
import {enqueue,wake,captcha,notice,requireDelivery} from './delivery.mjs';
const departments=['police','fire','medical','ambulance','army','disaster','other'];
function randomCode(){const a=new Uint32Array(1);do{crypto.getRandomValues(a);}while(a[0]>=4294000000);return String(a[0]%1000000).padStart(6,'0');}
function codeField(o){const code=str(o,'code',6,6);demand(/^\d{6}$/.test(code),400,'Enter a six-digit code.');return code;}
async function guardedAuthWrites(db,query,values,writes){
  const guard=st(db,'INSERT INTO operations_precondition(satisfied) SELECT EXISTS('+query+')',...values);
  try{await db.batch([guard,...writes]);}
  catch(error){
    if([error,error.cause].some(e=>String(e).includes('HELPER_OPERATIONS_CONFLICT')))throw new Problem(401,'Account security settings changed. Sign in again.');
    throw error;
  }
}
export async function challenge(env,u,purpose,channel,to,origin){
  const id=uid(),code=randomCode(),expires=now()+900000;
  const write=st(env.DB,'INSERT INTO challenges(id,account,purpose,digest,expires) VALUES(?,?,?,?,?) ON CONFLICT(account,purpose) DO UPDATE SET id=excluded.id,digest=excluded.digest,expires=excluded.expires,tries=0,used=0',id,u.id,purpose,await mac(env,id+'|'+code),expires);
  let msg='Your HELPER '+purpose.split(':')[0]+' code is '+code+'. It expires in 15 minutes.';
  if(purpose==='verify:email')msg+=' Open '+origin+'/workspace.html#verify/'+id+'/'+code+' to confirm.';
  const writes=[write,await enqueue(env,channel,to,msg,900000)];
  if(purpose.startsWith('login:'))await guardedAuthWrites(env.DB,'SELECT 1 FROM accounts WHERE '+credentialFilter,credentials(u),writes);
  else{
    const contact=channel==='email'?'email':'phone';
    await guardedAuthWrites(env.DB,'SELECT 1 FROM accounts WHERE id=? AND status=? AND '+contact+'=?',
      [u.id,purpose==='reset'?'active':'pending',to],writes);
  }
  return id;
}
async function consume(env,id,code,purposes){
  const item=await one(env.DB,'SELECT * FROM challenges WHERE id=? AND used=0 AND tries<5 AND expires>?',id,now());
  demand(item&&purposes.includes(item.purpose),400,'Code expired or invalid.');const hash=await mac(env,id+'|'+code);
  const r=await run(env.DB,'UPDATE challenges SET tries=tries+1,used=CASE WHEN digest=? THEN 1 ELSE 0 END WHERE id=? AND used=0 AND tries<5 AND expires>?',hash,id,now());
  demand(r.meta.changes&&hash===item.digest,400,'Code expired or invalid.');return item;
}
export async function createAccount(env,o){
  requireDelivery(env,'email','sms');
  demand(o.kind===undefined||['citizen','authority'].includes(o.kind),400,'Choose a valid account type.');
  const isStaff=o.kind==='authority', id=uid();
  const dept=isStaff?choice(o.department,departments,'department'):null;
  const doc=isStaff?'Employee ID':choice(o.document_type,['NID','Passport','Birth certificate'],'document type');
  const u={id,name:str(o,'name',2,100),email:email(o.email),phone:phone(o.phone)};
  const pw=await password(env,o.password);const docValue=await seal(env,str(o,'document',3,100));
  try{await run(env.DB,"INSERT INTO accounts(id,name,email,phone,password,role,department,designation,office,document_type,document_enc,created) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)",id,u.name,u.email,u.phone,pw,isStaff?'responder':'citizen',dept,isStaff?str(o,'designation',2,100):null,isStaff?str(o,'office',2,140):null,doc,docValue,now());}
  catch(e){if(String(e).includes('UNIQUE'))throw new Problem(409,'This email or phone number is already registered.');throw e;}return u;
}
export async function activate(env,id){await run(env.DB,"UPDATE accounts SET status='active' WHERE id=? AND status='pending' AND email_ok=1 AND phone_ok=1 AND identity_ok=1",id);}
export async function loginSuccess(env,req,u,remember){
  demand(u.status==='active',403,'The account is awaiting verification or has been suspended.');
  const device=(req.headers.get('User-Agent')||'Unknown device').slice(0,160);
  const known=await one(env.DB,'SELECT id FROM sessions WHERE account=? AND device=?',u.id,device);
  const session=await issueSession(env,u,device,remember,true);
  const changes=[st(env.DB,'UPDATE accounts SET last_login=?,failed=0,locked_until=0 WHERE id=?',now(),u.id),audit(env.DB,u,'login',u.id)];
  if(!known)changes.push(notice(env.DB,u.id,null,'security','New device sign-in: '+device),await enqueue(env,'email',u.email,'A new device signed in to HELPER. Review your sessions if this was unexpected.'));
  await env.DB.batch(changes);return reply({user:publicUser(u)},200,{'Set-Cookie':session.cookie});
}
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function totpSecret(){return Array.from(crypto.getRandomValues(new Uint8Array(32)),b=>alphabet[b&31]).join('');}
export async function totpCode(secret,step=Math.floor(now()/30000)){
  let bits='';for(const c of secret)bits+=alphabet.indexOf(c).toString(2).padStart(5,'0');
  const bytes=Uint8Array.from(bits.match(/.{8}/g),v=>parseInt(v,2));const buf=new ArrayBuffer(8);new DataView(buf).setBigUint64(0,BigInt(step));
  const k=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-1'},false,['sign']);const h=new Uint8Array(await crypto.subtle.sign('HMAC',k,buf));const i=h[19]&15;return String((new DataView(h.buffer).getUint32(i)&0x7fffffff)%1000000).padStart(6,'0');
}
export async function authRoute(path,req,env,o,ctx){
 const db=env.DB, origin=new URL(req.url).origin;
 if(path==='register'){
  await throttle(db,req,'registration',12);requireDelivery(env,'email','sms');await captcha(env,req,o.captcha);const u=await createAccount(env,o);
  const verification={};for(const [k,to] of [['email',u.email],['sms',u.phone]])verification[k]=await challenge(env,u,'verify:'+k,k,to,origin);
  wake(env,ctx);return reply({status:'pending',verification},201);
 }
 if(path==='verify'){
  await throttle(db,req,'verify-contact',80);
  const v=await consume(env,str(o,'challenge'),codeField(o),['verify:email','verify:sms']);
  const verified=await run(db,'UPDATE accounts SET '+(v.purpose==='verify:email'?'email_ok':'phone_ok')+
    "=1 WHERE id=? AND status='pending' AND EXISTS(SELECT 1 FROM challenges WHERE id=? AND used=1)",v.account,v.id);
  demand(verified.meta.changes,400,'Code expired or invalid.');await activate(env,v.account);return reply({verified:true});
 }
 if(path==='resend'||path==='forgot'){
  await throttle(db,req,'code-request',8);const channel=choice(o.channel,['email','sms'],'channel'),dest=channel==='email'?email(o.identifier):phone(o.identifier);
  requireDelivery(env,channel);
  await throttleBucket(db,'code-recipient|'+await mac(env,channel+'|'+dest),5);
  const u=await one(db,'SELECT * FROM accounts WHERE '+(channel==='email'?'email':'phone')+'=?',dest);
  let token=uid();if(u&&(path==='forgot'?u.status==='active':u.status==='pending')){
    try{token=await challenge(env,u,path==='forgot'?'reset':'verify:'+channel,channel,dest,origin);}
    catch(error){if(!(error instanceof Problem)||error.status!==401)throw error;}
  }
  wake(env,ctx);return reply({challenge:token,message:'If eligible, a verification code has been queued.'});
 }
 if(path==='reset'){
  await throttle(db,req,'verify-reset',40);
  validatePassword(o.password);
  const v=await consume(env,str(o,'challenge'),codeField(o),['reset']);
  const pw=await password(env,o.password);
  await guardedAuthWrites(db,"SELECT 1 FROM challenges c JOIN accounts a ON a.id=c.account WHERE c.id=? AND c.used=1 AND a.status='active'",[v.id],
   [st(db,'UPDATE accounts SET password=?,failed=0,locked_until=0 WHERE id=?',pw,v.account),st(db,'UPDATE sessions SET revoked=1 WHERE account=?',v.account),st(db,'DELETE FROM challenges WHERE account=?',v.account),st(db,'DELETE FROM web_challenges WHERE account=?',v.account),audit(db,{id:v.account},'password_reset',v.account)]);return reply({changed:true});
 }
 if(path==='login'){
  await throttle(db,req,'login',45);const raw=str(o,'identifier',3,254),ident=raw.includes('@')?email(raw):phone(raw);const u=await one(db,'SELECT * FROM accounts WHERE email=? OR phone=?',ident,ident);
  if(u)demand(u.locked_until<=now(),429,'Account locked for 15 minutes.');
  const wellFormed=typeof o.password==='string'&&o.password.length>=10&&o.password.length<=160;
  // Do comparable work for an unknown identifier without accepting a placeholder credential.
  const dummy='A'.repeat(22)+'.'+'A'.repeat(43);
  const valid=wellFormed&&await password(env,o.password,u?.password??dummy)&&!!u;
  if(!valid){if(u)await run(db,'UPDATE accounts SET failed=CASE WHEN locked_until>0 AND locked_until<=? THEN 1 ELSE failed+1 END,locked_until=CASE WHEN locked_until>0 AND locked_until<=? THEN 0 WHEN failed+1>=5 THEN ? ELSE locked_until END WHERE id=?',now(),now(),now()+900000,u.id);throw new Problem(401,'Invalid credentials.');}
  demand(u.status==='active',403,'Account activation requires contact and identity verification.');
  await throttleBucket(db,'login-challenge|'+u.id,8);
  const purpose='login:'+(o.remember===true?'long':'short'), method=u.mfa;let id;
  if(method!=='totp')requireDelivery(env,method);
  if(method==='totp'){id=uid();await guardedAuthWrites(db,'SELECT 1 FROM accounts WHERE '+credentialFilter,credentials(u),[st(db,'INSERT OR REPLACE INTO challenges(id,account,purpose,digest,expires) VALUES(?,?,?,?,?)',id,u.id,purpose,'totp',now()+300000)]);}
  else id=await challenge(env,u,purpose,method,method==='sms'?u.phone:u.email,origin);
  wake(env,ctx);return reply({challenge:id,method});
 }
 if(path==='login/verify'){
  await throttle(db,req,'verify-login',80);
  const id=str(o,'challenge'),code=codeField(o);let v=await one(db,"SELECT * FROM challenges WHERE id=? AND purpose IN ('login:short','login:long') AND used=0 AND expires>? AND tries<5",id,now());
  demand(v,401,'Login code expired or invalid.');const u=await one(db,'SELECT * FROM accounts WHERE id=?',v.account);
  demand(u?.status==='active'&&u.locked_until<=now(),401,'Login code expired or invalid.');
  if(v.digest==='totp'){const good=u.totp_enc && await totpCode(await open(env,u.totp_enc))===code;const r=await run(db,'UPDATE challenges SET tries=tries+1,used=? WHERE id=? AND used=0 AND tries<5 AND expires>?',good?1:0,id,now());demand(r.meta.changes&&good,401,'Login code expired or invalid.');}
  else v=await consume(env,id,code,['login:short','login:long']);
  return loginSuccess(env,req,u,v.purpose==='login:long');
 }
 if(path==='logout'){const u=await actor(req,env);await run(db,'UPDATE sessions SET revoked=1 WHERE id=?',u.session_id);return reply({signedOut:true},200,{'Set-Cookie':clearSession(env)});}
 throw new Problem(404,'Authentication route not found.');
}
