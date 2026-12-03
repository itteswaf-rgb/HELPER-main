import {$,state,api,show,esc,a,title,panel,field,select,check,form,bind,click,toast,navTo,depts} from './ui.mjs';
const mail=field('Email address','email','email','','autocomplete="email" required'),pw=field('Password','password','password','','minlength="10" maxlength="160" autocomplete="new-password" required');
const links='<p><a href="#receipt">Track a private case receipt</a></p><div class="row">'+a('register','Create an account')+a('forgot','Reset password')+a('resend','Resend verification')+'</div>';
async function signed(result){state.user=result.user;navTo('home');}
export async function authscreen(path,parts){
 if(path==='receipt'){show(title('Track a case receipt')+form('track',field('Private receipt','receipt','text','','required minlength="72" maxlength="72"'),'Track case'));bind('track',async o=>{const r=await api('receipt',o);show(title('Case status')+panel(r.stage,esc(r.id))+a('signin','Sign in'));});return;}
 if(path==='signin'||path==='home'){
  show('<div class="hero"><h1>Emergency workspace</h1><p>Report an emergency, follow a case, or reach your response team.</p></div>'+form('login','<h2>Sign in to HELPER</h2>'+field('Email or phone number','identifier','text','','autocomplete="username" required')+field('Password','password','password','','autocomplete="current-password" required')+check('Remember this device','remember'),'Continue')+'<div class="row"><button id="pass">Sign in with a passkey</button></div>'+links);
  bind('login',async o=>{const r=await api('auth/login',{...o,remember:!!o.remember});otpLogin(r);});click('pass',async()=>{const v=await api('passkeys/login-start',{});const response=await window.SimpleWebAuthnBrowser.startAuthentication({optionsJSON:v.options});await signed(await api('passkeys/login-finish',{id:v.id,response}));});return;
 }
 if(path==='register'){
  const staff=parts[1]==='authority';show(title(staff?'Authority registration':'Citizen registration','Both contact channels and an identity review are required for activation.')+'<div class="row">'+a('register','Citizen')+a('register/authority','Authority')+'</div>'+form('register',field('Full name','name','text','','autocomplete="name" required')+mail+field('Phone number','phone','tel','','autocomplete="tel" required')+pw+(staff?select('Department','department',depts)+field('Official designation','designation','text','','required')+field('Office / agency','office','text','','required'):select('Identity document','document_type',['NID','Passport','Birth certificate']))+field(staff?'Employee / work ID':'Document number','document','text','','required minlength="3"')+'<div id="captcha"></div>','Register')+a('signin','Back to sign in'));
  let token='';if(state.cap.captcha==='development'){token='local-development';$('#captcha').textContent='Local development verification. Codes are recorded in the development mailbox.';}
  else if(state.cap.captcha){const host=$('#captcha');const load=()=>window.turnstile.render(host,{sitekey:state.cap.captcha,callback:v=>token=v});if(window.turnstile)load();else{let s=document.createElement('script');s.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';s.onload=load;document.head.append(s);}}
  else $('#captcha').textContent='Registration is unavailable until the operator connects CAPTCHA.';
  bind('register',async o=>{const r=await api('auth/register',{...o,kind:staff?'authority':'citizen',captcha:token});verification(r.verification);});return;
 }
 if(path==='verify'){verification({email:parts[1]},parts[2]);return;}
 if(path==='forgot'||path==='resend'){
  show(title(path==='forgot'?'Reset your password':'Resend verification')+form('code',select('Delivery channel','channel',[['email','Email'],['sms','SMS']])+field('Email or phone number','identifier','text','','required'),'Request a code')+a('signin','Back to sign in'));
  bind('code',async o=>{const r=await api('auth/'+path,o);if(path==='resend'){verification({[o.channel]:r.challenge});return;}show(title('Choose a new password')+form('reset',field('Verification code','code','text','','inputmode="numeric" autocomplete="one-time-code" required')+pw,'Reset password'));bind('reset',async v=>{await api('auth/reset',{...v,challenge:r.challenge});toast('Password changed. Sign in again.');navTo('signin');});});
 }
}
function otpLogin(r){
 show(title('Verify your sign-in',r.method==='totp'?'Use the code in your authenticator app.':'Enter the code sent through your selected channel when delivery is available.')+form('otp',field('Six-digit code','code','text','','inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" required'),'Sign in')+a('signin','Start again'));
 bind('otp',async o=>signed(await api('auth/login/verify',{...o,challenge:r.challenge})));
}
function verification(ids,code=''){
 show(title('Verify your contacts','After both contact checks, an authorized reviewer must approve your identity.')+Object.entries(ids).filter(([,v])=>v).map(([k])=>form('v-'+k,field(k==='sms'?'SMS verification code':'Email verification code','code','text',code,'autocomplete="one-time-code" inputmode="numeric" pattern="[0-9]{6}" required'),'Verify')).join('')+'<div class="row">'+a('resend','Resend a code')+a('signin','Sign in')+'</div>');
 for(const [k,id] of Object.entries(ids))bind('v-'+k,async(o,f)=>{await api('auth/verify',{challenge:id,code:o.code});f.replaceChildren(document.createTextNode('Contact verified.'));});
}

