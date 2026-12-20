// v417 (PREMIUM 3b2a) The week's calls that could have been money on Overview and Today. Test Academy (a real client
// build, worker-client.mjs, Growth plan, Sydney time) has the same week of labelled phone calls as v416: Sam (no
// text-back yet), Ash (a text-back waiting for Tess), Lu (asked not to be contacted) and Mo (texted back). Tess's
// Overview shows them under "Calls that could have been money" with the service, when, a Call back link (tel:) and
// Ash's exact text-back words with Approve and Not now. Approve asks first and, on her yes, texts Ash once through
// the usual approval; Not now on Sam's card sends nothing. A manager sees it too; staff, support, an embedded view,
// a portfolio Command and a Core plan don't, and with no such calls there is no card. Studio's own Today shows it.
// No Studio words. Everything mocked in memory.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-17T01:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DBS = { "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_usage: [] } };
const DB = DBS["sb-acad.test"];
let seq = 0;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const at = (iso) => iso;
let LOGS = [
  { id: "call-a", contactId: "ct1", fromNumber: "+61400000001", createdAt: at("2026-12-16T23:00:00Z"), duration: 140, summary: "Jo booked the beginners meditation course intro for Tuesday.", executedCallActions: [{ actionType: "APPOINTMENT_BOOKING" }] },
  { id: "call-b", contactId: "ct2", fromNumber: "+61400000002", createdAt: at("2026-12-16T23:10:00Z"), duration: 120, summary: "Sam asked how much the 6-week course is and when it starts. Didn't book.", executedCallActions: [] },
  { id: "call-c", contactId: "ct3", fromNumber: "+61400000003", createdAt: at("2026-12-16T23:20:00Z"), duration: 20, summary: "Automated message about lowering your energy bills. No caller.", executedCallActions: [] },
  { id: "call-old", contactId: "ct9", fromNumber: "+61400000009", createdAt: at("2026-12-10T23:00:00Z"), duration: 60, summary: "Bo asked about private sessions.", executedCallActions: [] }
];
const CONTACTS = { ct1: { id: "ct1", firstName: "Jo", phone: "+61400000001", tags: [] }, ct2: { id: "ct2", firstName: "Sam", phone: "+61400000002", tags: [] }, ct3: { id: "ct3", firstName: "Robo", phone: "+61400000003", tags: [] }, ct4: { id: "ct4", firstName: "Ash", phone: "+61400000004", tags: [] }, ct5: { id: "ct5", firstName: "Kai", phone: "+61400000005", tags: [] }, ct6: { id: "ct6", firstName: "Lu", phone: "+61400000006", tags: [], dnd: true }, ct7: { id: "ct7", firstName: "Mo", phone: "+61400000007", tags: [] }, ct9: { id: "ct9", firstName: "Bo", phone: "+61400000009", tags: [] } };
const tg = [], sent = [];
const LABELS = [
  [/Jo booked/, { type: "new_booking", mood: "happy", money: false, service: "Beginners Meditation course" }],
  [/6-week course/, { type: "price_check", mood: "neutral", money: true, service: "Beginners Meditation course" }],
  [/energy bills/, { type: "spam", mood: "neutral", money: false, service: "" }],
  [/private sessions/, { type: "new_enquiry", mood: "neutral", money: true, service: "Private session" }],
  [/Ash asked/, { type: "new_enquiry", mood: "happy", money: true, service: "Weekend class" }],
  [/Kai asked/, { type: "new_enquiry", mood: "neutral", money: true, service: "Weekend class" }],
  [/Kai booked/, { type: "new_booking", mood: "happy", money: false, service: "Weekend class" }],
  [/Lu asked/, { type: "price_check", mood: "neutral", money: true, service: "Weekend class" }],
  [/Mo asked/, { type: "new_enquiry", mood: "neutral", money: true, service: "Beginners Meditation course" }]
];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const D = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[path] || (D[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings" || path === "studio_command_records") { const i = t.findIndex((x) => (path === "team_settings" ? x.key === r.key : x.id === r.id)); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    if (u.includes("/voice-ai/dashboard/call-logs")) return Response.json({ callLogs: LOGS.slice().reverse() });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = u.match(/\/contacts\/(ct\d)(?:[/?]|$)/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [], pipelines: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || "");
    if (/You sort phone calls/.test(s)) {
      const q = String(body.messages?.[0]?.content || "");
      const hit = LABELS.find(([re]) => re.test(q));
      return Response.json({ model: "claude-haiku-5-5", content: [{ type: "tool_use", id: "t1", name: "label_call", input: hit ? hit[1] : { type: "other", mood: "neutral", money: false, service: "" } }], stop_reason: "tool_use", usage: { input_tokens: 600, output_tokens: 40 } });
    }
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi, thanks for calling Test Academy. Happy to help you find a spot, want me to save you one?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const acad = (await import(WC + "?money417")).default;
const envA = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hour = async (env, iso) => { NOW = Z(iso); waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await drain(); };
const card = (callId) => (DB.team_actions || []).find((a) => a.type === "ghl_reply" && a.params && a.params.message_id === "call:" + callId);
const moneyTg = () => tg.filter((t) => /could have been money/i.test(t));

let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course, weekend classes and private sessions.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");
await call(envA, "/client-offers", { items: [{ name: "Beginners Meditation course", price: "$390" }, { name: "Weekend class", price: "$40" }, { name: "Private session", price: "$120" }] });

// 1. The very first sync files its calls quietly: labelled, but no follow-up cards
r = await call(envA, "/phone/sync", {});
assert(r.j && r.j.ok && r.j.new === 4, "The first four calls are filed (" + JSON.stringify(r.j).slice(0, 80) + ")");
assert(!card("call-b"), "The first, quiet sync makes no text-back card for Sam");

// 2. Later calls in the week: follow-up cards as usual
NOW = Z("2026-12-18T01:00:00Z");
LOGS.push(
  { id: "call-d", contactId: "ct4", fromNumber: "+61400000004", createdAt: at("2026-12-17T22:00:00Z"), duration: 80, summary: "Ash asked about weekend classes for two.", executedCallActions: [] },
  { id: "call-e", contactId: "ct5", fromNumber: "+61400000005", createdAt: at("2026-12-17T22:10:00Z"), duration: 60, summary: "Kai asked about weekend classes.", executedCallActions: [] },
  { id: "call-f", contactId: "ct5", fromNumber: "+61400000005", createdAt: at("2026-12-17T23:30:00Z"), duration: 90, summary: "Kai booked a weekend class for Saturday.", executedCallActions: [{ actionType: "APPOINTMENT_BOOKING" }] },
  { id: "call-g", contactId: "ct6", fromNumber: "+61400000006", createdAt: at("2026-12-17T23:40:00Z"), duration: 60, summary: "Lu asked how much weekend classes are.", executedCallActions: [] },
  { id: "call-h", contactId: "ct7", fromNumber: "+61400000007", createdAt: at("2026-12-17T23:50:00Z"), duration: 60, summary: "Mo asked when the next beginners course starts.", executedCallActions: [] });
r = await call(envA, "/phone/sync", {});
assert(r.j && r.j.new === 5, "Five more calls are filed (" + JSON.stringify(r.j).slice(0, 80) + ")");
assert(card("call-d") && card("call-d").status === "pending" && card("call-d").params.message, "Ash's call gets its text-back card, waiting for Tess");
assert(card("call-h") && !card("call-g"), "Mo gets a text-back card; Lu, who asked not to be contacted, gets none");
card("call-h").status = "done"; // Tess approved Mo's text-back and it went
const sentBefore = sent.length;

// 3. The list: only the money calls nobody booked, with where each text-back stands
r = await call(envA, "/phone/money?days=7");
assert(r.s === 200 && r.j && r.j.ok, "GET /phone/money answers (" + r.s + " " + JSON.stringify(r.j).slice(0, 120) + ")");
const L = (r.j && r.j.calls) || [];
const who = L.map((c) => c.who).sort().join(",");
assert(who === "Ash,Lu,Mo,Sam", "Only Sam, Ash, Lu and Mo are on the list: not the booked call, the spam, Kai who rang back and booked, or last week's call (" + who + ")");
assert(r.j.total === 4, "The week's total is 4 (" + (r.j && r.j.total) + ")");
const by = Object.fromEntries(L.map((c) => [c.who, c]));
assert(by.Sam && by.Sam.service === "Beginners Meditation course" && by.Sam.call_back === "tel:+61400000002" && by.Sam.state === "none" && !by.Sam.text_back, "Sam's call shows the service, a call-back link and no text-back yet");
assert(by.Ash && by.Ash.state === "waiting" && by.Ash.text_back && by.Ash.text_back.status === "pending" && /thanks for calling/i.test(by.Ash.text_back.message), "Ash's call shows its text-back waiting for Tess, with the words");
assert(by.Mo && by.Mo.state === "texted" && by.Lu && by.Lu.state === "none", "Mo's shows texted back; Lu's has none");
assert(L[0] && L[0].who === "Mo" && L[L.length - 1].who === "Sam", "Newest call first");
assert(r.j.open === 3, "Three are still open (Sam, Ash and Lu): " + r.j.open);
assert(!card("call-b"), "Reading the list drafts nothing");


// 4. The card on Tess's Overview
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), envA, ctx)).text();
const a = js.indexOf("// v417 money calls start"), b = js.indexOf("// v417 money calls end");
assert(a > 0 && b > a, "A client's app ships the money calls card");
if (!(a > 0 && b > a)) { console.log("call money 3b2a: " + (bad) + " failed (no card in the app)"); process.exit(1); }
const posts = []; let modalOk = true; const modals = [], toasts = [];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const mk = () => { const kids = []; const e = { dataset: {}, style: {}, className: "", innerHTML: "", isConnected: true, children: kids, parentNode: null, querySelector: () => null,
  qs: {}, querySelectorAll: (sel) => { if (e.qs[sel]) return e.qs[sel]; const at = (sel.match(/^\[data-([a-z0-9-]+)\]$/) || [])[1]; if (!at) return []; const cam = at.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase()); const found = [...e.innerHTML.matchAll(new RegExp('data-' + at + '="(\\d+)"', "g"))].map((mm) => ({ dataset: { [cam]: mm[1] }, disabled: false })); return (e.qs[sel] = found); },
  prepend: (x) => { kids.unshift(x); x.parentNode = e; }, after: () => {}, removeChild: (x) => { kids.splice(kids.indexOf(x), 1); x.parentNode = null; } }; return e; };
