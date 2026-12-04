import worker from './worker.mjs';
import {demand,reply,requireAccountSecret} from './platform/core.mjs';
import {httpsOrigin,secureResponse} from './platform/security.mjs';
import {maintenance} from './platform/api.mjs';
export {LiveUpdates} from './worker.mjs';

const setupError='Service configuration is unavailable.';
const secretValue=value=>typeof value==='string'&&value.length>=16&&value.length<=512&&/^[A-Za-z0-9_-]+$/.test(value);
const dummyTurnstile=/^[123]x0{20,}[A-Z]{2}$/;

function hostedEnvironment(env){
 httpsOrigin(env.APP_ORIGIN);
 requireAccountSecret(env);
 demand(typeof env.DB?.prepare==='function'&&typeof env.DB?.batch==='function'
  &&typeof env.ASSETS?.fetch==='function',503,setupError);
 demand(env.DEV_CAPTCHA===undefined&&env.DEV_DELIVERY===undefined,503,setupError);
 if(env.TURNSTILE_SITE_KEY!==undefined||env.TURNSTILE_SECRET!==undefined){
  demand(secretValue(env.TURNSTILE_SITE_KEY)&&secretValue(env.TURNSTILE_SECRET)
   &&env.TURNSTILE_SITE_KEY!==env.TURNSTILE_SECRET&&env.TURNSTILE_SITE_KEY!==env.APP_SECRET
   &&env.TURNSTILE_SITE_KEY!==env.REVIEW_KEY&&env.TURNSTILE_SITE_KEY!==env.RESEND_API_KEY
   &&env.TURNSTILE_SITE_KEY!==env.TWILIO_TOKEN&&env.TURNSTILE_SITE_KEY!==env.FCM_ACCESS_TOKEN
   &&env.TURNSTILE_SITE_KEY!==env.IDENTITY_API_TOKEN
   &&!dummyTurnstile.test(env.TURNSTILE_SITE_KEY)&&!dummyTurnstile.test(env.TURNSTILE_SECRET),503,setupError);
 }
 if(env.REVIEW_KEY!==undefined){
  demand(typeof env.REVIEW_KEY==='string'&&env.REVIEW_KEY.trim().length>=32&&env.REVIEW_KEY.length<=256
   &&env.REVIEW_KEY!==env.APP_SECRET,503,setupError);
 }
 if(env.EVIDENCE!==undefined)demand(['get','put','delete'].every(method=>typeof env.EVIDENCE?.[method]==='function'),503,setupError);
 if(env.LIVE!==undefined)demand(typeof env.LIVE?.get==='function'&&typeof env.LIVE?.idFromName==='function',503,setupError);
 return Object.assign(Object.create(env),{HOSTED_RUNTIME:true});
}

export default {
 async fetch(request,env,ctx){
  const url=new URL(request.url);
  let runtime;
  try{runtime=hostedEnvironment(env);}
  catch{return secureResponse(reply({error:setupError},503),url);}
  if(url.pathname==='/'){
   url.pathname='/index.html';
   return worker.fetch(new Request(url,request),runtime,ctx);
  }
  return worker.fetch(request,runtime,ctx);
 },
 scheduled(event,env,ctx){
  ctx.waitUntil((async()=>{
   let runtime;
   try{runtime=hostedEnvironment(env);}
   catch{throw Error('HELPER scheduled configuration is unavailable.');}
   try{await maintenance(runtime);}
   catch{throw Error('HELPER scheduled maintenance failed.');}
  })());
 }
};
