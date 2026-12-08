import {generateRegistrationOptions,verifyRegistrationResponse,generateAuthenticationOptions,verifyAuthenticationResponse} from '@simplewebauthn/server';
import {actor,password,uid,now,one,run,st,demand,str,b64,un64,reply,audit} from './core.mjs';
import {loginSuccess} from './auth.mjs';
import {accountWrites} from './accounts.mjs';
export async function passkeyRoute(req,env,path,o){
 demand(['enroll-start','enroll-finish','login-start','login-finish','remove'].includes(path),404,'Passkey route unavailable.');
 const db=env.DB,url=new URL(req.url),rpID=url.hostname,expectedOrigin=url.origin;
 const register=path.startsWith('enroll'),u=register?await actor(req,env):null;
 if(register)demand(await password(env,o.currentPassword||'',u.password),403,'Re-enter your password.');
 if(path==='remove'){const a=await actor(req,env);demand(await password(env,o.currentPassword||'',a.password),403,'Re-enter your password.');await accountWrites(db,a,[st(db,'DELETE FROM public_keys WHERE account=?',a.id),st(db,'DELETE FROM web_challenges WHERE account=?',a.id),audit(db,a,'passkey_remove',a.id)]);return reply({removed:true});}
 if(path.endsWith('start')){
  const options=register?await generateRegistrationOptions({rpName:'HELPER',rpID,userName:u.email,userID:new TextEncoder().encode(u.id),attestationType:'none',authenticatorSelection:{residentKey:'required',userVerification:'required'}}):await generateAuthenticationOptions({rpID,userVerification:'required'});
  const id=uid(),challenge=st(db,'INSERT INTO web_challenges VALUES(?,?,?,?,?)',id,register?u.id:null,register?'enroll':'login',options.challenge,now()+300000);
  if(register)await accountWrites(db,u,[challenge]);else await challenge.run();
  return reply({id,options});
 }
 demand(o.response&&typeof o.response==='object'&&!Array.isArray(o.response),400,'Invalid passkey response.');
 const credential=str(o.response,'id',1,2048);demand(/^[A-Za-z0-9_-]+$/.test(credential),400,'Invalid passkey response.');
 const id=str(o,'id'),scope=' WHERE id=? AND expires>? AND kind=? AND account IS ?';
 const args=[id,now(),register?'enroll':'login',u?.id??null];
 const session=await one(db,register?'SELECT * FROM web_challenges'+scope:'DELETE FROM web_challenges'+scope+' RETURNING *',...args);
 demand(session,400,'Expired passkey challenge.');
 const required={response:o.response,expectedChallenge:session.challenge,expectedOrigin,expectedRPID:rpID,requireUserVerification:true};
 if(register){
  let verified;try{verified=await verifyRegistrationResponse(required);}catch{}
  const consume=st(db,'DELETE FROM web_challenges'+scope,...args);
  if(!verified?.verified){await consume.run();demand(false,400,'Passkey registration failed.');}
  const k=verified.registrationInfo.credential;
  const currentChallenge=st(db,'INSERT INTO operations_precondition(satisfied) SELECT EXISTS(SELECT 1 FROM web_challenges'+scope+' AND challenge=?)',
   id,now(),'enroll',u.id,session.challenge);
  await accountWrites(db,u,[currentChallenge,consume,st(db,'INSERT INTO public_keys VALUES(?,?,?,?)',k.id,u.id,b64(k.publicKey),k.counter),audit(db,u,'passkey_enroll',u.id)]);
  return reply({saved:true});
 }
 const key=await one(db,'SELECT * FROM public_keys WHERE id=?',credential);demand(key,401,'Passkey unavailable.');
 let verified;try{verified=await verifyAuthenticationResponse({...required,credential:{id:key.id,publicKey:un64(key.credential),counter:key.counter}});}catch{}demand(verified?.verified,401,'Passkey verification failed.');
 const a=await one(db,'SELECT * FROM accounts WHERE id=?',key.account);demand(a?.status==='active'&&a.locked_until<=now(),403,'Account unavailable.');
 const changed=await run(db,'UPDATE public_keys SET counter=? WHERE id=? AND counter=?',verified.authenticationInfo.newCounter,key.id,key.counter);demand(changed.meta.changes,409,'Try again.');return loginSuccess(env,req,a,o.remember===true,key.id);
}
