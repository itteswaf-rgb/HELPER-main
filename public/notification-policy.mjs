export const alertSeverities=['routine','urgent','critical'];
const publicAlerts=['nearby','sos','Safety tip','Announcement','Curfew','Evacuation','Emergency warning'];
const essentialKinds=['sos','security','duty-critical','Evacuation','Emergency warning','Curfew'];
export function essentialAlert(alert){
 return essentialKinds.includes(alert.kind)||alert.severity==='critical';
}
export function wantsAlert(preferences,alert){
 if(essentialAlert(alert))return true;
 const mode=preferences.mode||'all';
 if(mode==='silent'||mode==='critical'||(mode==='nearby'&&!publicAlerts.includes(alert.kind)))return false;
 return (!alert.category||!Array.isArray(preferences.alertCategories)||preferences.alertCategories.includes(alert.category))&&
  (!alert.severity||!Array.isArray(preferences.alertSeverities)||preferences.alertSeverities.includes(alert.severity));
}

export function notificationBatch(pending,preferences,lastOrdinary,at,cooldown){
 const eligible=pending.filter(alert=>wantsAlert(preferences,alert));
 const essentials=eligible.filter(essentialAlert);
 if(essentials.length)return {show:essentials,remaining:eligible.filter(alert=>!essentialAlert(alert)),lastOrdinary};
 if(at-lastOrdinary<cooldown)return {show:[],remaining:eligible,lastOrdinary};
 return {show:eligible,remaining:[],lastOrdinary:eligible.length?at:lastOrdinary};
}
