// Usage: node tools/backup.mjs                 create a snapshot of the local data folder
//        node tools/backup.mjs --verify <dir>  check a snapshot
//        node tools/backup.mjs --restore <dir> restore it (stop HELPER first; current data is moved aside, never deleted)
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../',import.meta.url));
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const files=(dir,base=dir)=>fs.readdirSync(dir,{withFileTypes:true}).flatMap(e=>e.isDirectory()?files(path.join(dir,e.name),base):[path.relative(base,path.join(dir,e.name)).split(path.sep).join('/')]);
function check(db){const d=new DatabaseSync(db,{readOnly:true});try{if(d.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||d.prepare('PRAGMA foreign_key_check').all().length)throw Error('Database integrity check failed: '+db);}finally{d.close();}}
export function backup(data,destination){
 const source=path.join(data,'helper.sqlite');if(!fs.existsSync(source))throw Error('No HELPER database found in '+data);
 const out=path.join(destination,'helper-'+new Date().toISOString().replace(/[:.]/g,'-'));fs.mkdirSync(out,{recursive:true});
 const db=new DatabaseSync(source);try{db.exec('PRAGMA busy_timeout=5000');db.exec("VACUUM INTO '"+path.join(out,'helper.sqlite').replaceAll("'","''")+"'");}finally{db.close();}
 for(const name of ['app.key','review.key','evidence']){const from=path.join(data,name);if(fs.existsSync(from))fs.cpSync(from,path.join(out,name),{recursive:true});}
 check(path.join(out,'helper.sqlite'));
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(Object.fromEntries(files(out).map(f=>[f,sha(path.join(out,f))])),null,1));return out;
}
export function verify(dir){
 const list=JSON.parse(fs.readFileSync(path.join(dir,'manifest.json'),'utf8'));
 for(const required of ['helper.sqlite','app.key'])if(!list[required])throw Error('Snapshot is missing '+required);
 for(const [name,hash] of Object.entries(list)){const file=path.resolve(dir,name);if(!file.startsWith(path.resolve(dir)+path.sep)||!fs.existsSync(file)||sha(file)!==hash)throw Error('Snapshot file missing or changed: '+name);}
 check(path.join(dir,'helper.sqlite'));return list;
}
export function restore(dir,data){
 const list=verify(dir);const staging=data+'.restoring-'+Date.now();
 for(const name of Object.keys(list)){const to=path.join(staging,name);fs.mkdirSync(path.dirname(to),{recursive:true});fs.copyFileSync(path.join(dir,name),to);}
 let previous=null;if(fs.existsSync(data)){previous=data+'.replaced-'+Date.now();fs.renameSync(data,previous);}
 fs.renameSync(staging,data);return previous;
}
if(process.argv[1]&&path.resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 const data=path.resolve(process.env.HELPER_DEV_DATA||path.join(root,'.helper-local')),[flag,dir]=process.argv.slice(2);
 try{
  if(!flag)console.log('Snapshot saved to '+backup(data,path.join(root,'backups'))+'\nIt contains accounts, evidence and secret keys. Keep it private.');
  else if(flag==='--verify'&&dir){verify(path.resolve(dir));console.log('Snapshot is intact.');}
  else if(flag==='--restore'&&dir){
   try{await fetch('http://127.0.0.1:'+(process.env.PORT||8787)+'/api/v2/health',{signal:AbortSignal.timeout(1500)});throw Error('running');}catch(e){if(e.message==='running')throw Error('Stop the HELPER server before restoring.');}
   const old=restore(path.resolve(dir),data);console.log('Restored.'+(old?' Previous data kept in '+old:''));}
  else throw Error('Use no arguments, --verify <folder>, or --restore <folder>.');
 }catch(e){console.error(e.message);process.exit(1);}
}
