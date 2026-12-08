import {uid,now,st,one,all,run,seal,open,demand,allowed,central,prefs} from './core.mjs';
import {wantsAlert} from '../public/notification-policy.mjs';
const maxEmailAttempts=8;
const emailTimeoutMs=10000;
const mailbox=/^[^\s<>@,]+@(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;
const messageId=/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

function resendConfig(env){
 const key=env.RESEND_API_KEY,from=env.EMAIL_FROM;
 if(typeof key!=='string'||!/^re_[a-zA-Z0-9_-]+$/.test(key))return null;
 if(typeof from!=='string'||from.length>320||/[\x00-\x1f\x7f]/.test(from))return null;
 const address=from.match(/^[^<>]+ <([^<>]+)>$/)?.[1]??from;
 return mailbox.test(address)?{key,from}:null;
}
function brevoConfig(env){
 const key=env.BREVO_API_KEY,from=env.BREVO_FROM_EMAIL;
 if(typeof key!=='string'||!/^xkeysib-[a-zA-Z0-9._-]{20,}$/.test(key))return null;
 if(typeof from!=='string'||from.length>254||!mailbox.test(from))return null;
 return {key,from};
}
export function emailCapability(env){
 if(env.DEV_DELIVERY)return 'development';
 if(env.EMAIL_PROVIDER==='brevo')return brevoConfig(env)?'configured':'unconfigured';
 if(env.EMAIL_PROVIDER===undefined||env.EMAIL_PROVIDER==='resend')return resendConfig(env)?'configured':'unconfigured';
 return 'unconfigured';
}
function retryAfter(value,time){
 if(!value)return 0;
 if(/^\d+$/.test(value))return Number(value)*1000;
 return Math.max(0,Date.parse(value)-time)||0;
}
async function sendEmail(env,row,to,text){
 if(env.EMAIL_PROVIDER==='brevo')return sendBrevoEmail(env,row,to,text);
 if(env.EMAIL_PROVIDER!==undefined&&env.EMAIL_PROVIDER!=='resend')return {state:'unconfigured'};
 const config=resendConfig(env);
 if(!config)return {state:'unconfigured'};
 const response=await fetch('https://api.resend.com/emails',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(emailTimeoutMs),
   headers:{Authorization:'Bearer '+config.key,'Content-Type':'application/json','Idempotency-Key':row.id},
   body:JSON.stringify({from:config.from,to:[to],subject:'HELPER notification',text})
 });
 if(response.ok){
   const result=await response.json().catch(()=>null);
   return {state:'accepted',providerId:typeof result?.id==='string'&&messageId.test(result.id)?result.id:null};
 }
 const conflict=response.status===409?await response.json().catch(()=>null):null;
 const retry=response.status===408||response.status===429||response.status>=500||
   conflict?.name==='concurrent_idempotent_requests';
 if(!retry)return {state:'failed'};
 return {state:'retry',delay:retryAfter(response.headers.get('Retry-After'),now())};
}
async function sendBrevoEmail(env,row,to,text){
 const config=brevoConfig(env);
 if(!config)return {state:'unconfigured'};
 let response;
 try{
  response=await fetch('https://api.brevo.com/v3/smtp/email',{
   method:'POST',redirect:'manual',signal:AbortSignal.timeout(emailTimeoutMs),
   headers:{'api-key':config.key,'Content-Type':'application/json','Accept':'application/json'},
   body:JSON.stringify({sender:{email:config.from,name:'HELPER'},to:[{email:to}],subject:'HELPER notification',textContent:text,headers:{IdempotencyKey:row.id}})
  });
 }catch{return {state:'unconfirmed'};}
 if(response.ok){
  const result=await response.json().catch(()=>null);
  const id=result?.messageId;
  return {state:'accepted',providerId:typeof id==='string'&&id.length<=320&&/^[\x21-\x7e]+$/.test(id)?id:null};
 }
 if(response.status===429)return {state:'retry',delay:retryAfter(response.headers.get('Retry-After'),now())};
 // An ambiguous response or an already-used idempotency key cannot prove delivery.
 if(response.status===408||response.status>=500)return {state:'unconfirmed'};
 if(response.status===400){
  const error=await response.json().catch(()=>null);
  if(error?.code==='duplicate_parameter')return {state:'unconfirmed'};
 }
 return {state:'failed'};
}

const smsNumber=/^\+[1-9]\d{7,14}$/;
const smsNotice='HELPER: You have a new notification. Open HELPER to view it.';
const contactNotice='HELPER: A contact requested a check-in. Please reach out to people who asked you to receive HELPER alerts.';
const legacyContactNotice=/^HELPER: .* submitted an emergency report in /s;
const accountCode=/^Your HELPER (verify|login|reset) code is \d{6}\. It expires in 15 minutes\.$/;