const doc = { createElement: () => mk() };
const run = async (view, { inst = { custom: true }, me = { role: "owner" }, data, embed = false, pfo = false } = {}) => {
  const VIEWS = { today: async () => {}, home: async () => {} };
  const team = async (p, o) => { if (data !== undefined && p.startsWith("/phone/money")) { if (data instanceof Error) throw data; return data; }
    if (o && o.method === "POST") posts.push({ p, o });
    const r = await call(envA, p, o && o.method === "POST" ? (o.body || {}) : undefined); if (!r.j || r.j.ok === false || r.s >= 400) throw new Error((r.j && r.j.error) || "HTTP " + r.s); return r.j; };
  const f = new Function("VIEWS", "INST", "ME", "still", "pfoCheck", "team", "esc", "toast", "document", "modal", js.slice(a, b) + "\nreturn VIEWS;")(VIEWS, inst, me, () => true, async () => pfo, team, esc, (m) => toasts.push(m), doc, async (m) => { modals.push(m); return modalOk; });
  const el = mk(); if (embed) el.dataset.embed = "1"; await f[view](el);
  return { el, box: el.children[0] || null, H: (el.children[0] && el.children[0].innerHTML) || "" };
};
const art = (H, name) => H.split("<article").slice(1).find((x) => new RegExp("<h4>" + name + "\\b").test(x)) || "";
let o = await run("home");
assert(o.box && /CALLS THAT COULD HAVE BEEN MONEY/.test(o.H) && /4 calls this week could have been money/.test(o.H), "Tess's Overview shows 4 calls this week that could have been money");
assert(/3 are still to follow up/.test(o.H) && /Nothing is sent without your OK/.test(o.H), "...says 3 are still to follow up and nothing is sent without her OK");
const ash = art(o.H, "Ash"), sam = art(o.H, "Sam"), mo = art(o.H, "Mo"), lu = art(o.H, "Lu");
assert(ash && sam && mo && lu && !/<h4>(Kai|Jo|Robo|Bo)\b/.test(o.H), "...listing Ash, Sam, Mo and Lu, and nobody else");
const ashCard = card("call-d");
assert(ash.includes(esc(ashCard.params.message)) && /Text back to Ash, waiting for your OK/.test(ash), "Ash's call shows the exact words of the text-back waiting for her");
assert(/Weekend class/.test(ash) && /href="tel:\+61400000004"/.test(ash) && />Call back</.test(ash) && /data-v417-ok/.test(ash) && /data-v417-skip/.test(ash) && />Approve</.test(ash) && />Not now</.test(ash), "...with the service, a Call back link and Approve and Not now");
assert(/Beginners Meditation course/.test(sam) && /href="tel:\+61400000002"/.test(sam) && /No text-back yet/.test(sam) && !/data-v417-ok/.test(sam), "Sam's call shows the service and a Call back link, with no text-back yet and nothing to approve");
assert(/Texted back/.test(mo) && !/data-v417-ok/.test(mo), "Mo's call shows texted back, nothing to approve");
assert(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/.test(sam), "...each with when they rang");
assert(o.H.indexOf("<h4>Ash") < o.H.indexOf("<h4>Mo") && o.H.indexOf("<h4>Ash") < o.H.indexOf("<h4>Sam"), "The waiting text-back comes first");
assert(!/Studio Flow|\bTy\b|Brazel/.test(o.H), "No Studio words on the card");

