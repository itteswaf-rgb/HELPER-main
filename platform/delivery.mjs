import {uid,now,st,one,all,run,seal,open,demand} from './core.mjs';
export async function enqueue(env,channel,recipient,text,ttl=86400000) {
  const t=now();return st(env.DB,'INSERT INTO delivery(id,channel,recipient_enc,body_enc,next_try,valid_until,created) VALUES(?,?,?,?,?,?,?)',uid(),channel,await seal(env,recipient),await seal(env,text),t,t+ttl,t);
}
async function send(env,channel,to,text){
  if(env.DEV_DELIVERY) return env.DEV_DELIVERY.send(channel,to,text);
  let response;
  if(channel==='email'&&env.RESEND_API_KEY&&env.EMAIL_FROM){
    response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json'},body:JSON.stringify({from:env.EMAIL_FROM,to:[to],subject:'HELPER notification',text})});
  }else if(channel==='sms'&&env.TWILIO_SID&&env.TWILIO_TOKEN&&env.TWILIO_FROM){
    response=await fetch('https://api.twilio.com/2010-04-01/Accounts/'+encodeURIComponent(env.TWILIO_SID)+'/Messages.json',{method:'POST',headers:{Authorization:'Basic '+btoa(env.TWILIO_SID+':'+env.TWILIO_TOKEN)},body:new URLSearchParams({To:to,From:env.TWILIO_FROM,Body:text})});
  }else if(channel==='push'&&env.FCM_PROJECT&&env.FCM_ACCESS_TOKEN){
    response=await fetch('https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(env.FCM_PROJECT)+'/messages:send',{method:'POST',headers:{Authorization:'Bearer '+env.FCM_ACCESS_TOKEN,'Content-Type':'application/json'},body:JSON.stringify({message:{token:to,notification:{title:'HELPER',body:text}}})});
  }else return 'unconfigured';
  if(!response.ok) throw Error('Provider rejected the request');return 'accepted';
}
export async function drain(env){
  const t=now();const rows=await all(env.DB,"SELECT * FROM delivery WHERE state IN ('queued','retry','unconfigured','sending') AND next_try<=? AND valid_until>? ORDER BY created LIMIT 30",t,t);
  await Promise.all(rows.map(async row=>{
    const lease=uid();const claim=await run(env.DB,"UPDATE delivery SET state='sending',lease=?,next_try=? WHERE id=? AND next_try<=? AND state IN ('queued','retry','unconfigured','sending')",lease,t+60000,row.id,t);if(!claim.meta.changes)return;
    let state='retry';try{state=await send(env,row.channel,await open(env,row.recipient_enc),await open(env,row.body_enc));}catch{}
    await run(env.DB,'UPDATE delivery SET state=?,attempts=attempts+1,next_try=?,lease=NULL WHERE id=? AND lease=?',state,t+Math.min(900000,15000*Math.pow(2,Math.min(6,row.attempts))),row.id,lease);
  }));
}
export function wake(env,ctx){if(ctx?.waitUntil)ctx.waitUntil(drain(env).catch(()=>{}));}
export const notice=(db,user,report,kind,text)=>st(db,'INSERT INTO notifications(account,report,kind,body,created) VALUES(?,?,?,?,?)',user,report,kind,text,now());
// Queue opted-in external channels for community recipients. Only an SOS overrides silent mode.
export async function outward(env,users,text,{override=false,critical=false}={}){
  let statements=[];
  for(const u of users){const p=JSON.parse(u.preferences||'{}');if(!override&&(p.mode==='silent'||(p.mode==='critical'&&!critical)))continue;
    if(p.sms)statements.push(await enqueue(env,'sms',u.phone,text));if(p.email)statements.push(await enqueue(env,'email',u.email,text));if(p.pushToken)statements.push(await enqueue(env,'push',p.pushToken,text));
    if(statements.length>=90){await env.DB.batch(statements);statements=[];}}
  if(statements.length)await env.DB.batch(statements);
}
export async function captcha(env,req,token){
  if(env.DEV_CAPTCHA) return demand(await env.DEV_CAPTCHA.verify(token),400,'CAPTCHA verification failed.');
  demand(env.TURNSTILE_SECRET && env.TURNSTILE_SITE_KEY,503,'Registration needs a configured CAPTCHA provider.');
  const r=await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify',{method:'POST',body:new URLSearchParams({secret:env.TURNSTILE_SECRET,response:String(token||'')})});
  demand(r.ok,503,'CAPTCHA provider unavailable.');const result=await r.json();
  demand(result.success&&result.hostname===new URL(req.url).hostname,400,'CAPTCHA verification failed.');
}
export async function dispatchIncident(env,id){
  const c=await one(env.DB,'SELECT i.*,r.area,r.category FROM incident_cases i JOIN reports r ON r.id=i.report_id WHERE r.id=?',id);if(!c)return;
  const text=(c.sos?'SOS request':'Incident')+' · '+c.severity+' · '+c.category+' · '+c.area;
  const staff=await all(env.DB,"SELECT * FROM accounts WHERE status='active' AND (role IN ('super_admin','system_admin') OR (role IN ('responder','supervisor','agency_admin') AND department=?))",c.department);
  const owner=await one(env.DB,'SELECT * FROM accounts WHERE id=?',c.owner);
  const statements=[st(env.DB,'INSERT INTO case_delivery_ledger(report) VALUES(?)',id)];for(const u of staff){statements.push(notice(env.DB,u.id,id,'case',text));const p=JSON.parse(u.preferences);if(c.sos||p.mode!=='silent'){if(p.sms)statements.push(await enqueue(env,'sms',u.phone,text));if(p.email)statements.push(await enqueue(env,'email',u.email,text));if(p.pushToken)statements.push(await enqueue(env,'push',p.pushToken,text));}}
  const op=JSON.parse(owner.preferences);if(c.sos||op.notifyContacts){for(const v of await all(env.DB,'SELECT phone FROM contacts WHERE owner=?',owner.id))statements.push(await enqueue(env,'sms',v.phone,'HELPER: '+owner.name+' submitted an emergency report in '+c.area+'.'));}
  statements.push(st(env.DB,'DELETE FROM case_delivery_jobs WHERE report=?',id));
  try{await env.DB.batch(statements);}catch(e){if(!await one(env.DB,'SELECT report FROM case_delivery_ledger WHERE report=?',id))throw e;}
}

