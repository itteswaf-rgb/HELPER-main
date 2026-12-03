import {categories, entries, actions} from './guidance-library.mjs';
import {matchGuidance} from './guidance-match.mjs';

const host = document.createElement('aside');
host.className = 'qg-host';
document.body.append(host);
// This template contains only fixed interface markup. Visitor input is rendered as text.
host.innerHTML = `<button class="qg-launch" aria-haspopup="dialog" aria-controls="qg-panel">Quick guidance · সহায়তা</button>
<dialog id="qg-panel" aria-labelledby="qg-title">
<div class="qg-head"><h2 id="qg-title"></h2><button class="qg-close" type="button">×</button></div>
<div class="qg-tools"><a href="tel:999" class="qg-call"></a><select aria-label="Language / ভাষা"><option value="en">English</option><option value="bn" lang="bn">বাংলা</option></select></div>
<div class="qg-scroll"><p class="qg-welcome"></p><div class="qg-history" role="log" aria-live="polite"></div><div class="qg-topics"></div></div>
<form class="qg-form"><label for="qg-query"></label><div><input id="qg-query" maxlength="240" autocomplete="off"><button class="qg-send"></button></div></form>
<button class="qg-reset" type="button"></button></dialog>`;
const get = selector=>host.querySelector(selector);
const dialog=get('dialog'), launcher=get('.qg-launch'), input=get('input'), scroll=get('.qg-scroll');
let lang='en', topic=null, suggestions=[], history=[];
const t=(en,bn)=>lang==='en'?en:bn;
function button(parent,label,click){
  const el=document.createElement('button'); el.type='button'; el.textContent=label;
  el.addEventListener('click',click); parent.append(el);
}
function renderTopics(){
  const area=get('.qg-topics'); area.replaceChildren();
  if(topic){
    button(area,t('All topics','সব বিষয়'),()=>{topic=null;suggestions=[];renderTopics();area.firstChild.focus();});
    for(const entry of entries.filter(e=>e.category===topic && e.reviewStatus==='approved')){
      button(area,entry.patterns[lang][0],()=>submit(entry.patterns[lang][0]));
    }
  }else{
    for(const category of suggestions.length?suggestions:Object.keys(categories)){
      button(area,categories[category][lang==='en'?0:1],()=>{topic=category;renderTopics();area.firstChild.focus();});
    }
  }
}
function renderHistory(){
  const log=get('.qg-history'); log.replaceChildren();
  for(const turn of history){
    const question=document.createElement('p'); question.className='qg-question'; question.textContent=turn.text; log.append(question);
    const p=document.createElement('p');
    const entry=entries.find(e=>e.id===turn.id && e.reviewStatus==='approved');
    p.textContent=entry?entry.answer[lang]:t('I couldn’t match that question. Choose a topic below.','প্রশ্নটির সঙ্গে উত্তর মেলেনি। নিচে একটি বিষয় বেছে নিন।');
    if(entry){
      const [url,en,bn]=actions[entry.action]; const link=document.createElement('a');
      link.href=url; link.textContent=t(en,bn); link.onclick=()=>dialog.close(); p.append(document.createElement('br'),link);
    }
    log.append(p);
  }
}
function render(){
  dialog.lang=lang;
  get('h2').textContent=t('Quick guidance','দ্রুত সহায়তা');
  get('.qg-close').setAttribute('aria-label',t('Close guidance','সহায়তা বন্ধ করুন'));
  get('.qg-call').textContent=t('Emergency · Call 999','জরুরি সেবা · ৯৯৯');
  get('.qg-welcome').textContent=t('Choose a topic or ask a short question. Keep names, addresses and receipts private. For immediate help in Bangladesh, call 999.','বিষয় বেছে নিন বা ছোট প্রশ্ন লিখুন। নাম, ঠিকানা ও রসিদ গোপন রাখুন। বাংলাদেশে জরুরি সহায়তার জন্য ৯৯৯ নম্বরে ফোন করুন।');
  get('label').textContent=t('Your question','আপনার প্রশ্ন');
  get('.qg-send').textContent=t('Send','পাঠান');
  get('.qg-reset').textContent=t('Clear conversation','কথোপকথন মুছুন');
  renderHistory(); renderTopics();
}
function submit(text){
  const result=matchGuidance(text);
  history.push({text:text.trim(),id:result.entry?.id});
  history=history.slice(-12); suggestions=result.suggestions||[]; topic=null;
  input.value=''; renderHistory(); renderTopics(); input.focus();
  get('.qg-history').lastChild.scrollIntoView({block:'nearest'});
}
launcher.onclick=()=>{dialog.showModal();get('.qg-close').focus();};
get('.qg-close').onclick=()=>dialog.close();
dialog.onclose=()=>launcher.focus();
get('select').onchange=event=>{lang=event.target.value;render();};
get('form').onsubmit=event=>{event.preventDefault();submit(input.value);};
get('.qg-reset').onclick=()=>{history=[];suggestions=[];topic=null;input.value='';render();scroll.scrollTop=0;input.focus();};
render();