function twilioConfig(env){
 const {TWILIO_SID:sid,TWILIO_TOKEN:token,TWILIO_FROM:from}=env;
 if(typeof sid!=='string'||!/^AC[0-9a-f]{32}$/i.test(sid)||typeof token!=='string'||!/^[0-9a-f]{32}$/i.test(token))return null;
 if(typeof from!=='string')return null;
 const senderId=/^(?=.{1,11}$)(?=.*[a-z])[a-z0-9]+(?: [a-z0-9]+)*$/i.test(from);
 return smsNumber.test(from)||senderId?{sid,token,from}:null;
}
export function smsCapability(env){
 return env.DEV_DELIVERY?'development':twilioConfig(env)?'configured':'unconfigured';
}
export function requireDelivery(env,...channels){
 if(!env.HOSTED_RUNTIME)return;
 const capabilities={email:emailCapability,sms:smsCapability};
 demand(channels.every(channel=>capabilities[channel](env)==='configured'),503,'The required contact verification channel is unavailable.');
}
async function sendSms(env,row,to,text){
 const config=twilioConfig(env);
 if(!config)return {state:'unconfigured'};
 const expiry=Math.floor((row.valid_until-now())/1000);
 if(!smsNumber.test(to)||expiry<1)return {state:'failed'};
 const body=accountCode.test(text)||text===contactNotice?text:smsNotice;
 const response=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+config.sid+'/Messages.json',{
   method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),
   headers:{Authorization:'Basic '+btoa(config.sid+':'+config.token)},
   body:new URLSearchParams({To:to,From:config.from,Body:body,ValidityPeriod:String(Math.min(36000,expiry))})
 });
 if(response.ok)return {state:'accepted'};
 // Twilio documents 429 as rejected before processing. Other outcomes can be ambiguous.
 if(response.status===429)return {state:'retry',delay:retryAfter(response.headers.get('Retry-After'),now())};
 return {state:response.status===408||response.status>=500?'unconfirmed':'failed'};
}