// 5. Approve asks first; cancelling sends nothing
const sent0 = sent.length;
modalOk = false;
await o.box.querySelectorAll("[data-v417-ok]")[0].onclick();
assert(modals.length === 1 && /Text this to Ash\?/.test(modals[0].title) && modals[0].text === ashCard.params.message && !posts.length && sent.length === sent0, "Approve asks first, showing the exact words; cancelling sends nothing");
// Tess says yes: Ash is texted once, through the usual approval
modalOk = true;
o = await run("home");
await o.box.querySelectorAll("[data-v417-ok]")[0].onclick();
const ashSent = sent.slice(sent0).filter((x) => x && x.contactId === "ct4");
assert(posts.some((x) => x.p === "/actions/" + ashCard.id + "/approve") && ashCard.status === "done" && ashSent.length === 1 && ashSent[0].type === "SMS" && ashSent[0].message === ashCard.params.message, "On her yes Ash gets the text once (" + ashSent.length + " sent, card " + ashCard.status + ")");
assert(sent.length - sent0 === 1, "...and nobody else is texted (" + (sent.length - sent0) + ")");
o = await run("home");
assert(/Texted back/.test(art(o.H, "Ash")) && !/data-v417-ok/.test(o.H) && /2 are still to follow up/.test(o.H), "Ash now shows texted back, and 2 are still to follow up");

