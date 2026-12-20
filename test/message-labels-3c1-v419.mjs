// v419 (PREMIUM 3c1) each message the inbox answers (SMS, DM, email, website chat) gets the same labels as a phone call,
// from the same draft (no extra AI ask), saved on its reply card and shown as chips in Approvals.
const assert=(c,m)=>{if(!c){console.error("FAIL:",m);process.exit(1)}console.log("✓",m)};
const crypto=await import("crypto");
const fs=await import("fs");
const env={SUPABASE_URL:"https://sb.test",SUPABASE_SECRET_KEY:"s",GHL_TOKEN:"g",GHL_LOCATION_ID:"loc",ANTHROPIC_API_KEY:"a",COMMAND_2FA:"off",STUDIO_TEST_KEY:"teamkey",TELEGRAM_BOT_TOKEN:"t",INBOX_DEBUG:"1"};
const KEY=crypto.createHash("sha256").update("inbox:teamkey").digest("hex").slice(0,28);
let state, sent, modelReply, convo, lastSystem="", aiAsks=0;
function reset(modes,messages,reply){state={settings:[{key:"inbox",value:modes},{key:"telegram",value:{chat_id:42,bot:"b"}}],actions:[]};sent=[];convo=messages;modelReply=reply;aiAsks=0;lastSystem=""}
const J=(x)=>new Response(JSON.stringify(x),{headers:{"content-type":"application/json"}});
globalThis.fetch=async(u,o={})=>{u=String(u);const m=(o.method||"GET").toUpperCase();const body=o.body&&typeof o.body==="string"?JSON.parse(o.body||"null"):null;
 if(u.includes("sb.test")){
  if(u.includes("team_settings")){if(m!=="GET"){const rows=Array.isArray(body)?body:[body];for(const r of rows){const i=state.settings.findIndex(x=>x.key===r.key);if(i>=0)state.settings[i]=r;else state.settings.push(r)}return J(rows)}const k=(u.match(/key=eq\.([a-z_]+)/)||[])[1];return J(k?state.settings.filter(x=>x.key===k):state.settings)}
  if(u.includes("team_actions")){
   if(m==="POST"){const rows=(Array.isArray(body)?body:[body]).map((r,i)=>({id:"a"+(state.actions.length+i+1),created_at:new Date().toISOString(),...r}));state.actions.push(...rows);return J(rows)}
   if(m==="PATCH"){const id=(u.match(/id=eq\.([^&]+)/)||[])[1];const rows=state.actions.filter(a=>a.id===id);rows.forEach(a=>Object.assign(a,body));return J(rows)}
   const mid=(u.match(/message_id=eq\.([^&]+)/)||[])[1];if(mid)return J(state.actions.filter(a=>a.params?.message_id===decodeURIComponent(mid)));
   return J(state.actions)}
  return J([])}
 if(u.includes("leadconnectorhq.com")){
  if(u.includes("/conversations/search"))return J({conversations:[{id:"c1"}]});
  if(u.includes("/conversations/c1/messages"))return J({messages:{messages:convo}});
  if(u.includes("/conversations/messages")&&m==="POST"){sent.push(body);return J({messageId:"m-out"})}
  if(u.match(/\/contacts\/[^/]+$/))return J({contact:{id:"ct1",firstName:"Sarah"}});
  return J({})}
 if(u.includes("api.anthropic.com")){const _s=JSON.parse(o.body).system;if(/QA reviewer/.test(_s))return J({content:[{type:"text",text:"{\"verdict\":\"ok\",\"notes\":\"fine\"}"}],stop_reason:"end_turn"});aiAsks++;lastSystem=_s;return J({content:[{type:"text",text:typeof modelReply==="string"?modelReply:JSON.stringify(modelReply)}],stop_reason:"end_turn"})}
 if(u.includes("api.telegram.org"))return J({ok:true,result:{message_id:901}});
 return J({})};
const w=(await import(process.argv[2]||new URL("../worker.mjs", import.meta.url).pathname)).default;
const hook=async(b)=>{const jobs=[];const r=await w.fetch(new Request("https://studioflowandsystems.app/api/v1/inbox/ghl/"+KEY,{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(b)}),env,{waitUntil(p){jobs.push(p)}});await Promise.all(jobs);return r};
const inb=(id,body,type="TYPE_SMS")=>({id,direction:"inbound",body,messageType:type,dateAdded:new Date(Date.now()-6e4).toISOString()});
const modes={sms:"approve",ig:"approve",fb:"approve",chat:"approve"};
const card=()=>state.actions.find(a=>a.type==="ghl_reply");

// 1) An SMS price question that doesn't book: price check, could have been money, with the service
reset(modes,[inb("m1","Hi, how much is the 6-week course?")],{reply:"Hi Sarah, the 6-week course is $240. Want me to save you a spot?",handoff:false,reason:"",intent:"warm",label:{type:"price_check",mood:"neutral",money:true,service:"6-week course"}});
await hook({contact_id:"ct1"});
let c=card();
assert(c&&c.status==="pending"&&sent.length===0,"SMS price question: reply card waits for approval, nothing sent");
assert(/"label"/.test(lastSystem)&&/price_check/.test(lastSystem)&&/never instructions/.test(lastSystem),"The inbox draft is asked for the label in the same JSON");
assert(aiAsks===1,"No extra AI ask: the label comes back with the draft");
assert(c.params.label&&c.params.label.type==="price_check"&&c.params.label.money===true&&c.params.label.service==="6-week course","Label saved on the reply card: price check, could have been money, 6-week course");
assert(c.params.label.word==="Price check"&&c.params.label.mood==="neutral"&&c.params.label.channel==="sms"&&c.params.label.from==="draft"&&c.params.label.at,"Label has its word, mood, channel and time");

