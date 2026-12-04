import test from 'node:test';
import assert from 'node:assert/strict';
import {caseRoutes} from '../public/case-routes.mjs';

const at=180000, item={lat:23.8,lon:90.4,stage:'Responders Dispatched'};
const first={lat:23.7,lon:90.3,seen:at-120000},second={lat:23.9,lon:90.5,seen:at};
test('G10 builds independent straight lines from distinct shared origins to the current incident',()=>{
 const data={item,staff:true,responders:[first,second,{...first}, {...item,seen:at}]};
 assert.deepEqual(caseRoutes(data,at),[[[23.7,90.3],[23.8,90.4]],[[23.9,90.5],[23.8,90.4]]]);
 assert.deepEqual(caseRoutes({...data,item:{...item,lat:23.85}},at)[0][1],[23.85,90.4]);
});
test('G10 omits unavailable, malformed, stale and unauthorized geometry',()=>{
 const data={item,staff:true,responders:[first]};
 for(const override of [{staff:false},{responders:[]},{responders:null},...['Resolved','False / Needs Review'].map(stage=>({item:{...item,stage}}))]){
  assert.deepEqual(caseRoutes({...data,...override},at),[]);
 }
 for(const bad of [{lat:null},{lon:undefined},{lat:91},{lon:-181},{lat:'23.7'},{lon:Infinity}]){
  assert.deepEqual(caseRoutes({...data,item:{...item,...bad}},at),[]);
  assert.deepEqual(caseRoutes({...data,responders:[{...first,...bad}]},at),[]);
 }
 for(const config of [{seen:null},{seen:at+1},{seen:at-120001},{stale:true}]){
  assert.deepEqual(caseRoutes({...data,responders:[{...first,...config}]},at),[]);
 }
});
