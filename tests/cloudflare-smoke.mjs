// Run against a local Wrangler dry-run bundle. All bindings are disposable.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {Miniflare} from 'miniflare';
import {openDatabase,root} from '../tools/local-db.mjs';
import {issueSession} from '../platform/core.mjs';
import {png} from './media-fixtures.mjs';

test('Cloudflare bundle serves the intended assets and uses local D1 and private R2',async t=>{
 const fixture=fs.mkdtempSync(path.join(os.tmpdir(),'helper-cloudflare-smoke-'));
 const bundle=path.resolve(process.env.HELPER_CLOUDFLARE_BUNDLE||path.join(root,'.wrangler','hosted-check-bundle','hosted.js'));
 const origin='https://helper.example.test',secret='disposable workerd smoke secret only';
 const assets=path.join(fixture,'public');
 fs.cpSync(path.join(root,'public'),assets,{recursive:true});
 const privateFixtures=['.env','app.key','helper.sqlite','development-mailbox.jsonl','bootstrap-admin.sql'];
 for(const name of privateFixtures)fs.writeFileSync(path.join(assets,name),'disposable private canary');
 const config=JSON.parse(fs.readFileSync(path.join(root,'wrangler.example.jsonc'),'utf8'));
 const mf=new Miniflare({workers:[{config:{name:'helper-cloudflare-smoke',compatibilityDate:config.compatibility_date,
  manifest:{mainModule:'hosted.js',modules:{'hosted.js':{type:'esm',contents:fs.readFileSync(bundle,'utf8')}}},
  assets:{directory:assets,hasUserWorker:true,htmlHandling:config.assets.html_handling,runWorkerFirst:config.assets.run_worker_first},
  env:{ASSETS:{type:'assets'},DB:{type:'d1',id:'fixture-db'},EVIDENCE:{type:'r2',name:'fixture-evidence'},
   APP_ORIGIN:{type:'text',value:origin},APP_SECRET:{type:'text',value:secret}}
 }}],resourcePersistencePath:fixture,cf:false,enableDevRegistry:false,telemetry:{enabled:false}});
 t.after(async()=>{await mf.dispose();fs.rmSync(fixture,{recursive:true,force:true});});

 const db=await mf.getD1Database('DB','helper-cloudflare-smoke'),source=openDatabase();
 try{
  for(const {sql} of source.raw.prepare("SELECT sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY rowid").all())
   await db.prepare(sql).run();
 }finally{source.raw.close();}
 await db.prepare("INSERT INTO departments VALUES('fire','Fire')").run();
 const account=async who=>{
  await db.prepare("INSERT INTO accounts(id,name,email,phone,password,status,document_type,created) VALUES(?,?,?,?,?,'active','fixture',?)")
   .bind(who,who,who+'@fixture.invalid',who,'fixture',Date.now()).run();
  const session=await issueSession({DB:db,APP_SECRET:secret,HOSTED_RUNTIME:true},{id:who},'smoke',false);
  return session.cookie.split(';')[0];
 };
 const owner=await account('owner'),other=await account('other');
 const request=(route,init)=>mf.dispatchFetch(origin+route,init);
 const homepage=await request('/');
 assert.equal(homepage.status,200);assert.match(await homepage.text(),/Community board/);
 assert.equal((await request('/workspace.html')).headers.get('X-Frame-Options'),'DENY');
 const css=await request('/workspace.css');
 assert.equal(css.status,200);assert.equal(css.headers.get('X-Content-Type-Options'),'nosniff');
 for(const hidden of ['/tools/dev.mjs','/tests/hosted.test.mjs','/worker.mjs','/schema.sql','/.dev.vars','/__scheduled',...privateFixtures.map(name=>'/'+name)])
  assert.equal((await request(hidden)).status,404,hidden);
 assert.deepEqual(await (await request('/api/v2/health')).json(),{status:'ok'});
 assert.equal((await request('/api/v2/me',{headers:{Cookie:owner}})).status,200);
 const passkey=await request('/api/v2/passkeys/login-start',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'});
 assert.equal(passkey.status,200);assert.equal((await passkey.json()).options.rpId,'helper.example.test');
 const incident=await request('/api/v2/cases',{method:'POST',headers:{Cookie:owner,'Content-Type':'application/json'},
  body:JSON.stringify({category:'Fire',title:'Fixture smoke',area:'Mirpur',landmark:'Test shelter',
   details:'Disposable Cloudflare evidence fixture.',visibility:'authority'})});
 const saved=await incident.json();assert.equal(incident.status,201,JSON.stringify(saved));
 const upload=await request('/api/v2/cases/'+saved.id+'/evidence',{method:'POST',headers:{Cookie:owner,'Content-Type':'image/png'},body:png});
 const file=await upload.json();assert.equal(upload.status,201,JSON.stringify(file));
 const media=await mf.getR2Bucket('EVIDENCE','helper-cloudflare-smoke');
 assert.equal((await media.head(file.id)).size,png.length);
 const evidence='/api/v2/evidence/'+file.id;
 assert.equal((await request(evidence)).status,401);
 assert.equal((await request(evidence,{headers:{Cookie:other}})).status,404);
 const authorized=await request(evidence,{headers:{Cookie:owner}});
 assert.equal(authorized.headers.get('Content-Disposition'),'attachment');
 assert.deepEqual(Buffer.from(await authorized.arrayBuffer()),png);
});
