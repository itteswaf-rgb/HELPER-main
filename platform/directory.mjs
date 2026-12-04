import {need,str,uid,reply,all,st,audit,now,demand} from './core.mjs';
function safeSource(value){
 try{const url=new URL(value);return /^https:\/\//i.test(value)&&url.protocol==='https:'&&!url.username&&!url.password;}
 catch{return false;}
}
export async function directory(env,req,u,input){
 if(req.method==='GET')return reply(await all(env.DB,'SELECT s.id,s.name,s.area,s.phone,s.source,s.department,s.checked,l.lat,l.lon FROM service_directory s LEFT JOIN directory_locations l ON l.service=s.id WHERE s.published=1 ORDER BY s.name LIMIT 500'));
 await need(env.DB,u,'config');const phone=str(input,'phone',3,23),source=str(input,'source',8,300),name=str(input,'name',2,100),area=str(input,'area',2,80);
 demand(/^\+?[0-9 ()-]+$/.test(phone)&&safeSource(source),400,'Enter a callable number and an HTTPS source without credentials.');
 const id=input.id==null?uid():str(input,'id',1,100),located=input.lat!=null||input.lon!=null;if(located)demand(Number.isFinite(input.lat)&&Math.abs(input.lat)<=90&&Number.isFinite(input.lon)&&Math.abs(input.lon)<=180,400,'Enter both a valid latitude and longitude.');await env.DB.batch([st(env.DB,'INSERT INTO service_directory VALUES(?,?,?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET name=excluded.name,area=excluded.area,phone=excluded.phone,source=excluded.source,department=excluded.department,checked=excluded.checked,published=excluded.published',id,name,area,phone,source,str(input,'department'),now(),input.published===false?0:1),located?st(env.DB,'INSERT OR REPLACE INTO directory_locations VALUES(?,?,?)',id,input.lat,input.lon):st(env.DB,'DELETE FROM directory_locations WHERE service=?',id),audit(env.DB,u,'directory_edit',id)]);return reply({id});
}
