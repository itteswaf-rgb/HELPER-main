import {$,a,api,area,bind,date,empty,esc,field,form,panel,select,show,state,title,tr} from './ui.mjs';

const reasons=()=>[
 ['',tr('Choose a reason','কারণ বেছে নিন')],
 ['suspected_scam',tr('Suspected scam','সন্দেহজনক প্রতারণা')],
 ['impersonation',tr('Impersonation','অন্যের পরিচয় ব্যবহার')],
 ['harassment',tr('Harassment','হয়রানি')],
 ['other',tr('Other concern','অন্যান্য উদ্বেগ')]
];
const statuses=()=>[
 ['pending',tr('Awaiting review','পর্যালোচনার অপেক্ষায়')],
 ['dismissed',tr('Dismissed','খারিজ করা হয়েছে')],
 ['concern_recorded',tr('Concern recorded','উদ্বেগ নথিভুক্ত হয়েছে')]
];
const label=(options,value)=>options.find(([key])=>key===value)?.[1]??value;
const loadError=()=>tr('Reports could not be loaded. Try again.','রিপোর্ট লোড করা যায়নি। আবার চেষ্টা করুন।');

async function submit(path,input){
 try{return await api(path,input);}
 catch(error){
  if(state.user?.preferences?.lang!=='bn')throw error;
  const messages={400:'তথ্য যাচাই করে আবার চেষ্টা করুন।',401:'আবার সাইন ইন করুন।',403:'এই কাজের অনুমতি নেই।',
   404:'অ্যাকাউন্ট বা রিপোর্টটি পাওয়া যাচ্ছে না।',409:'রিপোর্টটি ইতিমধ্যে জমা বা পর্যালোচনা করা হয়েছে।',
   429:'অনেকবার চেষ্টা করা হয়েছে। পরে আবার চেষ্টা করুন।'};
  throw Error(messages[error.status]||'রিপোর্ট সংরক্ষণ করা যায়নি। আবার চেষ্টা করুন।');
 }
}

export async function complaintsPage(reference=''){
 const heading=tr('Report an account','অ্যাকাউন্ট সম্পর্কে রিপোর্ট করুন');
 show(title(heading)+a('settings',tr('Back to settings','সেটিংসে ফিরে যান'))+
  panel(tr('Your account reference','আপনার অ্যাকাউন্ট রেফারেন্স'),'<p><code>'+esc(state.user.id)+'</code></p>')+
  form('account-complaint','<p>'+esc(tr(
   'Enter the other person’s HELPER account reference. They can find it on this page. Your report is a private allegation for moderator review. Leave out passwords, verification codes and unrelated personal information.',
   'অন্য ব্যক্তির HELPER অ্যাকাউন্ট রেফারেন্স লিখুন। তিনি এই পাতায় সেটি পাবেন। আপনার অভিযোগটি শুধু পর্যালোচনার জন্য। পাসওয়ার্ড, যাচাইকরণ কোড বা অপ্রাসঙ্গিক ব্যক্তিগত তথ্য দেবেন না।'))+'</p>'+
   field(tr('Account reference','অ্যাকাউন্ট রেফারেন্স'),'reference','text',reference,'minlength="36" maxlength="36" required')+
   select(tr('Reason','কারণ'),'reason',reasons())+
   area(tr('What happened? (optional)','কী ঘটেছে? (ঐচ্ছিক)'),'details'),tr('Submit report','রিপোর্ট জমা দিন'))+
  '<p id="complaint-confirmation" role="status"></p>'+
  panel(tr('My account reports','আমার অ্যাকাউন্ট রিপোর্ট'),'<div id="my-complaints" aria-live="polite"></div>'));
 const list=$('#my-complaints'),confirmation=$('#complaint-confirmation');
 const load=async()=>{
  list.textContent=tr('Loading reports…','রিপোর্ট লোড হচ্ছে…');
  try{
   const rows=await api('complaints');
   list.innerHTML=rows.length?rows.map(row=>'<p>'+esc(label(reasons(),row.reason))+' · '+
    esc(label(statuses(),row.status))+' · '+esc(date(row.created))+
    (row.reviewed?' · '+esc(tr('Reviewed','পর্যালোচনা'))+' '+esc(date(row.reviewed)):'')+
    '<br><small>'+esc(row.id)+'</small></p>').join(''):empty(tr('No account reports yet.','অ্যাকাউন্ট সম্পর্কে কোনো রিপোর্ট নেই।'));
  }catch{list.textContent=loadError();}
 };
 bind('account-complaint',async(input,f)=>{
  await submit('complaints',input);f.reset();
  confirmation.textContent=tr('Report submitted for review.','রিপোর্ট পর্যালোচনার জন্য জমা হয়েছে।');
  await load();
 });
 await load();
}

export async function complaintQueue(view){
 view.insertAdjacentHTML('beforeend',panel(tr('Account complaints','অ্যাকাউন্ট সম্পর্কে অভিযোগ'),
  '<p>'+esc(tr('Reports are allegations. A recorded concern leaves the account status unchanged.',
   'রিপোর্টগুলো অভিযোগ হিসেবে গণ্য হয়। উদ্বেগ নথিভুক্ত করলেও অ্যাকাউন্টের অবস্থা অপরিবর্তিত থাকবে।'))+'</p>'+
  '<p id="complaint-outcome" role="status"></p><div id="complaint-queue" aria-live="polite"></div>'));
 const queue=$('#complaint-queue'),outcome=$('#complaint-outcome');
 const load=async()=>{
  queue.textContent=tr('Loading reports…','রিপোর্ট লোড হচ্ছে…');
  let rows;
  try{rows=await api('staff/complaints');}catch{queue.textContent=loadError();return;}
  if(!queue.isConnected)return;
  queue.innerHTML=rows.length?rows.map((row,i)=>'<article class="item"><h3>'+esc(row.subject_name)+
   '</h3><small>'+esc(row.subject)+' · '+esc(date(row.created))+'</small><p>'+esc(label(reasons(),row.reason))+
   ' · '+esc(label(statuses(),row.status))+'</p><p>'+esc(row.details)+'</p>'+
   (row.status==='pending'?form('complaint-review-'+i,select(tr('Outcome','ফলাফল'),'decision',
    [['',tr('Choose an outcome','ফলাফল বেছে নিন')],...statuses().slice(1)])+
    area(tr('Private review note','পর্যালোচনার গোপন নোট'),'note',3),tr('Save outcome','ফলাফল সংরক্ষণ করুন')):
    '<p>'+esc(row.review_note)+'</p><small>'+esc(date(row.reviewed))+' · '+esc(row.reviewer)+'</small>')+'</article>'
  ).join(''):empty(tr('No account complaints in this queue.','এই তালিকায় কোনো অ্যাকাউন্ট অভিযোগ নেই।'));
  rows.forEach((row,i)=>bind('complaint-review-'+i,async input=>{
   await submit('staff/complaints',{...input,id:row.id});
   outcome.textContent=tr('Outcome saved.','ফলাফল সংরক্ষিত হয়েছে।');
   await load();
  }));
 };
 await load();
}