export async function enqueue(env,channel,recipient,text,ttl=86400000) {
  const t=now();return st(env.DB,'INSERT INTO delivery(id,channel,recipient_enc,body_enc,next_try,valid_until,created) VALUES(?,?,?,?,?,?,?)',uid(),channel,await seal(env,recipient),await seal(env,text),t,t+ttl,t);
}
async function sendWithExistingAdapter(env,channel,to,text){
  if(env.DEV_DELIVERY) return env.DEV_DELIVERY.send(channel,to,text);
  let response;
  if(channel==='push'&&env.FCM_PROJECT&&env.FCM_ACCESS_TOKEN){
    response=await fetch('https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(env.FCM_PROJECT)+'/messages:send',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+env.FCM_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({message:{token:to,notification:{title:'HELPER',body:text}}})});
  }else return 'unconfigured';
  if(!response.ok) throw Error('Provider rejected the request');return 'accepted';
}
export async function drain(env){
  const t=now();
  await run(env.DB,"UPDATE delivery SET state='unconfirmed',lease=NULL WHERE channel='sms' AND next_try<=? AND (state='sms_sending' OR (state='sending' AND ?=1))",t,+!env.DEV_DELIVERY);
  await run(env.DB,"UPDATE delivery SET state='failed',lease=NULL WHERE channel IN ('email','sms') AND valid_until<=? AND state IN ('queued','retry','unconfigured','sending') AND (state<>'sending' OR next_try<=?)",t,t);
  const priority=env.HOSTED_RUNTIME?'(valid_until-created<=900000) DESC,':'';
  const rows=await all(env.DB,"SELECT * FROM delivery WHERE state IN ('queued','retry','unconfigured','sending') AND next_try<=? AND valid_until>? ORDER BY "+priority+"created,id LIMIT ?",t,t,env.HOSTED_RUNTIME?5:30);
  await Promise.all(rows.map(async row=>{
    const lease=uid(),isEmail=row.channel==='email',isSms=row.channel==='sms';
    const providerSms=isSms&&!env.DEV_DELIVERY;
    const claim=await run(env.DB,"UPDATE delivery SET state=?,lease=?,next_try=? WHERE id=? AND next_try<=? AND state=?",providerSms?'sms_sending':'sending',lease,t+60000,row.id,t,row.state);
    if(!claim.meta.changes)return;
    let result={state:providerSms?'unconfirmed':'retry'};
    try{
      const to=await open(env,row.recipient_enc),text=await open(env,row.body_enc);
      if((isEmail||isSms)&&row.valid_until<=now())result={state:'failed'};
      else if(isSms&&legacyContactNotice.test(text))result={state:'failed'};
      else if(providerSms)result=await sendSms(env,row,to,text);
      else result=isEmail&&!env.DEV_DELIVERY
        ?await sendEmail(env,row,to,text)
        :{state:await sendWithExistingAdapter(env,row.channel,to,text)};
    }catch{
      // Network and transport errors can contain sensitive request data.
    }
    const backoff=Math.min(900000,15000*2**Math.min(6,row.attempts));
    const notConfigured=(isEmail||isSms)&&result.state==='unconfigured';
    const nextTry=(isEmail||isSms?now():t)+Math.max(backoff,result.delay||0,notConfigured?60000:0);
    let state=result.state;
    if((isEmail||isSms)&&state==='retry'&&(row.attempts+1>=(isEmail?maxEmailAttempts:5)||nextTry>=row.valid_until))state='failed';
    const finish=st(env.DB,'UPDATE delivery SET state=?,attempts=attempts+?,next_try=?,lease=NULL WHERE id=? AND lease=?',
      state,+!notConfigured,Number.isSafeInteger(nextTry)?nextTry:row.valid_until,row.id,lease);
    if(result.providerId){
      await env.DB.batch([
        st(env.DB,'INSERT INTO email_acceptance(delivery_id,provider_message_id,accepted_at) SELECT id,?,? FROM delivery WHERE id=? AND lease=?',result.providerId,now(),row.id,lease),
        finish
      ]);
    }else await finish.run();
  }));
}
export function wake(env,ctx){if(ctx?.waitUntil&&!env.HOSTED_RUNTIME)ctx.waitUntil(drain(env).catch(()=>{}));}
export const notice=(db,user,report,kind,text)=>st(db,'INSERT INTO notifications(account,report,kind,body,created) VALUES(?,?,?,?,?)',user,report,kind,text,now());
async function channelWrites(env,u,text){
  const p=prefs(u),writes=[];
  if(p.sms===true)writes.push(await enqueue(env,'sms',u.phone,smsNotice));
  if(p.email===true)writes.push(await enqueue(env,'email',u.email,text));
  if(p.pushToken)writes.push(await enqueue(env,'push',p.pushToken,text));
  return writes;
}
// Callers provide the authorized, preference-filtered audience. Channel opt-ins remain independent.
export async function outward(env,users,text){
  let statements=[];
  for(const u of users){statements.push(...await channelWrites(env,u,text));
    if(statements.length>=90){await env.DB.batch(statements);statements=[];}}
  if(statements.length)await env.DB.batch(statements);
}
export async function dispatchIncident(env,id){
  const c=await one(env.DB,'SELECT i.*,r.area,r.category FROM incident_cases i JOIN reports r ON r.id=i.report_id WHERE r.id=?',id);if(!c)return;
  const text=(c.sos?'SOS request':'Incident')+' · '+c.severity+' · '+c.category+' · '+c.area;
  const staff=await all(env.DB,"SELECT * FROM accounts WHERE status='active' AND (role IN ('super_admin','system_admin') OR (role IN ('responder','supervisor','agency_admin') AND department=?))",c.department);
  const owner=await one(env.DB,'SELECT * FROM accounts WHERE id=?',c.owner);
  const statements=[st(env.DB,'INSERT INTO case_delivery_ledger(report) VALUES(?)',id)];
  const urgent=c.sos||c.severity==='critical';
  for(const u of staff){
    const desk=await allowed(env.DB,u,'case_queue')&&(central(u)||u.department===c.department);
    if(!desk&&!(u.role==='responder'&&await allowed(env.DB,u,'case_assigned')))continue;
    const kind=desk?'case':urgent?'duty-critical':'duty';
    const summary=desk?text:urgent?'An urgent incident is in your department queue.':'An incident is in your department queue.';
    const subscribed=wantsAlert(prefs(u),{kind:c.sos?'sos':'case',category:c.category,severity:c.severity});
    if(desk||subscribed)statements.push(notice(env.DB,u.id,desk?id:null,kind,summary));
    if(subscribed){
      statements.push(...await channelWrites(env,u,summary));
    }
  }
  if(JSON.parse(owner.preferences).notifyContacts===true){
    const contacts=await all(env.DB,'SELECT DISTINCT phone FROM contacts WHERE owner=? AND trusted=1',owner.id);
    for(const contact of contacts)statements.push(await enqueue(env,'sms',contact.phone,contactNotice,900000));
  }
  statements.push(st(env.DB,'DELETE FROM case_delivery_jobs WHERE report=?',id));
  try{await env.DB.batch(statements);}catch(e){if(!await one(env.DB,'SELECT report FROM case_delivery_ledger WHERE report=?',id))throw e;}
}

