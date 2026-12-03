import {actor,all,now,reply,Problem} from './core.mjs';
export class LiveUpdates {
 constructor(){this.clients=new Set();}
 async fetch(req){
  if(req.method==='POST'){for(const c of this.clients){try{c.enqueue(new TextEncoder().encode('event: change\ndata: {}\n\n'));}catch{this.clients.delete(c);}}return new Response(null,{status:204});}
  const clients=this.clients;let controller, timer;const cleanup=()=>{clearInterval(timer);clients.delete(controller);};
  const stream=new ReadableStream({start(c){controller=c;clients.add(c);c.enqueue(new TextEncoder().encode('retry: 3000\nevent: ready\ndata: {}\n\n'));timer=setInterval(()=>{try{c.enqueue(new TextEncoder().encode(': heartbeat\n\n'));}catch{cleanup();}},25000);req.signal.addEventListener('abort',()=>{cleanup();try{c.close();}catch{}},{once:true});},cancel:cleanup});return new Response(stream,{headers:{'Content-Type':'text/event-stream','Cache-Control':'no-store'}});
 }
}
export async function stream(req,env){try{const u=await actor(req,env);if(!env.LIVE)return reply({fallback:'poll'},503);return env.LIVE.get(env.LIVE.idFromName(u.id)).fetch(new Request('https://helper.internal/live',{signal:req.signal}));}catch(e){return reply({error:e instanceof Problem?e.message:'Live updates unavailable.'},e.status||503);}}
export async function broadcast(req,env){
 if(!env.LIVE)return;const p=new URL(req.url).pathname;const users=new Set();const actorRow=await actor(req,env,true).catch(()=>null);if(actorRow)users.add(actorRow.id);
 for(const n of await all(env.DB,'SELECT DISTINCT account FROM notifications WHERE created>=? ORDER BY account LIMIT 5000',now()-10000))users.add(n.account);
 const id=p.match(/\/cases\/(h-[\w-]+)/)?.[1];if(id){for(const u of await all(env.DB,"SELECT owner AS id FROM incident_cases WHERE report_id=? UNION SELECT responder FROM current_case_assignments WHERE report=? UNION SELECT a.id FROM accounts a JOIN incident_cases c ON c.report_id=? WHERE a.status='active' AND (a.role IN ('system_admin','super_admin') OR (a.role IN ('agency_admin','supervisor') AND a.department=c.department))",id,id,id))users.add(u.id);}
 const ids=[...users];for(let i=0;i<ids.length;i+=25)await Promise.allSettled(ids.slice(i,i+25).map(x=>env.LIVE.get(env.LIVE.idFromName(x)).fetch('https://helper.internal/change',{method:'POST'})));
}
