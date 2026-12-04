// Usage: node tools/backup.mjs                 create a snapshot of the local data folder
//        node tools/backup.mjs --verify <dir>  check a snapshot
//        node tools/backup.mjs --restore <dir> restore it (stop HELPER first; current data is moved aside, never deleted)
import fs from 'node:fs';import path from 'node:path';import {createHash} from 'node:crypto';import {DatabaseSync} from 'node:sqlite';import {fileURLToPath} from 'node:url';
import {evidenceKey} from '../platform/media.mjs';
const root=fileURLToPath(new URL('../',import.meta.url));
const topLevel=['helper.sqlite','app.key','review.key'];
function snapshotFile(dir,name){
 const parts=name.split('/');
 if(!topLevel.includes(name)&&!(parts.length===2&&parts[0]==='evidence'&&evidenceKey(parts[1])))throw Error('Invalid snapshot file name.');
 if(parts.length===2&&!fs.lstatSync(path.join(dir,'evidence')).isDirectory())throw Error('Invalid snapshot evidence directory.');
 const file=path.join(dir,name);
 if(!fs.existsSync(file)||!fs.lstatSync(file).isFile())throw Error('Snapshot file missing or changed.');
 return file;
}
const sha=file=>createHash('sha256').update(fs.readFileSync(file)).digest('hex');
function check(db){const d=new DatabaseSync(db,{readOnly:true});try{if(d.prepare('PRAGMA integrity_check').get().integrity_check!=='ok'||d.prepare('PRAGMA foreign_key_check').all().length)throw Error('Database integrity check failed: '+db);}finally{d.close();}}
export function backup(data,destination){
 const source=path.join(data,'helper.sqlite');if(!fs.existsSync(source))throw Error('No HELPER database found in '+data);
 const names=topLevel.filter(name=>fs.existsSync(path.join(data,name))),evidence=path.join(data,'evidence');
 if(fs.existsSync(evidence)){
  if(!fs.lstatSync(evidence).isDirectory())throw Error('Invalid snapshot evidence directory.');
  names.push(...fs.readdirSync(evidence).map(name=>'evidence/'+name));
 }
 names.forEach(name=>snapshotFile(data,name));
 fs.mkdirSync(destination,{recursive:true,mode:0o700});
 const out=fs.mkdtempSync(path.join(destination,'helper-'+new Date().toISOString().replace(/[:.]/g,'-')+'-'));
 const db=new DatabaseSync(source);try{db.exec('PRAGMA busy_timeout=5000');db.exec("VACUUM INTO '"+path.join(out,'helper.sqlite').replaceAll("'","''")+"'");}finally{db.close();}
 for(const name of names.filter(name=>name!=='helper.sqlite')){
  const to=path.join(out,name);fs.mkdirSync(path.dirname(to),{recursive:true,mode:0o700});
  fs.copyFileSync(snapshotFile(data,name),to,fs.constants.COPYFILE_EXCL);
 }
 check(path.join(out,'helper.sqlite'));
 fs.writeFileSync(path.join(out,'manifest.json'),JSON.stringify(Object.fromEntries(names.map(name=>[name,sha(snapshotFile(out,name))])),null,1),{mode:0o600});return out;
}
export function verify(dir){
 const manifest=path.join(dir,'manifest.json');
 if(!fs.lstatSync(manifest).isFile())throw Error('Invalid snapshot manifest.');
 const list=JSON.parse(fs.readFileSync(manifest,'utf8'));
 if(!list||typeof list!=='object'||Array.isArray(list))throw Error('Invalid snapshot manifest.');
 for(const required of ['helper.sqlite','app.key'])if(!Object.hasOwn(list,required))throw Error('Snapshot is missing '+required);
 for(const [name,hash] of Object.entries(list)){
  if(typeof hash!=='string'||!/^[0-9a-f]{64}$/.test(hash)||sha(snapshotFile(dir,name))!==hash)throw Error('Snapshot file missing or changed.');
 }
 check(path.join(dir,'helper.sqlite'));return list;
}
export function restore(dir,data){
 const list=verify(dir),staging=fs.mkdtempSync(data+'.restoring-');
 for(const [name,hash] of Object.entries(list)){
  const to=path.join(staging,name);fs.mkdirSync(path.dirname(to),{recursive:true,mode:0o700});
  fs.copyFileSync(snapshotFile(dir,name),to,fs.constants.COPYFILE_EXCL);
  if(sha(to)!==hash)throw Error('Snapshot file changed during restore.');
 }
 let previous=null;if(fs.existsSync(data)){previous=data+'.replaced-'+Date.now();fs.renameSync(data,previous);}
 try{fs.renameSync(staging,data);}
 catch(error){if(previous&&!fs.existsSync(data))fs.renameSync(previous,data);throw error;}
 return previous;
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
