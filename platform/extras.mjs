import {demand,one,all,run,st,reply,readBytes,now,uid,need,allowed,central} from './core.mjs';
import {mediaType} from './cases.mjs';
export async function extras(path,req,env,u,o){
 const db=env.DB;
 if(path==='avatar'){if(req.method==='GET'){const a=await one(db,'SELECT content,mime FROM avatars WHERE account=?',u.id);demand(a,404,'No profile picture.');return new Response(a.content,{headers:{'Content-Type':a.mime,'X-Content-Type-Options':'nosniff','Cache-Control':'private, no-store'}});}
 const bytes=await readBytes(req,128*1024);const mime=mediaType(bytes);demand(['image/jpeg','image/png'].includes(mime),415,'Choose a JPEG or PNG under 128 KB.');await db.batch([st(db,'INSERT OR REPLACE INTO avatars VALUES(?,?,?)',u.id,bytes,mime),st(db,"UPDATE accounts SET avatar='/api/v2/avatar' WHERE id=?",u.id)]);return reply({saved:true});}
 if(path==='storage')return reply(await one(db,'SELECT (SELECT coalesce(sum(size),0) FROM evidence WHERE actor=?) AS evidenceBytes,(SELECT count(*) FROM messages WHERE sender=?) AS messages,(SELECT count(*) FROM incident_cases WHERE owner=?) AS reports,(SELECT count(*) FROM notifications WHERE account=?) AS notifications',u.id,u.id,u.id,u.id));
 if(path==='storage/clear'){demand(o.target==='read notifications',400,'Unknown storage target.');await run(db,'DELETE FROM notifications WHERE account=? AND seen=1',u.id);return reply({cleared:true});}
 if(path==='risk'){await need(db,u,'analytics');const args=[+central(u),u.department,now()-28*86400000];
 const areas=await all(db,"SELECT r.area,count(*) AS cases,sum(CASE WHEN c.created>=? THEN 1 ELSE 0 END) AS recent,round(avg(r.lat),2) AS lat,round(avg(r.lon),2) AS lon,sum(CASE WHEN r.category='Crime' THEN 1 ELSE 0 END) AS crime FROM reports r JOIN incident_cases c ON c.report_id=r.id WHERE c.verified=1 AND (? OR c.department=?) AND c.created>=? GROUP BY lower(r.area) HAVING count(*)>=5 ORDER BY cases DESC LIMIT 60",now()-7*86400000,...args);
 return reply(areas.map(x=>({...x,expectedNextWeek:Number((x.cases/4).toFixed(1)),trend:x.recent>(x.cases-x.recent)/3?'rising':'steady or falling'})));}
}
