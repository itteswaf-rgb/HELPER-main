export class Problem extends Error {
  constructor(status, message) { super(message); this.status = status; }
}
export function demand(test, status, message) { if (!test) throw new Problem(status, message); }
export const now = () => Date.now();
export const uid = () => crypto.randomUUID();
export const st = (db, sql, ...args) => db.prepare(sql).bind(...args);
export const one = (db, sql, ...args) => st(db, sql, ...args).first();
export const all = async (db, sql, ...args) => (await st(db, sql, ...args).all()).results;
export const run = (db, sql, ...args) => st(db, sql, ...args).run();
export function reply(data, status=200, headers={}) {
  return Response.json(data,{status,headers:{'Cache-Control':'no-store','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',...headers}});
}
export function str(o, k, min=1, max=200) {
  const v = o[k] ?? ''; demand(typeof v==='string' && v.trim().length>=min && v.trim().length<=max,400,'Check '+k+'.'); return v.trim();
}
export function choice(value, values, label) { demand(values.includes(value),400,'Choose a valid '+label+'.'); return value; }
export function coord(o) {
  if(o.lat==null && o.lon==null) return [null,null,null];
  demand(Number.isFinite(o.lat)&&Math.abs(o.lat)<=90&&Number.isFinite(o.lon)&&Math.abs(o.lon)<=180,400,'Invalid coordinates.');
  demand(o.accuracy==null || (Number.isFinite(o.accuracy)&&o.accuracy>=0&&o.accuracy<=100000),400,'Invalid GPS accuracy.');
  return [o.lat,o.lon,o.accuracy??null];
}
export function email(v){ demand(typeof v==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim())&&v.length<=254,400,'Enter a valid email.'); return v.trim().toLowerCase(); }
export function phone(v){ const p=String(v||'').replace(/[ ()-]/g,'').replace(/^01(?=\d{9}$)/,'+8801'); demand(/^\+[1-9]\d{7,14}$/.test(p),400,'Use a phone number with country code.'); return p; }
const enc=new TextEncoder(), dec=new TextDecoder();
export const b64 = bytes => btoa(Array.from(new Uint8Array(bytes),c=>String.fromCharCode(c)).join('')).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');
export const un64 = s => Uint8Array.from(atob(s.replace(/-/g,'+').replace(/_/g,'/')),c=>c.charCodeAt(0));
export async function digest(s){return b64(await crypto.subtle.digest('SHA-256',typeof s==='string'?enc.encode(s):s));}
async function key(env,usage) {
  demand(typeof env.APP_SECRET==='string'&&env.APP_SECRET.length>=32,503,'Account service requires an application secret.');
  const raw=await crypto.subtle.digest('SHA-256',enc.encode(usage+'|'+env.APP_SECRET));
  return crypto.subtle.importKey('raw',raw,usage==='enc'?'AES-GCM':{name:'HMAC',hash:'SHA-256'},false,usage==='enc'?['encrypt','decrypt']:['sign','verify']);
}
export async function seal(env,text){const iv=crypto.getRandomValues(new Uint8Array(12));return b64(iv)+'.'+b64(await crypto.subtle.encrypt({name:'AES-GCM',iv},await key(env,'enc'),enc.encode(text)));}
export async function open(env,value){const [iv,data]=value.split('.');return dec.decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:un64(iv)},await key(env,'enc'),un64(data)));}
export async function mac(env,value){return b64(await crypto.subtle.sign('HMAC',await key(env,'sign'),enc.encode(value)));}
export async function password(env,value,stored){
  demand(typeof value==='string'&&value.length>=10&&value.length<=160,400,'Use a password of 10–160 characters.');
  const salt=stored?un64(stored.split('.')[0]):crypto.getRandomValues(new Uint8Array(16));
  const material=await crypto.subtle.importKey('raw',enc.encode(await mac(env,'password|'+value)),'PBKDF2',false,['deriveBits']);
  const hash=b64(await crypto.subtle.deriveBits({name:'PBKDF2',hash:'SHA-256',salt,iterations:100000},material,256));
  return stored?hash===stored.split('.')[1]:b64(salt)+'.'+hash;
}
export async function issueSession(env,user,device,remember){
  const id=uid(), t=now(), expires=t+(remember?30:0.5)*86400000;
  const header=b64(enc.encode(JSON.stringify({alg:'HS256',typ:'JWT'})));
  const data=header+'.'+b64(enc.encode(JSON.stringify({sub:user.id,jti:id,exp:Math.floor(expires/1000),iss:'helper'})));
  const token=data+'.'+await mac(env,data);
  await run(env.DB,'INSERT INTO sessions(id,account,device,created,expires) VALUES(?,?,?,?,?)',id,user.id,device.slice(0,160),t,expires);
  return {cookie:'helper_session='+token+'; Path=/; HttpOnly; SameSite=Strict; Secure'+(remember?'; Max-Age=2592000':''),id};
}
export async function actor(req,env,optional=false){
  const token=(req.headers.get('Cookie')||'').match(/(?:^|;\s*)helper_session=([A-Za-z0-9_.-]+)/)?.[1];
  if(!token&&optional)return null;
  let payload;
  try{const [h,b,s]=token.split('.'); if(!await crypto.subtle.verify('HMAC',await key(env,'sign'),un64(s),enc.encode(h+'.'+b)))throw Error();payload=JSON.parse(dec.decode(un64(b)));if(payload.iss!=='helper'||payload.exp*1000<=now())throw Error();}
  catch{throw new Problem(401,'Sign in to continue.');}
  const u=await one(env.DB,"SELECT a.*,s.id AS session_id,s.created AS signed_at FROM accounts a JOIN sessions s ON s.account=a.id WHERE s.id=? AND a.id=? AND s.revoked=0 AND s.expires>? AND a.status='active'",payload.jti,payload.sub,now());
  demand(u,401,'Your session has expired. Sign in again.');return u;
}
export const audit=(db,u,action,target,note='')=>st(db,'INSERT INTO audit(actor,action,target,note,created) VALUES(?,?,?,?,?)',u?.id??null,action,target,note,now());
export const perms={citizen:[],responder:['case_assigned'],supervisor:['case_queue','dispatch','verify_case','announce','analytics'],agency_admin:['case_queue','dispatch','verify_case','announce','analytics','personnel'],system_admin:['case_queue','dispatch','verify_case','announce','analytics','personnel','config','audit'],super_admin:['case_queue','dispatch','verify_case','announce','analytics','personnel','config','audit','grant']};
export async function allowed(db,u,perm){if(u.role==='super_admin')return true;if(!perms[u.role]?.includes(perm))return false;return (await one(db,'SELECT enabled FROM role_rules WHERE role=? AND permission=?',u.role,perm))?.enabled!==0;}
export async function need(db,u,perm){demand(await allowed(db,u,perm),403,'This action requires additional authority.');}
export const central=u=>['system_admin','super_admin'].includes(u.role);
export function publicUser(u){return {id:u.id,name:u.name,email:u.email,phone:u.phone,role:u.role,status:u.status,department:u.department,mfa:u.mfa,preferences:JSON.parse(u.preferences||'{}'),avatar:u.avatar};}
export async function throttle(db,req,key,max,period=600000){
  const window=Math.floor(now()/period),bucket=await digest(key+'|'+window+'|'+(req.headers.get('CF-Connecting-IP')||'local'));
  const r=await run(db,'INSERT INTO rate_windows VALUES (?,?,1) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts<?',bucket,Math.ceil((window+1)*period/600000),max);demand(r.meta.changes,429,'Too many attempts. Try again later.');
}
export async function body(req,max=65536){
  demand(req.headers.get('content-type')?.split(';')[0]==='application/json',415,'Send JSON.');
  const bytes=await readBytes(req,max);try{const o=JSON.parse(dec.decode(bytes));if(!o||typeof o!=='object'||Array.isArray(o))throw Error();return o;}catch{throw new Problem(400,'Invalid JSON.');}
}
export async function readBytes(req,max){const reader=req.body?.getReader();demand(reader,400,'Empty request.');let total=0;const parts=[];while(true){const {value,done}=await reader.read();if(done)break;total+=value.length;if(total>max){await reader.cancel();throw new Problem(413,'Upload exceeds the limit.');}parts.push(value);}return new Uint8Array(await new Blob(parts).arrayBuffer());}
export const prefs=u=>JSON.parse(u.preferences||'{}');

