import {all,one,now} from './core.mjs';
export const emergencyCategories=['Crime','Fire','Medical Emergency','Accident','Natural Disaster','Other Critical Emergencies'];
export const routing={'Crime':'police','Fire':'fire','Medical Emergency':'medical','Accident':'ambulance','Natural Disaster':'disaster','Other Critical Emergencies':'other'};
const words=text=>[...new Set(text.toLowerCase().normalize('NFKC').match(/[\p{L}\p{N}]{2,}/gu)||[])];
const hints=[/theft|robbery|চুরি/i,/fire|smoke|আগুন/i,/medical|ambulance|breathing|অসুস্থ/i,/collision|crash|accident|দুর্ঘটনা/i,/flood|cyclone|storm|বন্যা/i];
const version='helper-category-v2';
export const reviewThreshold=0.70;
export function classify(text,examples=[]){
 const tokens=words(text);if(examples.length<20||new Set(examples.map(i=>i.category)).size<2){const i=hints.findIndex(x=>x.test(text));return {category:emergencyCategories[i<0?5:i],model:'Keyword suggestions',version,confidence:null,basis:'keyword_fallback'};}
 const vocab=new Set(),models=new Map();
 for(const e of examples){const m=models.get(e.category)||{n:0,total:0,counts:new Map()};m.n++;for(const w of words(e.details)){m.counts.set(w,(m.counts.get(w)||0)+1);m.total++;vocab.add(w);}models.set(e.category,m);}
 const matched=tokens.filter(w=>vocab.has(w));
 const scores=[...models].map(([category,m])=>[Math.log(m.n/examples.length)+matched.reduce((s,w)=>s+Math.log(((m.counts.get(w)||0)+1)/(m.total+vocab.size)),0),category]).sort((a,b)=>b[0]-a[0]);
 // Normalize the existing log scores over the represented classes. Priors alone are insufficient evidence.
 const confidence=matched.length?1/scores.reduce((sum,[s])=>sum+Math.exp(s-scores[0][0]),0):null;
 return {category:scores[0][1],model:'Naive Bayes / verified local cases',version,confidence,basis:matched.length?'normalized_model_score':'no_matching_terms'};
}
const verifiedExamples='SELECT r.details,r.category FROM reports r JOIN incident_cases c ON r.id=c.report_id WHERE c.verified=1';
const recentExamples=' ORDER BY c.changed DESC,c.report_id LIMIT 400';
export const training=(db,owner)=>all(db,verifiedExamples+' AND c.owner=?'+recentExamples,owner);
export const departmentTraining=(db,department,central)=>all(db,verifiedExamples+' AND (? OR c.department=?)'+recentExamples,+central,department);
export async function assess(db,u,details){
 const duplicate=await one(db,'SELECT r.id FROM reports r JOIN incident_cases c ON c.report_id=r.id WHERE c.owner=? AND r.details=? AND c.created>? LIMIT 1',u.id,details,now()-3600000);
 const prediction=classify(details,await training(db,u.id));const flags=duplicate?['Repeated description within one hour']:[];
 const previous=await one(db,"SELECT count(*) AS n FROM incident_cases c JOIN case_history h ON c.report_id=h.report WHERE c.owner=? AND h.kind='review' AND h.body='false' AND h.created>?",u.id,now()-30*86400000);if(previous.n>=2)flags.push('Repeated reports marked false by staff; human review requested');return {...prediction,flags};
}