// 6. Not now: a text-back card for Sam, turned down, sends nothing
DB.team_actions.push({ id: "tbSam", department: "head_of_sales", type: "ghl_reply", title: "Text back Sam after their call", status: "pending", params: { contact_id: "ct2", contact_name: "Sam", channel: "sms", send_type: "SMS", message_id: "call:call-b", call_id: "call-b", message: "Hi Sam, thanks for calling about the beginners course. Want me to save you a spot?" }, created_at: new Date(NOW).toISOString() });
o = await run("home");
assert(/Text back to Sam, waiting for your OK/.test(art(o.H, "Sam")), "Sam's new text-back shows on the card");
posts.length = 0; const sent1 = sent.length, m1 = modals.length;
await o.box.querySelectorAll("[data-v417-skip]")[0].onclick();
const tb = DB.team_actions.find((x) => x.id === "tbSam");
assert(posts.some((x) => x.p === "/actions/tbSam/reject") && tb.status === "rejected" && sent.length === sent1 && modals.length === m1, "Not now turns Sam's text-back down without asking and sends nothing (" + tb.status + ")");
o = await run("home");
assert(/You chose not to text them/.test(art(o.H, "Sam")) && !/data-v417-ok/.test(o.H), "Sam now shows you chose not to text them");

// 7. Who sees it
o = await run("home", { me: { role: "manager" } });
assert(o.box && /could have been money/.test(o.H), "A manager sees the card on Overview");
o = await run("home", { me: { role: "staff" } });
assert(!o.box, "Staff don't");
o = await run("home", { me: { role: "support" } });
assert(!o.box, "A support session doesn't");
o = await run("home", { embed: true });
assert(!o.box, "An embedded view doesn't");
o = await run("home", { pfo: true });
assert(!o.box, "A portfolio Command doesn't");
o = await run("home", { data: { ok: true, days: 7, total: 0, open: 0, calls: [] } });
assert(!o.box, "No such calls this week: no card");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "core");
r = await call(envA, "/phone/money?days=7");
o = await run("home");
assert(r.s === 403 && !o.box, "On Core (no phone receptionist) the list isn't served and there's no card (" + r.s + ")");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");

