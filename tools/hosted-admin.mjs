import fs from 'node:fs';
import {email,phone,password,now,requireAccountSecret,uid} from '../platform/core.mjs';

const quote=value=>"'"+value.replaceAll("'","''")+"'";
const output=process.argv[2]||'bootstrap-admin.sql';

try{
 if(!/^bootstrap-[a-z0-9-]+\.sql$/i.test(output))throw Error();
 requireAccountSecret(process.env);
 const address=email(process.env.HELPER_ADMIN_EMAIL),number=phone(process.env.HELPER_ADMIN_PHONE);
 const pass=process.env.HELPER_ADMIN_PASSWORD;
 if(typeof pass!=='string'||pass.length<16)throw Error();
 const hash=await password(process.env,pass);
 const sql=`INSERT INTO accounts(id,name,email,phone,password,role,status,document_type,email_ok,phone_ok,identity_ok,created)
SELECT ${quote(uid())},'Platform operator',${quote(address)},${quote(number)},${quote(hash)},'super_admin','active','Operator provisioned',1,1,1,${now()}
WHERE NOT EXISTS (SELECT 1 FROM accounts WHERE role='super_admin');\n`;
 fs.writeFileSync(output,sql,{flag:'wx',mode:0o600});
 console.log('Bootstrap SQL written. Treat it as private and apply it only to the intended initial database.');
}catch{
 console.error('Bootstrap failed. Check the protected APP_SECRET, HELPER_ADMIN_EMAIL, HELPER_ADMIN_PHONE, HELPER_ADMIN_PASSWORD and unused bootstrap-*.sql filename.');
 process.exitCode=1;
}
