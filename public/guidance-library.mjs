const police = 'https://telecom-police.portal.gov.bd/pages/static-pages/695e3b0cc4774958d7b72321';
const hotlines = 'https://www.police.gov.bd/en/hot_line_number';
const local = 'HELPER public/index.html and public/app.js';
export const categories = {
  road: ['Road accidents', 'সড়ক দুর্ঘটনা'], fire: ['Fire', 'আগুন'],
  medical: ['Medical emergency', 'জরুরি চিকিৎসা'], flood: ['Natural disasters', 'প্রাকৃতিক দুর্যোগ'],
  safety: ['Personal safety', 'ব্যক্তিগত নিরাপত্তা'], missing: ['Missing persons', 'নিখোঁজ ব্যক্তি'],
  child: ['Child safety', 'শিশুর নিরাপত্তা'], helper: ['Using HELPER', 'হেল্পার ব্যবহার']
};
export const actions = {
  call: ['tel:999','Call 999','৯৯৯ নম্বরে ফোন করুন'],
  warning: ['tel:1090','Disaster warnings · 1090','দুর্যোগের আগাম বার্তা · ১০৯০'],
  childline: ['tel:1098','Child helpline · 1098','শিশু সহায়তা · ১০৯৮'],
  report: ['/#report','Report instructions','রিপোর্টের নির্দেশনা'],
  board: ['/#board','Community board','কমিউনিটি বোর্ড'],
  track: ['/#reports','My reports','আমার রিপোর্ট'],
  directory: ['/directory.html','Emergency directory','জরুরি সেবার তালিকা']
};
const responses = {
  emergency: ['For emergency police, fire or ambulance assistance in Bangladesh, call 999 now.','বাংলাদেশে জরুরি পুলিশ, ফায়ার সার্ভিস বা অ্যাম্বুলেন্স সহায়তা পেতে এখনই ৯৯৯ নম্বরে ফোন করুন।','call',police],
  police: ['If someone is in immediate danger in Bangladesh, call 999 for emergency police assistance.','বাংলাদেশে কেউ তাৎক্ষণিক বিপদে থাকলে জরুরি পুলিশ সহায়তার জন্য ৯৯৯ নম্বরে ফোন করুন।','call',police],
  ambulance: ['For an emergency ambulance in Bangladesh, call 999 now.','বাংলাদেশে জরুরি অ্যাম্বুলেন্সের জন্য এখনই ৯৯৯ নম্বরে ফোন করুন।','call',police],
  fire: ['For an active fire in Bangladesh, call 999 now and ask for the fire service.','বাংলাদেশে কোথাও আগুন লাগলে এখনই ৯৯৯ নম্বরে ফোন করে ফায়ার সার্ভিসের সহায়তা চান।','call',police],
  status: ['This guide cannot confirm that help is on the way. For an emergency in Bangladesh, call 999 directly.','সহায়তা রওনা হয়েছে কি না এই নির্দেশিকা বলতে পারে না। বাংলাদেশে জরুরি সহায়তার জন্য সরাসরি ৯৯৯ নম্বরে ফোন করুন।','call',police],
  location: ['This guide cannot locate a person. If someone is in immediate danger in Bangladesh, call 999 for emergency police assistance.','এই নির্দেশিকা কারও অবস্থান খুঁজে দিতে পারে না। বাংলাদেশে কেউ এখন বিপদে থাকলে জরুরি পুলিশ সহায়তার জন্য ৯৯৯ নম্বরে ফোন করুন।','call',police],
  warning: ['Bangladesh Police lists 1090 for advance disaster warnings. For immediate emergency assistance, call 999.','বাংলাদেশ পুলিশের তালিকায় দুর্যোগের আগাম বার্তার নম্বর ১০৯০। জরুরি সহায়তার জন্য ৯৯৯ নম্বরে ফোন করুন।','warning',hotlines],
  childline: ['The Bangladesh Police hotline list gives 1098 for child assistance. If a child is in immediate danger, call 999.','বাংলাদেশ পুলিশের তালিকায় শিশু সহায়তার নম্বর ১০৯৮। শিশু এখনই বিপদে থাকলে ৯৯৯ নম্বরে ফোন করুন।','childline',hotlines],
  report: ['On the community board, choose “Report an incident” to read the instructions and fill in the form. A reviewer checks it before publication.','কমিউনিটি বোর্ডে “Report an incident” বেছে নির্দেশনা পড়ুন ও ফর্ম পূরণ করুন। প্রকাশের আগে একজন পর্যালোচক রিপোর্টটি দেখবেন।','report',local],
  tip: ['Open the relevant active notice on the community board and choose the private tip option. The board reviewer can read the tip.','কমিউনিটি বোর্ডে সংশ্লিষ্ট সক্রিয় বিজ্ঞপ্তিটি খুলে গোপন তথ্য পাঠানোর অপশন বেছে নিন। বোর্ডের পর্যালোচক তথ্যটি দেখতে পারবেন।','board',local],
  track: ['Open “My reports”, enter your private receipt there, then choose “Check status”. Keep the receipt out of this chat.','“My reports” খুলে সেখানে আপনার গোপন রসিদ নম্বর দিন। এরপর “Check status” বেছে নিন। এই চ্যাটে রসিদ দেবেন না।','track',local],
  notice: ['For a missing-child board notice, use a confirmed notice and a broad public last-seen area. Keep home addresses, schools and new sightings private.','নিখোঁজ শিশুর বোর্ড বিজ্ঞপ্তির জন্য নিশ্চিত তথ্য ও শেষবার দেখা যাওয়ার এলাকার সাধারণ বর্ণনা দিন। বাড়ির ঠিকানা, স্কুল ও নতুন অবস্থানের তথ্য গোপন রাখুন।','report',local],
  directory: ['Open the emergency directory and search by agency or neighbourhood for published service contacts.','জরুরি সেবার তালিকা খুলে সংস্থা বা এলাকার নাম দিয়ে প্রকাশিত যোগাযোগের তথ্য খুঁজুন।','directory','HELPER public/directory.html']
};
// Stable intent ID, category, response key, English and Bangla question, exact aliases.
const rows = [
 ['road-crash','road','emergency','Who can help after a road accident?','সড়ক দুর্ঘটনায় সাহায্য চাই','road accident|road crash|car crash|road acident|সড়ক দুর্ঘটনা|গাড়ি দুর্ঘটনা'],
 ['road-injury','road','ambulance','Someone was injured in a collision','সংঘর্ষে একজন আহত হয়েছেন','injured in a crash|সংঘর্ষে আহত'],
 ['road-hit','road','ambulance','A pedestrian has been hit','পথচারীকে গাড়ি ধাক্কা দিয়েছে','pedestrian hit|পথচারী আহত'],
 ['road-report','road','report','How do I report a roadblock?','রাস্তা বন্ধের রিপোর্ট কীভাবে দেব','report a roadblock|রাস্তা বন্ধের রিপোর্ট'],
 ['road-tip','road','tip','How do I send a crash witness tip?','দুর্ঘটনার গোপন তথ্য কীভাবে পাঠাব','crash witness tip|দুর্ঘটনার গোপন তথ্য'],
 ['fire-building','fire','fire','The building is on fire','ভবনে আগুন লেগেছে','building fire|আগুন লেগেছে|আগুন|fire'],
 ['fire-smoke','fire','fire','There is smoke in the stairwell','সিঁড়িঘরে ধোঁয়া দেখা যাচ্ছে','stairwell smoke|smoke in the stairwell|সিঁড়িতে ধোঁয়া'],
 ['fire-contact','fire','fire','How do I reach the fire service?','ফায়ার সার্ভিসে কীভাবে ফোন করব','fire brigade|fire service|ফায়ার সার্ভিস|ফায়ার সার্ভিস'],
 ['fire-arrival','fire','status','Is a fire engine on the way?','দমকল কি রওনা হয়েছে','fire engine status|দমকল কি আসছে'],
 ['fire-shop','fire','fire','There is a shop fire','দোকানে আগুন লেগেছে','shop fire|দোকানে আগুন'],
 ['medical-call','medical','ambulance','How do I call an ambulance?','অ্যাম্বুলেন্স কীভাবে ডাকব','ambulance|ambulence|অ্যাম্বুলেন্স|এম্বুলেন্স'],
 ['medical-injury','medical','ambulance','Someone is hurt and needs urgent help','একজন আহত মানুষের জরুরি সাহায্য দরকার','someone is hurt|urgent injury|একজন আহত'],
 ['medical-breath','medical','ambulance','Someone cannot breathe','একজন শ্বাস নিতে পারছেন না','cannot breathe|শ্বাস নিতে পারছেন না'],
 ['medical-unconscious','medical','ambulance','Someone is unconscious','একজন অচেতন হয়ে গেছেন','unconscious|অচেতন'],
 ['medical-arrival','medical','status','Has an ambulance been sent to me?','আমার কাছে কি অ্যাম্বুলেন্স পাঠানো হয়েছে','ambulance status|ambulance eta|অ্যাম্বুলেন্স কি আসছে'],
 ['flood-rising','flood','emergency','Floodwater is rising near my home','আমার বাড়ির কাছে বন্যার পানি বাড়ছে','rising floodwater|flood|বন্যা|বন্যার পানি'],
 ['flood-warning','flood','warning','Where can I get flood warnings?','বন্যার আগাম বার্তা কোথায় পাব','flood warnings|বন্যার আগাম বার্তা'],
 ['flood-cyclone','flood','warning','Where can I get cyclone warnings?','ঘূর্ণিঝড়ের আগাম বার্তা কোথায় পাব','cyclone warning|ঘূর্ণিঝড়ের আগাম বার্তা'],
 ['flood-quake','flood','emergency','Where can I call after an earthquake?','ভূমিকম্পের পর জরুরি সাহায্য কোথায় পাব','earthquake emergency|earthquake|ভূমিকম্প'],
 ['flood-trapped','flood','emergency','People are trapped by floodwater','মানুষ পানিবন্দি হয়ে পড়েছে','trapped by floodwater|পানিবন্দি'],
 ['safety-threat','safety','police','Someone is threatening me','কেউ আমাকে হুমকি দিচ্ছে','threatening me|হুমকি দিচ্ছে'],
 ['safety-follow','safety','police','Someone is following me','কেউ আমার পিছু নিয়েছে','following me|পিছু নিয়েছে'],
 ['safety-violence','safety','police','I am witnessing an assault','আমার সামনে মারধর হচ্ছে','witnessing an assault|মারধর হচ্ছে'],
 ['safety-police','safety','police','How do I call emergency police?','জরুরি পুলিশ সহায়তা কীভাবে পাব','emergency police|পুলিশ সহায়তা'],
 ['safety-tip','safety','tip','How do I give a private witness statement on a notice?','বিজ্ঞপ্তিতে সাক্ষীর তথ্য গোপনে কীভাবে দেব','private witness statement|সাক্ষীর তথ্য গোপনে'],
 ['missing-danger','missing','police','A missing person may be in immediate danger','নিখোঁজ ব্যক্তি এখন বিপদে আছেন','missing person|নিখোঁজ ব্যক্তি'],
 ['missing-sighting','missing','tip','How do I share a sighting privately?','কাউকে দেখতে পাওয়ার খবর গোপনে কীভাবে দেব','share a sighting|দেখার খবর গোপনে'],
 ['missing-search','missing','directory','Where can I find published service contacts for a missing person?','নিখোঁজ ব্যক্তির জন্য সেবা সংস্থার নম্বর কোথায় পাব','missing person service contacts|নিখোঁজ ব্যক্তির জন্য সেবার নম্বর'],
 ['missing-track','missing','track','How do I track my missing person notice?','নিখোঁজ ব্যক্তির বিজ্ঞপ্তির অবস্থা কীভাবে দেখব','track missing notice|নিখোঁজ বিজ্ঞপ্তির অবস্থা'],
 ['missing-location','missing','location','Can you locate a missing person now?','আপনি কি নিখোঁজ ব্যক্তির অবস্থান জানেন','locate a missing person|নিখোঁজ ব্যক্তির অবস্থান'],
 ['child-help','child','childline','What is the child helpline?','শিশু সহায়তার নম্বর কত','child helpline|child help line|শিশু সহায়তা'],
 ['child-danger','child','police','A child is in danger','একটি শিশু বিপদে আছে','child in danger|শিশু বিপদে'],
 ['child-notice','child','notice','What can I put in a missing child notice?','নিখোঁজ শিশুর বিজ্ঞপ্তিতে কী লিখব','missing child notice|নিখোঁজ শিশুর বিজ্ঞপ্তি'],
 ['child-school','child','notice','Should I publish a missing child’s school address?','নিখোঁজ শিশুর স্কুলের ঠিকানা কি প্রকাশ করব','publish school address|স্কুলের ঠিকানা প্রকাশ'],
 ['child-sighting','child','tip','Where do I send a missing child sighting?','নিখোঁজ শিশুকে দেখলে কোথায় তথ্য পাঠাব','missing child sighting|শিশুকে দেখার তথ্য'],
 ['helper-report','helper','report','How do I submit a public incident report?','প্রকাশ্য ঘটনার রিপোর্ট কীভাবে জমা দেব','submit a report|report an incident|রিপোর্ট জমা'],
 ['helper-instructions','helper','report','Where are the report instructions?','রিপোর্টের নির্দেশনা কোথায়','report instructions|রিপোর্টের নির্দেশনা'],
 ['helper-tip','helper','tip','How do I send a private tip?','গোপন তথ্য কীভাবে পাঠাব','private tip|গোপন তথ্য'],
 ['helper-track','helper','track','How do I track my report receipt?','রসিদ দিয়ে রিপোর্টের অবস্থা কীভাবে দেখব','track receipt|track my report|receipt|reciept|রসিদ|রশিদ'],
 ['helper-directory','helper','directory','Where is the emergency directory?','জরুরি সেবার তালিকা কোথায় পাব','service directory|emergency directory|জরুরি সেবার তালিকা']
];
// Reviewed intent/answer pairs. New rows or reassigned responses start in draft.
const reviewed = new Set(`
road-crash/emergency road-injury/ambulance road-hit/ambulance road-report/report road-tip/tip
fire-building/fire fire-smoke/fire fire-contact/fire fire-arrival/status fire-shop/fire
medical-call/ambulance medical-injury/ambulance medical-breath/ambulance medical-unconscious/ambulance medical-arrival/status
flood-rising/emergency flood-warning/warning flood-cyclone/warning flood-quake/emergency flood-trapped/emergency
safety-threat/police safety-follow/police safety-violence/police safety-police/police safety-tip/tip
missing-danger/police missing-sighting/tip missing-search/directory missing-track/track missing-location/location
child-help/childline child-danger/police child-notice/notice child-school/notice child-sighting/tip
helper-report/report helper-instructions/report helper-tip/tip helper-track/track helper-directory/directory
`.trim().split(/\s+/));
export const entries = rows.map(([id, category, response, en, bn, aliases]) => {
  const [english,bangla,action,source] = responses[response];
  const approved=reviewed.has(id+'/'+response);
  return {id, category, patterns:{en:[en],bn:[bn]}, keywords:aliases.split('|'),
    answer:{en:english,bn:bangla}, action, source, priority:action==='call'?'urgent':'general',
    reviewStatus:approved?'approved':'draft', reviewer:approved?'Codex · source comparison':null,
    lastReviewed:approved?'2026-11-30':null};
});
