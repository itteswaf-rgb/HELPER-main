import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {once} from 'node:events';
import {chromium} from 'playwright-core';
import {root} from '../tools/local-db.mjs';
const data=await mkdtemp(path.join(tmpdir(),'helper-guidance-'));
const port='18993', origin='http://127.0.0.1:'+port;
const server=spawn(process.execPath,['--experimental-sqlite','tools/dev.mjs'],{
  cwd:root,env:{...process.env,PORT:port,HELPER_DEV_DATA:data},stdio:['ignore','pipe','inherit']});
let browser;
try{
  await Promise.race([once(server.stdout,'data'),once(server,'exit').then(()=>{throw Error('Server exited');})]);
  browser=await chromium.launch({executablePath:process.env.HELPER_BROWSER||'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'});
  for(const width of [320,1440]){
    const page=await browser.newPage({viewport:{width,height:width===320?568:900}});
    for(const url of ['/','/directory.html']){
      await page.goto(origin+url,{waitUntil:'networkidle'});
      const requests=[]; const watch=req=>requests.push(req.url());page.on('request',watch);
      const launch=page.locator('.qg-launch'),dialog=page.locator('#qg-panel'),q=dialog.locator('input');
      await launch.focus();await page.keyboard.press('Enter');
      assert.ok(await dialog.isVisible());assert.ok(await dialog.locator('.qg-close').evaluate(e=>e===document.activeElement));
      await dialog.getByRole('button',{name:'Fire',exact:true}).click();
      await dialog.getByRole('button',{name:'The building is on fire'}).click();
      assert.match(await dialog.locator('.qg-history').innerText(),/call 999/i);
      await dialog.locator('select').selectOption('bn');
      assert.match(await dialog.locator('.qg-history').innerText(),/৯৯৯/);
      await q.fill('fire and flood');await q.press('Enter');
      assert.equal(await dialog.locator('.qg-topics button').count(),2);
      await q.press('Escape');assert.ok(await launch.evaluate(e=>e===document.activeElement));await launch.press('Enter');
      assert.match(await dialog.locator('.qg-history').innerText(),/fire and flood/);
      await dialog.locator('.qg-reset').click();assert.equal(await dialog.locator('.qg-history').innerText(),'');
      const box=await dialog.boundingBox();assert.ok(box.x>=0 && box.x+box.width<=width+1 && box.y>=0);
      assert.equal(requests.length,0);page.off('request',watch);
    }
    await page.close();console.log('PASS both public pages at width',width);
  }
}finally{try{await browser?.close();}finally{server.kill();}}
