import {demand,one,all,run,st,reply,readBytes,now,uid,need,allowed,central} from './core.mjs';
import {mediaType} from './cases.mjs';
// Counts include landmark-only reports. Both means must use the same set of valid pins.
const validPin='r.lat BETWEEN -90 AND 90 AND r.lon BETWEEN -180 AND 180';
export const areaCentroid='round(avg(r.lat) FILTER (WHERE '+validPin+'),2) AS lat,round(avg(r.lon) FILTER (WHERE '+validPin+'),2) AS lon';

function completePng(bytes){
 // mediaType has checked the signature and the first chunk's IHDR tag.
 const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(view.getUint32(8)!==13||!view.getUint32(16)||!view.getUint32(20))return false;
 let hasData=false;
 for(let offset=33;offset+12<=bytes.length;){
  const length=view.getUint32(offset),tag=view.getUint32(offset+4);
  offset+=12+length;
  if(offset>bytes.length)return false;
  if(tag===0x49444154 && length>0)hasData=true; // IDAT
  if(tag===0x49454e44)return hasData&&length===0&&offset===bytes.length; // IEND
 }
 return false;
}
export async function extras(path,req,env,u,o){
 const db=env.DB;
 if(path==='avatar'){if(req.method==='GET'){const a=await one(db,'SELECT content,mime FROM avatars WHERE account=?',u.id);demand(a,404,'No profile picture.');return new Response(new Uint8Array(a.content),{headers:{'Content-Type':a.mime,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}});}
 const bytes=await readBytes(req,128*1024);const mime=mediaType(bytes);demand(mime==='image/jpeg'||(mime==='image/png'&&completePng(bytes)),415,'Choose a complete JPEG or PNG up to 128 KiB.');await db.batch([st(db,'INSERT OR REPLACE INTO avatars VALUES(?,?,?)',u.id,bytes,mime),st(db,"UPDATE accounts SET avatar='/api/v2/avatar' WHERE id=?",u.id)]);return reply({saved:true});}
 if(path==='storage')return reply(await one(db,'SELECT (SELECT coalesce(sum(size),0) FROM evidence WHERE actor=?) AS evidenceBytes,(SELECT count(*) FROM messages WHERE sender=?) AS messages,(SELECT count(*) FROM incident_cases WHERE owner=?) AS reports,(SELECT count(*) FROM notifications WHERE account=?) AS notifications',u.id,u.id,u.id,u.id));
 if(path==='storage/clear'){demand(o.target==='read notifications',400,'Unknown storage target.');await run(db,'DELETE FROM notifications WHERE account=? AND seen=1',u.id);return reply({cleared:true});}
 if(path==='risk'){await need(db,u,'analytics');const asOf=now();
 const areas=await all(db,"SELECT r.area,count(*) AS cases,sum(CASE WHEN c.created>=? THEN 1 ELSE 0 END) AS recent,"+areaCentroid+",sum(CASE WHEN r.category='Crime' THEN 1 ELSE 0 END) AS crime FROM reports r JOIN incident_cases c ON c.report_id=r.id WHERE c.verified=1 AND (? OR c.department=?) AND c.created BETWEEN ? AND ? GROUP BY r.area COLLATE NOCASE HAVING count(*)>=5 ORDER BY cases DESC,r.area COLLATE NOCASE LIMIT 60",asOf-7*86400000,+central(u),u.department,asOf-28*86400000,asOf);
 return reply(areas.map(x=>({...x,expectedNextWeek:Number((x.cases/4).toFixed(1)),trend:x.recent>(x.cases-x.recent)/3?'rising':'steady or falling'})));}
}