// 8. Long lists point to Phone calls; Studio's own Today shows it
const many = { ok: true, days: 7, total: 11, open: 11, calls: Array.from({ length: 11 }, (_, i) => ({ who: "Caller " + (i + 1), service: "Weekend class", at: new Date(NOW - i * 36e5).toISOString(), call_back: "tel:+6140000010" + (i % 10), state: "none", state_words: "no text-back yet", text_back: null })) };
o = await run("home", { data: many });
assert((o.H.match(/<article/g) || []).length === 8 && /And 3 more in <a href="#\/calls">Phone calls<\/a>/.test(o.H), "With 11 calls the card shows 8 and points to Phone calls for the other 3");
o = await run("home", { data: { ok: true, total: 1, open: 1, calls: [{ who: "Zed", service: "", at: "", call_back: "javascript:alert(1)", state: "none", state_words: "no text-back yet", text_back: null }] } });
assert(o.box && !/javascript:/.test(o.H) && !/Call back/.test(o.H), "A call-back that isn't a phone number gets no link");
o = await run("today", { inst: { custom: false }, data: { ok: true, total: 1, open: 1, calls: [{ who: "Lee Ng", service: "Website build", at: new Date(NOW).toISOString(), call_back: "tel:+61400000099", state: "waiting", state_words: "text-back waiting for your OK", text_back: { id: "tbL", status: "pending", message: "Hi Lee, thanks for calling.", handoff: false } }] } });
assert(o.box && /1 call this week could have been money/.test(o.H) && /Text back to Lee Ng, waiting for your OK/.test(o.H), "Studio's own Today shows the card too");
o = await run("today", { embed: true, inst: { custom: false }, data: many });
assert(!o.box, "...but not in an embedded view");

console.log(bad ? "call money 3b2a: " + bad + " failed" : "call money 3b2a: all " + n + " passed");
if (bad) process.exit(1);
