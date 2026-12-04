import {platform, maintenance} from './platform/api.mjs';
import {stream,broadcast} from './platform/live.mjs';
import {actor,allowed,central,Problem,now,st} from './platform/core.mjs';
export {LiveUpdates} from './platform/live.mjs';
const fields = "id, category, title, area, landmark, details, occurred, updated, state, lat, lon";
const categories = new Set(["accident", "roadblock", "child", "item", "theft", "other"]);
const encoder = new TextEncoder();
class InputError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}
function json(value, status = 200) {
  return Response.json(value, {status, headers: {
    "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer"
  }});
}
function field(input, name, min, max) {
  const value = input[name] ?? "";
  if (typeof value !== "string" || value.trim().length < min || value.trim().length > max)
    throw new InputError(400, "Check the " + name + " field.");
  return value.trim();
}
async function hash(value) {
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
  return Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
}
async function limit(db, request, purpose, max) {
  const window = Math.floor(Date.now() / 600000);
  const bucket = await hash([purpose, window, request.headers.get("CF-Connecting-IP") || "local"].join("|"));
  const [, result] = await db.batch([
    db.prepare("DELETE FROM rate_windows WHERE expires <= ?").bind(window),
    db.prepare("INSERT INTO rate_windows VALUES (?, ?, 1) ON CONFLICT(bucket) DO UPDATE SET attempts=attempts+1 WHERE attempts < ?").bind(bucket, window+1, max)
  ]);
  if (!result.meta.changes) throw new InputError(429, "Too many attempts. Try again in ten minutes.");
}
async function requireReviewer(request, env) {
  const user=await actor(request,env,true).catch(error=>{
    if(error instanceof Problem && error.status===401)return null;
    throw error;
  });
  if(user && central(user) && await allowed(env.DB,user,'verify_case'))return user;
  const supplied = request.headers.get("X-Review-Key");
  if(!supplied)throw new InputError(403,"Sign in with a central reviewer account or use an authorized reviewer password.");
  if (!env.REVIEW_KEY) throw new InputError(503, "The owner must set the REVIEW_KEY secret before using the desk.");
  const [actual, expected] = await Promise.all([hash(supplied || ""), hash(env.REVIEW_KEY)]);
  let mismatch = 0;
  for (let i=0; i<actual.length; i++) mismatch |= actual.charCodeAt(i) ^ expected.charCodeAt(i);
  if (!supplied || mismatch) {
    await limit(env.DB, request, "login", 10);
    throw new InputError(403, "Check your reviewer password and try again.");
  }
  return null;
}
async function readForm(request) {
  const origin = request.headers.get("Origin");
  if (origin && origin !== new URL(request.url).origin) throw new InputError(403, "Open this form in Helper App.");
  if (request.headers.get("Sec-Fetch-Site")==="cross-site") throw new InputError(403, "Open this form in Helper App.");
  if (request.headers.get("Content-Type")?.split(";")[0].trim() !== "application/json")
    throw new InputError(415, "Submit JSON data.");
  const reader = request.body?.getReader();
  if (!reader) throw new InputError(400, "Empty request.");
  const parts = [];
  let size = 0;
  while (true) {
    const {value, done} = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > 16384) {await reader.cancel(); throw new InputError(413, "Request is too large.");}
    parts.push(value);
  }
  try {
    const data = await new Blob(parts).text();
    const value = JSON.parse(data);
    if (!value || typeof value !== "object" || Array.isArray(value)) throw Error();
    return value;
  } catch {throw new InputError(400, "Invalid form.");}
}
function pin(input, category) {
  if (category === "child" || (input.lat == null && input.lon == null)) return [null, null];
  if (!Number.isFinite(input.lat) || Math.abs(input.lat)>90 || !Number.isFinite(input.lon) || Math.abs(input.lon)>180)
    throw new InputError(400,"Enter a valid location.");
  return [Number(input.lat.toFixed(3)), Number(input.lon.toFixed(3))];
}
async function submit(db, input, request) {
  const category = field(input, "category", 1, 20);
  if (!categories.has(category)) throw new InputError(400, "Choose a report category.");
  const time = field(input, "occurred", 10, 40);
  const occurred = new Date(time);
  if (!/(Z|[+-]\d\d:\d\d)$/i.test(time) || !Number.isFinite(occurred.getTime()) || occurred.getTime()>Date.now()+60000)
    throw new InputError(400, "Enter a valid incident time in the past.");
  const id = crypto.randomUUID();
  const receipt = crypto.randomUUID() + crypto.randomUUID();
  const insert=db.prepare("INSERT INTO reports (id,receipt,category,title,area,landmark,details,occurred,updated,state,lat,lon,reference,contact) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)")
    .bind(id, await hash(receipt), category, field(input,"title",4,100), field(input,"area",2,80),
      field(input,"landmark",2,120), field(input,"details",12,1600), occurred.toISOString(),
      new Date().toISOString(), "pending", ...pin(input,category), field(input,"reference",category==="child"?3:0,120),
      field(input,"contact",0,160));
  const actorKey=await hash("board|"+(request.headers.get("CF-Connecting-IP")||"local"));
  try {await db.batch([db.prepare("INSERT INTO report_submissions(actor,created) VALUES(?,?)").bind(actorKey,Date.now()),insert]);}
  catch(e){if(String(e).includes("HELPER_REPORT_LIMIT")||String(e.cause).includes("HELPER_REPORT_LIMIT"))throw new InputError(429,"Three reports in ten minutes. Please try later.");throw e;}
  return json({id,receipt,state:"pending"},201);
}
async function route(request, env) {
  const path = new URL(request.url).pathname;
  if (!path.startsWith("/api/")) return env.ASSETS.fetch(request);
  const db = env.DB;
  const reviewer=path==="/api/review"?await requireReviewer(request,env):null;
  if (request.method === "GET") {
    if (path === "/api/reports") {
      const query = "SELECT " + fields + " FROM reports WHERE id NOT LIKE 'h-%' AND state IN ('active','resolved') AND NOT(category='child' AND state='resolved') ORDER BY updated DESC,id";
      return json((await db.prepare(query).all()).results);
    }
    if (path === "/api/review") {
      const [reports,tips] = await db.batch([
        db.prepare("SELECT " + fields + ",reference,contact FROM reports WHERE id NOT LIKE 'h-%' ORDER BY updated DESC,id"),
        db.prepare("SELECT id,report_id,message,contact,created FROM tips WHERE report_id NOT LIKE 'h-%' ORDER BY id DESC")
      ]);
      return json({reports:reports.results,tips:tips.results});
    }
  }
  if (request.method === "POST") {
    const input = await readForm(request);
    if (path === "/api/reports" || path === "/api/tips") await limit(db,request,"submit",20);
    if (path === "/api/reports") return submit(db,input,request);
    if (path === "/api/track") {
      const receipt = await hash(field(input,"receipt",10,100));
      const row = await db.prepare("SELECT id,title,state,updated FROM reports WHERE receipt=? AND id NOT LIKE 'h-%'").bind(receipt).first();
      if (!row) throw new InputError(404,"Receipt not found on this board.");
      return json(row);
    }
    if (path === "/api/tips") {
      const result = await db.prepare("INSERT INTO tips(report_id,message,contact,created) SELECT id,?,?,? FROM reports WHERE id=? AND id NOT LIKE 'h-%' AND state='active'")
        .bind(field(input,"message",10,1600),field(input,"contact",0,160),new Date().toISOString(),field(input,"id",1,40)).run();
      if (!result.meta.changes) throw new InputError(409,"This report is no longer accepting tips.");
      return json({saved:true},201);
    }
    if (path === "/api/review") {
      const state = field(input,"state",1,20);
      const transitions = new Map([["active",["pending"]],["resolved",["active"]],["withdrawn",["pending","active","resolved"]]]);
      const previous = transitions.get(state);
      if (!previous) throw new InputError(400,"Choose a valid status.");
      const id=field(input,"id",1,40),t=now(),credential=reviewer?"account":"legacy shared key";
      const where=" WHERE id=? AND id NOT LIKE 'h-%' AND state IN ("+previous.map(()=>"?").join(",")+")";
      const [, ,result]=await db.batch([
        st(db,"INSERT INTO audit(actor,action,target,note,created) SELECT ?,'board_review',id,state||' -> '||?,? FROM reports"+where,
          reviewer?.id??null,state+" ("+credential+")",t,id,...previous),
        st(db,"INSERT INTO audit(actor,action,target,note,created) SELECT ?,'board_review_rejected',id,?,? FROM reports WHERE id=? AND id NOT LIKE 'h-%' AND state NOT IN ("+previous.map(()=>"?").join(",")+")",
          reviewer?.id??null,state+" unavailable ("+credential+")",t,id,...previous),
        st(db,"UPDATE reports SET state=?,updated=?"+where,state,new Date(t).toISOString(),id,...previous)
      ]);
      if (!result.meta.changes) throw new InputError(409,"The report has changed. Refresh the review desk.");
      return json({state});
    }
  }
  throw new InputError(404,"Page not found.");
}
export default {
  async scheduled(event,env,ctx){ctx.waitUntil(maintenance(env));},
  async fetch(request, env, ctx) {
    const path=new URL(request.url).pathname;
    if(path==="/api/v2/live" && request.method==="GET") return stream(request,env);
    if(path.startsWith("/api/v2/")){const response=await platform(request,env,ctx);if(response.ok && request.method==="POST" && ctx?.waitUntil && env.LIVE)ctx.waitUntil(broadcast(request,env).catch(()=>{}));return response;}
    try {return await route(request,env);}
    catch (error) {
      if (error instanceof InputError || error instanceof Problem) return json({error:error.message},error.status);
      return json({error:"The board is temporarily unavailable. Please try again."},503);
    }
  }
};
