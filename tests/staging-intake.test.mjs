import test from 'node:test';
import assert from 'node:assert/strict';
import staging from '../staging.mjs';
import {openDatabase} from '../tools/local-db.mjs';

test('staging visitors can submit reports for review only when intake is enabled', async t => {
  const origin = 'https://demo.example.test';
  const DB = openDatabase();
  t.after(() => DB.raw.close());
  const env = {DB, APP_ORIGIN: origin, APP_SECRET: 'disposable staging intake test secret', ASSETS: {fetch: () => new Response()}};
  const report = {category:'other', title:'Demo report', area:'Test area', landmark:'Test hall',
    details:'Disposable university demonstration.', occurred:new Date().toISOString(), state:'active'};
  function request(path, data, headers = {}, host = origin) {
    return staging.fetch(new Request(host + path, data ? {method:'POST',
      headers:{'Content-Type':'application/json', Origin:origin, ...headers}, body:JSON.stringify(data)} : {}), env);
  }
  assert.equal((await request('/api/reports', report)).status, 403);
  env.STAGING_PUBLIC_REPORTS = 'enabled';
  assert.equal((await request('/api/reports', report, {}, 'https://other.example.test')).status, 421);
  assert.equal((await request('/api/reports', report, {Origin:'https://other.example.test'})).status, 403);
  assert.equal((await request('/api/reports', {})).status, 400);
  const response = await request('/api/reports', report);
  assert.equal(response.status, 201);
  const {id, receipt, state} = await response.json();
  assert.equal(state, 'pending');
  const tracked = await (await request('/api/track', {receipt})).json();
  assert.equal(tracked.id, id);
  assert.equal(tracked.state, 'pending');
  assert.deepEqual(await (await request('/api/reports')).json(), []);
  assert.equal((await request('/api/review', {id, state:'active'})).status, 403);
  assert.equal((await request('/api/tips', {id})).status, 403);
  for (const status of [201, 201, 429]) assert.equal((await request('/api/reports', report)).status, status);
  assert.equal(DB.raw.prepare("SELECT COUNT(*) AS n FROM reports WHERE state='pending'").get().n, 3);
});
