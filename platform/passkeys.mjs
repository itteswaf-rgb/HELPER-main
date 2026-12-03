import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {actor,password,uid,now,one,run,demand,str,b64,un64,reply,audit} from './core.mjs';
import {loginSuccess} from './auth.mjs';
export async function passkeyRoute(req,env,path,o){
 const db=env.DB,url=new URL(req.url),rpID=url.hostname,expectedOrigin=url.origin;
 const register=path.startsWith('enroll'),u=register?await actor(req,env):null;
 if(register)demand(await password(env,o.currentPassword||'',u.password),403,'Re-enter your password.');
 if(path==='remove'){const a=await actor(req,env);demand(await password(env,o.currentPassword||'',a.password),403,'Re-enter your password.');await run(db,'DELETE FROM public_keys WHERE account=?',a.id);return reply({removed:true});}
 if(path.endsWith('start')){
  const options=register?await generateRegistrationOptions({rpName:'HELPER',rpID,userName:u.email,userID:new TextEncoder().encode(u.id),attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'}}):await generateAuthenticationOptions({rpID,userVerification:'required'});
  const id=uid();await run(db,'INSERT INTO web_challenges VALUES(?,?,?,?,?)',id,register?u.id:null,register?'enroll':'login',options.challenge,now()+300000);return reply({id,options});
 }
 const session=await one(db,'DELETE FROM web_challenges WHERE id=? AND expires>? RETURNING *',str(o,'id'),now());demand(session&&session.kind===(register?'enroll':'login')&&(!register||session.account===u.id),400,'Expired passkey challenge.');
 const required={response:o.response,expectedChallenge:session.challenge,expectedOrigin,expectedRPID:rpID,requireUserVerification:true};
 if(register){let verified;try{verified=await verifyRegistrationResponse(required);}catch{}demand(verified?.verified,400,'Passkey registration failed.');const k=verified.registrationInfo.credential;await run(db,'INSERT INTO public_keys VALUES(?,?,?,?)',k.id,u.id,b64(k.publicKey),k.counter);await audit(db,u,'passkey_enroll',u.id).run();return reply({saved:true});}
 const key=await one(db,'SELECT * FROM public_keys WHERE id=?',o.response?.id||'');demand(key,401,'Passkey unavailable.');
 let verified;try{verified=await verifyAuthenticationResponse({...required,credential:{id:key.id,publicKey:un64(key.credential),counter:key.counter}});}catch{}demand(verified?.verified,401,'Passkey verification failed.');
 const a=await one(db,'SELECT * FROM accounts WHERE id=?',key.account);demand(a?.status==='active'&&a.locked_until<=now(),403,'Account unavailable.');
 const changed=await run(db,'UPDATE public_keys SET counter=? WHERE id=? AND counter=?',verified.authenticationInfo.newCounter,key.id,key.counter);demand(changed.meta.changes,409,'Try again.');return loginSuccess(env,req,a,o.remember===true);
}
