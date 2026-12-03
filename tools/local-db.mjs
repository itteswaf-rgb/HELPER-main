import {DatabaseSync} from 'node:sqlite';
import fs from 'node:fs';
import path from 'node:path';
import {fileURLToPath} from 'node:url';
export const root=fileURLToPath(new URL('../',import.meta.url));
export const migrationFiles=()=>fs.readdirSync(path.join(root,'migrations')).filter(n=>n.endsWith('.sql')).sort();
export function openDatabase(file=':memory:'){
 const db=new DatabaseSync(file);db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;');
 const table=name=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
 const applied=new Set(table('schema_migrations')?db.prepare('SELECT name FROM schema_migrations').all().map(r=>r.name):[]);
 const pending=migrationFiles().filter(n=>!applied.has(n));
 // Snapshot any database that already holds tables before changing its schema. A failed backup stops startup.
 if(file!==':memory:'&&pending.length&&db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' LIMIT 1").get()){
  const label=table('reports')&&!table('incident_cases')?'platform':pending[0].replace('.sql','');
  const backup=file+'.before-'+label+'-'+Date.now()+'.sqlite';db.exec("VACUUM INTO '"+backup.replaceAll("'","''")+"'");
 }
 db.exec('BEGIN IMMEDIATE');try{
  db.exec(fs.readFileSync(path.join(root,'schema.sql'),'utf8'));
  db.exec('CREATE TABLE IF NOT EXISTS schema_migrations(name TEXT PRIMARY KEY,applied INTEGER NOT NULL)');
  for(const n of migrationFiles()){db.exec(fs.readFileSync(path.join(root,'migrations',n),'utf8'));db.prepare('INSERT OR IGNORE INTO schema_migrations VALUES(?,?)').run(n,Date.now());}
  db.exec('COMMIT');}catch(e){db.exec('ROLLBACK');throw e;}
 function prepare(sql,params=[]){
  const q=db.prepare(sql);return {bind:(...v)=>prepare(sql,v),first:()=>q.get(...params)??null,all:()=>({results:q.all(...params)}),run:()=>({meta:{changes:q.run(...params).changes}}),execute:()=>/^\s*(SELECT|PRAGMA)\b/i.test(sql)?{results:q.all(...params)}:{meta:{changes:q.run(...params).changes}}};
 }
 return {raw:db,prepare,batch(stmts){db.exec('BEGIN IMMEDIATE');try{const vals=stmts.map(s=>s.execute());db.exec('COMMIT');return vals;}catch(e){db.exec('ROLLBACK');throw e;}}};
}

