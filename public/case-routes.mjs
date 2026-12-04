export function validMapPoint(point){
 return Number.isFinite(point?.lat)&&Math.abs(point.lat)<=90&&
  Number.isFinite(point.lon)&&Math.abs(point.lon)<=180;
}

export function caseRoutes({item,staff,responders},at=Date.now()){
 if(!staff||!validMapPoint(item)||['Resolved','False / Needs Review'].includes(item.stage))return [];
 const routes=[],origins=new Set();
 for(const point of responders||[]){
  if(!validMapPoint(point)||point.stale||!Number.isFinite(point.seen)||point.seen>at||point.seen<at-120000)continue;
  if(point.lat===item.lat&&point.lon===item.lon)continue;
  const key=point.lat+','+point.lon;
  if(origins.has(key))continue;
  origins.add(key);
  routes.push([[point.lat,point.lon],[item.lat,item.lon]]);
 }
 return routes;
}