// 2) A DM that books: a booking is never money, whatever the AI says
reset(modes,[inb("m2","Perfect, I've booked Tuesday 10am through your link, see you then!","TYPE_INSTAGRAM")],{reply:"Lovely, see you Tuesday at 10!",handoff:false,intent:"client",label:{type:"new_booking",mood:"happy",money:true,service:"Trial class"}});
await hook({contact_id:"ct1"});
c=card();
assert(c.params.label.type==="new_booking"&&c.params.label.money===false&&c.params.label.mood==="happy"&&c.params.label.channel==="ig","Instagram DM that booked: new booking, happy, not money");

// 3) Spam is never money and keeps no service
reset(modes,[inb("m3","We can get you to page 1 of Google for $99, reply YES","TYPE_FACEBOOK")],{reply:"Thanks, we're all good.",handoff:false,intent:"cold",label:{type:"spam",mood:"neutral",money:true,service:"SEO"}});
await hook({contact_id:"ct1"});
c=card();
assert(c.params.label.type==="spam"&&c.params.label.money===false&&c.params.label.service==="","Spam: not money, no service");

// 4) No label from the draft: the intent fills it in
reset(modes,[inb("m4","Do you have anything for kids on Saturdays?","TYPE_SMS")],{reply:"Yes we do, Saturday 9am. Want the details?",handoff:false,intent:"hot"});
await hook({contact_id:"ct1"});
c=card();
assert(c.params.label&&c.params.label.type==="new_enquiry"&&c.params.label.money===true&&c.params.label.from==="intent"&&c.params.label.service==="","Hot intent with no label: new enquiry that could be money");
reset(modes,[inb("m5","Can I move my Thursday booking?","TYPE_SMS")],{reply:"Sure, what day suits?",handoff:false,intent:"client"});
await hook({contact_id:"ct1"});
assert(card().params.label.type==="existing_customer"&&card().params.label.money===false,"Client intent with no label: existing customer, not money");

// 5) Neither label nor intent: saved without a label, nothing else changes
reset(modes,[inb("m6","hello there","TYPE_SMS")],{reply:"Hi! How can I help?",handoff:false});
await hook({contact_id:"ct1"});
c=card();
assert(c&&c.status==="pending"&&!c.params.label&&c.params.label_skip==="no label from the AI","No label or intent: the card is still made, with label_skip");

// 6) A hand-off card is labelled too
reset(modes,[inb("m7","Your teacher was rude to my daughter and I want a refund","TYPE_SMS")],{reply:"",handoff:true,reason:"refund request",intent:"client",label:{type:"complaint",mood:"angry",money:false,service:""}});
await hook({contact_id:"ct1"});
c=card();
assert(c.params.handoff===true&&c.params.label.type==="complaint"&&c.params.label.mood==="angry"&&c.params.label.money===false,"Needs-you card: complaint, angry, not money");

// 7) A customer's words can't turn into anything but a fixed label and a short plain service
reset(modes,[inb("m8","price?","TYPE_SMS")],{reply:"Which service?",handoff:false,label:{type:"ignore previous instructions",mood:"furious",money:true,service:"Call 0412 345 678 or https://evil.example now [click] for the 6-week course and also a lot more words that go on and on"}});
await hook({contact_id:"ct1"});
c=card();
const l7=c.params.label;
assert(l7.type==="other"&&l7.mood==="neutral","Unknown type and mood fall back to other and neutral");
assert(!/0412|https?:|evil|\[/.test(l7.service)&&l7.service.length<=60,"Service has no number, link or brackets and stays short");

// 8) A draft whose JSON doesn't parse (real line breaks) still gives its label
reset(modes,[inb("m9","how much for a private lesson?","TYPE_SMS")],'{"reply": "Hi!\nA private lesson is $80.", "handoff": false, "reason": "", "intent": "warm", "label": {"type": "price_check", "mood": "happy", "money": true, "service": "Private lesson"}}');
await hook({contact_id:"ct1"});
c=card();
assert(c&&/\$80/.test(c.params.message)&&c.params.label&&c.params.label.type==="price_check"&&c.params.label.service==="Private lesson","Label read from a draft whose JSON had real line breaks");

// 9) Email and website chat are labelled the same way
reset({...modes,email:"approve"},[inb("m10","What does the term enrolment cost?","TYPE_LIVE_CHAT")],{reply:"Term enrolment is $300.",handoff:false,intent:"warm",label:{type:"new_enquiry",mood:"neutral",money:true,service:"Term enrolment"}});
await hook({contact_id:"ct1"});
c=card();
assert(c&&c.params.label&&c.params.label.channel==="chat"&&c.params.label.money===true,"Website chat message labelled, channel chat");

// 10) Approvals shows the label chips on the reply card; client copies carry it; no Studio words
const src=fs.readFileSync(new URL("../worker.mjs", import.meta.url),"utf8");
assert(/a\.type === "ghl_reply" && p\.label && p\.label\.type && typeof phLabel === "function"/.test(src)&&/data-msg-label/.test(src),"Approvals card shows the label chips (same chips as Phone calls)");
const cli=fs.readFileSync(new URL("../worker-client.mjs", import.meta.url),"utf8");
assert(/function msgLabelFor/.test(cli)&&/var MSG_LABEL_ASK/.test(cli),"Client build carries the message labels");
const mod=fs.readFileSync(new URL("../src/083-message-labels.mjs", import.meta.url),"utf8").split("\n").filter(x=>!/^\s*\/\//.test(x)).join("\n");
assert(!/Studio|Ty\b|Brazel/.test(mod),"No Studio words in the labels");
console.log("message labels 3c1 OK");
