export const day=86_400_000;

// Insert imported/legacy coordinate shapes as well as cases the current intake UI can create.
export function seedGeography(db,owner,at){
 const report=db.prepare("INSERT INTO reports(id,receipt,category,title,area,landmark,details,occurred,updated,state,reference,contact,lat,lon) VALUES(?,?,?,'Private fixture title',?,'Fixture landmark','Private fixture narrative','fixture','fixture','pending','','',?,?)");
 const incident=db.prepare("INSERT INTO incident_cases(report_id,owner,visibility,anonymous,severity,sos,stage,verified,department,created,changed) VALUES(?,?,'authority',1,'routine',0,'Pending',?,?,?,?)");
 let n=0;
 function put(area,lat,lon,{dept='fire',age=day,verified=1,category='Fire',accountCase=true}={}){
  const id='h-geo-'+(++n);
  report.run(id,id,category,area,lat,lon);
  if(accountCase)incident.run(id,owner,verified,dept,at-age,at-age);
 }
 put('Badda',23.70,90.30,{age:7*day});
 put('badda',23.82,90.46,{age:28*day});
 put('BADDA',null,null,{age:7*day+1});
 put('Badda',24.8,null);
 put('badda',null,89.7);
 put('Badda',24,91,{age:28*day+1});
 put('Badda',0,0,{verified:0});
 put('Badda',0,0,{accountCase:false});
 for(let i=0;i<3;i++)put('Kalshi',null,null);
 put('Kalshi',91,90);put('Kalshi',23,181);
 for(let i=0;i<4;i++)put('Tejgaon',23,90);
 put('Tejgaon',23,90,{verified:0});
 put('Tejgaon',28,85,{dept:'police',category:'Crime'});
 for(let i=0;i<5;i++)put('Police area',20,80,{dept:'police',category:'Crime'});
}
