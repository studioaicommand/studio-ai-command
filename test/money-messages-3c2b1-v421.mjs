// v421 (PREMIUM 3c2b1) Messages that could have been money on the Today/Overview money card. Test Academy (a real
// client build, worker-client.mjs, Growth plan, Sydney time) has the same week of labelled inbox reply cards as v420,
// plus Ned's email with a follow-up waiting for Tess. Tess's Overview card now counts calls and messages in its
// headline ("1 call and 7 messages this week could have been money"), lists each message under the calls with its
// channel, service, when and where it stands, shows a waiting follow-up's exact words (and the email's subject) with
// Approve and Not now, and points a reply still waiting to Approvals. Approve asks first, showing the exact words, and
// on her yes sends that one follow-up once through the usual approval; Not now turns it down and sends nothing. With
// only messages the card still shows; with neither there is none; if the messages couldn't be read the calls still
// show and the card says so. No Studio words. Everything mocked in memory.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DBS = { "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_usage: [], studio_command_records: [] } };
const DB = DBS["sb-acad.test"];
let seq = 0, FAIL_REPLIES = false;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const CONTACTS = { ct2: { id: "ct2", firstName: "Sam", phone: "+61400000002", tags: [] }, ctI: { id: "ctI", firstName: "Ivy", phone: "+61400000011", tags: [], dnd: true }, ctK: { id: "ctK", firstName: "Kim", tags: [] }, ctF: { id: "ctF", firstName: "Fay", email: "fay@example.com", tags: [] }, ctG: { id: "ctG", firstName: "Gus", phone: "+61400000012", tags: [] }, ctL: { id: "ctL", firstName: "Lee", phone: "+61400000013", tags: [] } };
const APPTS = { ctE: [{ id: "ap1", appointmentStatus: "confirmed", dateAdded: "2026-12-16T05:00:00Z", startTime: "2026-12-19T23:00:00Z" }] };
const tg = [], sent = [], appReads = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const D = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[path] || (D[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_REPLIES && path === "team_actions" && /type=eq\.ghl_reply&created_at=gte/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const ap = u.match(/\/contacts\/(ct\w+)\/appointments/); if (ap && m === "GET") { appReads.push(ap[1]); return Response.json({ events: APPTS[ap[1]] || [] }); }
    const cm = u.match(/\/contacts\/(ct\w+)(?:[?]|$)/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] || { id: cm[1], firstName: "X", tags: [] } });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [], pipelines: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || "");
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, just checking in about the 6-week course. Want me to hold you a spot in January?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const acad = (await import(WC + "?mm421")).default;
const envA = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hour = async (env, iso) => { NOW = Z(iso); waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await drain(); };
const moneyTg = () => tg.filter((t) => /could have been money/i.test(t));
const fups = () => (DB.team_actions || []).filter((a) => a.type === "ghl_followup" && a.params && a.params.source === "money_list");

let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course, weekend classes and private sessions.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, envA, envA.PUBLIC_ORIGIN, "growth");

// The week's inbox reply cards, labelled by v419 (as the inbox saves them)
const L = (type, money, service, channel) => ({ type, word: type, mood: "neutral", money, service, channel, from: "draft", at: "x" });
const reply = (id, ct, name, channel, status, at, label, extra = {}) => ({ id, type: "ghl_reply", status, created_at: at, title: "Reply to " + name, params: { contact_id: ct, contact_name: name, channel, send_type: { sms: "SMS", ig: "IG", fb: "FB", email: "Email", chat: "Live_Chat" }[channel], message: "Thanks!", message_id: "m-" + id, inbound: name + " asked something", label, ...extra } });
DB.team_actions.push(
  reply("r-sam0", "ct2", "Sam", "sms", "done", "2026-12-15T23:00:00Z", L("new_enquiry", true, "6-week course", "sms")),
  reply("r-sam", "ct2", "Sam", "sms", "done", "2026-12-16T00:00:00Z", L("price_check", true, "6-week course", "sms")),
  reply("r-dee", "ctD", "Dee", "ig", "done", "2026-12-16T01:00:00Z", L("new_enquiry", true, "Weekend class", "ig")),
  reply("r-dee2", "ctD", "Dee", "ig", "done", "2026-12-16T03:00:00Z", L("new_booking", false, "Weekend class", "ig")),
  reply("r-eve", "ctE", "Eve", "sms", "done", "2026-12-16T02:00:00Z", L("new_enquiry", true, "Private session", "sms")),
  reply("r-fay", "ctF", "Fay", "email", "pending", "2026-12-17T00:00:00Z", L("new_enquiry", true, "Private session", "email")),
  reply("r-gus", "ctG", "Gus", "sms", "done", "2026-12-16T04:00:00Z", L("price_check", true, "Weekend class", "sms")),
  reply("r-hal", "ctH", "Hal", "sms", "done", "2026-12-16T05:00:00Z", L("spam", false, "", "sms")),
  reply("r-ivy", "ctI", "Ivy", "sms", "done", "2026-12-16T05:30:00Z", L("new_enquiry", true, "Weekend class", "sms")),
  reply("r-kim", "ctK", "Kim", "ig", "done", "2026-12-16T06:30:00Z", L("new_enquiry", true, "6-week course", "ig")),
  reply("r-lee", "ctL", "Lee", "sms", "done", "2026-12-16T06:00:00Z", L("price_check", true, "6-week course", "sms")),
  reply("r-jay", "ctJ", "Jay", "sms", "done", "2026-12-16T07:00:00Z", L("new_enquiry", true, "Private session", "sms")),
  reply("r-old", "ctO", "Ola", "sms", "done", "2026-12-10T00:00:00Z", L("new_enquiry", true, "Weekend class", "sms")),
  { id: "r-callcard", type: "ghl_reply", status: "pending", created_at: "2026-12-16T08:00:00Z", params: { contact_id: "ctX", contact_name: "Xan", channel: "sms", message: "Thanks for calling", message_id: "call:cx", label: L("new_enquiry", true, "Weekend class", "sms") } },
  { id: "f-gus", type: "ghl_followup", status: "pending", created_at: "2026-12-17T04:00:00Z", params: { kind: "followup", step: 1, contact_id: "ctG", contact_name: "Gus", channel: "sms", send_type: "SMS", message: "Hi Gus, still keen on a weekend class?" } },
  { id: "f-lee", type: "ghl_followup", status: "done", created_at: "2026-12-17T06:00:00Z", params: { kind: "followup", step: 1, contact_id: "ctL", contact_name: "Lee", channel: "sms", send_type: "SMS", message: "Hi Lee, any questions?" } }
);
// Jay also rang about a private session and wasn't booked: he is on the calls list
DB.studio_command_records.push({ id: "rec-jay", source: "call", external_key: "voiceai:cj", occurred_at: "2026-12-16T07:30:00Z", contact_id: "ctJ", content: "Call", metadata: { call_id: "cj", who: "Jay", from: "+61400000014", booked: false, summary: "Jay asked about private sessions.", label: { type: "new_enquiry", word: "New enquiry", mood: "neutral", money: true, service: "Private session" } } });

// Ned emailed about a private session; his follow-up email is waiting for Tess's OK
DB.team_actions.push(
  reply("r-ned", "ctN", "Ned", "email", "done", "2026-12-16T09:00:00Z", L("new_enquiry", true, "Private session", "email")),
  { id: "f-ned", type: "ghl_followup", status: "pending", created_at: "2026-12-17T09:00:00Z", params: { kind: "followup", source: "money_list", step: 1, reply_id: "r-ned", contact_id: "ctN", contact_name: "Ned", channel: "email", send_type: "Email", subject: "Your private session", message: "Hi Ned,\n\nJust checking in about a private session. Want me to hold you a time next week?" } });
CONTACTS.ctN = { id: "ctN", firstName: "Ned", email: "ned@example.com", tags: [] };

// 1. The list the card reads gives the follow-up's subject
r = await call(envA, "/phone/money?days=7");
const M = (r.j && r.j.messages) || [];
const ned = M.find((x) => x.who === "Ned");
assert(r.s === 200 && r.j.messages_total === 7 && r.j.total === 1, "GET /phone/money has Jay's call and 7 messages (" + r.s + " " + (r.j && r.j.messages_total) + ")");
assert(ned && ned.state === "waiting" && ned.text_back && ned.text_back.id === "f-ned" && ned.text_back.subject === "Your private session", "Ned's waiting follow-up comes with its subject (" + JSON.stringify(ned && ned.text_back) + ")");

// 2. The card on Tess's Overview
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), envA, ctx)).text();
const a = js.indexOf("// v417 money calls start"), b = js.indexOf("// v417 money calls end");
assert(a > 0 && b > a, "A client's app ships the money card");
if (!(a > 0 && b > a)) { console.log("money messages 3c2b1: " + bad + " failed (no card in the app)"); process.exit(1); }
const posts = []; let modalOk = true; const modals = [], toasts = [];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const mk = () => { const kids = []; const e = { dataset: {}, style: {}, className: "", innerHTML: "", isConnected: true, children: kids, parentNode: null, querySelector: () => null,
  qs: {}, querySelectorAll: (sel) => { if (e.qs[sel]) return e.qs[sel]; const at = (sel.match(/^\[data-([a-z0-9-]+)\]$/) || [])[1]; if (!at) return []; const cam = at.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase()); const found = [...e.innerHTML.matchAll(new RegExp('data-' + at + '="(\\d+)"', "g"))].map((mm) => ({ dataset: { [cam]: mm[1] }, disabled: false })); return (e.qs[sel] = found); },
  prepend: (x) => { kids.unshift(x); x.parentNode = e; }, after: () => {}, removeChild: (x) => { kids.splice(kids.indexOf(x), 1); x.parentNode = null; } }; return e; };
const doc = { createElement: () => mk() };
const run = async (view, { inst = { custom: true }, me = { role: "owner" }, data } = {}) => {
  const VIEWS = { today: async () => {}, home: async () => {} };
  const team = async (p, o) => { if (data !== undefined && p.startsWith("/phone/money")) return data;
    if (o && o.method === "POST") posts.push({ p, o });
    const r = await call(envA, p, o && o.method === "POST" ? (o.body || {}) : undefined); if (!r.j || r.j.ok === false || r.s >= 400) throw new Error((r.j && r.j.error) || "HTTP " + r.s); return r.j; };
  const f = new Function("VIEWS", "INST", "ME", "still", "pfoCheck", "team", "esc", "toast", "document", "modal", js.slice(a, b) + "\nreturn VIEWS;")(VIEWS, inst, me, () => true, async () => false, team, esc, (m) => toasts.push(m), doc, async (m) => { modals.push(m); return modalOk; });
  const el = mk(); await f[view](el);
  return { el, box: el.children[0] || null, H: (el.children[0] && el.children[0].innerHTML) || "" };
};
const art = (H, name) => H.split("<article").slice(1).find((x) => new RegExp("<h4>" + name + "\\b").test(x)) || "";
let o = await run("home");
assert(o.box && /CALLS AND MESSAGES THAT COULD HAVE BEEN MONEY/.test(o.H) && /1 call and 7 messages this week could have been money/.test(o.H), "Tess's Overview counts the call and the 7 messages in its headline");
assert(/7 are still to follow up/.test(o.H) && /Nothing is sent without your OK/.test(o.H), "...says 7 are still to follow up (Jay's call and 6 messages) and nothing is sent without her OK");
const names = ["Sam", "Fay", "Gus", "Ivy", "Kim", "Lee", "Ned"];
assert(art(o.H, "Jay") && names.every((x) => art(o.H, x)) && !/<h4>(Dee|Eve|Hal|Ola|Xan)\b/.test(o.H), "...listing Jay's call and Sam, Fay, Gus, Ivy, Kim, Lee and Ned's messages, and nobody else");
assert((o.H.match(/data-v421-msg=/g) || []).length === 7 && o.H.indexOf("<h4>Jay") < o.H.indexOf("<b>Messages</b>") && o.H.indexOf("<b>Messages</b>") < o.H.indexOf("<h4>Sam"), "The messages sit under the calls, under their own heading");
const sam = art(o.H, "Sam"), gus = art(o.H, "Gus"), fay = art(o.H, "Fay"), kim = art(o.H, "Kim"), lee = art(o.H, "Lee"), nedA = art(o.H, "Ned");
assert(/>SMS</.test(sam) && /6-week course/.test(sam) && /No follow-up yet/.test(sam) && !/data-v421-ok/.test(sam) && !/tel:/.test(sam), "Sam's SMS shows the channel, the service and no follow-up yet, with nothing to approve");
assert(/\b(Mon|Tue|Wed|Thu|Fri|Sat|Sun)\b/.test(sam), "...and when they wrote");
assert(/>Instagram</.test(kim) && /Followed up/.test(lee) && !/data-v421-ok/.test(lee), "Kim's shows Instagram; Lee's shows followed up, nothing to approve");
assert(/>Email</.test(fay) && /Your reply is waiting for your OK/.test(fay) && /href="#\/approvals"/.test(fay) && !/data-v421-ok/.test(fay), "Fay's email shows her reply is waiting, with a link to Approvals");
assert(/Follow-up to Gus, waiting for your OK/.test(gus) && gus.includes(esc("Hi Gus, still keen on a weekend class?")) && /data-v421-ok/.test(gus) && /data-v421-skip/.test(gus) && />Approve</.test(gus) && />Not now</.test(gus), "Gus's waiting follow-up shows its exact words with Approve and Not now");
assert(/Follow-up to Ned, waiting for your OK/.test(nedA) && nedA.includes("Subject: " + esc("Your private session")) && nedA.includes(esc("Just checking in about a private session")), "Ned's waiting email follow-up shows its subject and words");
const msgOrder = [...o.H.matchAll(/data-v421-msg="\d+"><div class="grow"><h4>(\w+)/g)].map((mm) => mm[1]);
assert(msgOrder.slice(0, 2).sort().join() === "Gus,Ned", "The waiting follow-ups come first among the messages (" + msgOrder.join(",") + ")");
assert(!/Studio Flow|\bTy\b|Brazel/.test(o.H), "No Studio words on the card");

// 3. Approve asks first; cancelling sends nothing
const sent0 = sent.length;
const iNed = msgOrder.indexOf("Ned"), iGus = msgOrder.indexOf("Gus");
modalOk = false;
await o.box.querySelectorAll("[data-v421-ok]").find((x) => +x.dataset.v421Ok === iNed).onclick();
assert(modals.length === 1 && /Send this follow-up to Ned\?/.test(modals[0].title) && modals[0].text === "Subject: Your private session\n\nHi Ned,\n\nJust checking in about a private session. Want me to hold you a time next week?" && !posts.length && sent.length === sent0, "Approve asks first, showing the subject and exact words; cancelling sends nothing");
modalOk = true;
o = await run("home");
await o.box.querySelectorAll("[data-v421-ok]").find((x) => +x.dataset.v421Ok === iNed).onclick();
const nedCard = DB.team_actions.find((x) => x.id === "f-ned");
const nedSent = sent.slice(sent0).filter((x) => x && x.contactId === "ctN");
assert(posts.some((x) => x.p === "/actions/f-ned/approve") && nedCard.status === "done" && nedSent.length === 1 && nedSent[0].type === "Email", "On her yes Ned gets the follow-up email once (" + nedSent.length + " sent, card " + nedCard.status + ")");
assert(sent.length - sent0 === 1, "...and nobody else is sent anything (" + (sent.length - sent0) + ")");
assert(toasts.some((t) => /Sent your follow-up to Ned/.test(t)), "...and she's told it went");
o = await run("home");
assert(/Followed up/.test(art(o.H, "Ned")) && !/Follow-up to Ned, waiting/.test(o.H) && /6 are still to follow up/.test(o.H), "Ned now shows followed up, and 6 are still to follow up");

// 4. Not now on Gus's follow-up: turned down, nothing sent, no question
posts.length = 0; const sent1 = sent.length, m1 = modals.length;
const gi = [...o.H.matchAll(/data-v421-msg="\d+"><div class="grow"><h4>(\w+)/g)].map((mm) => mm[1]).indexOf("Gus");
await o.box.querySelectorAll("[data-v421-skip]").find((x) => +x.dataset.v421Skip === gi).onclick();
const gusCard = DB.team_actions.find((x) => x.id === "f-gus");
assert(posts.some((x) => x.p === "/actions/f-gus/reject") && gusCard.status === "rejected" && sent.length === sent1 && modals.length === m1, "Not now turns Gus's follow-up down without asking and sends nothing (" + gusCard.status + ")");
o = await run("home");
assert(/You chose not to follow up/.test(art(o.H, "Gus")) && !/data-v421-ok/.test(o.H), "Gus now shows you chose not to follow up, nothing left to approve");

// 5. Only messages, neither, and unreadable messages
const onlyMsgs = { ok: true, days: 7, total: 0, open: 0, calls: [], messages_total: 1, messages_open: 1, messages: [{ id: "x1", kind: "message", who: "Pip", channel: "sms", channel_word: "SMS", service: "Weekend class", at: new Date(NOW).toISOString(), state: "none", state_words: "no follow-up yet" }] };
o = await run("home", { data: onlyMsgs });
assert(o.box && /MESSAGES THAT COULD HAVE BEEN MONEY/.test(o.H) && !/CALLS/.test(o.H) && /1 message this week could have been money/.test(o.H) && art(o.H, "Pip") && !/<b>Messages<\/b>/.test(o.H), "With no money calls the card still shows the message (1 message this week could have been money)");
o = await run("home", { data: { ok: true, days: 7, total: 0, open: 0, calls: [], messages_total: 0, messages_open: 0, messages: [] } });
assert(!o.box, "With no calls and no messages there's no card");
o = await run("home", { data: { ok: true, days: 7, total: 1, open: 1, calls: [{ who: "Jay", service: "Private session", at: new Date(NOW).toISOString(), call_back: "tel:+61400000014", state: "none", state_words: "no text-back yet", text_back: null }], messages: [], messages_total: 0, messages_open: 0, messages_error: true } });
assert(o.box && /1 call this week could have been money/.test(o.H) && /messages couldn.t be read just now/.test(o.H), "If the messages couldn't be read, the calls still show and the card says so");
const manyM = { ok: true, total: 0, open: 0, calls: [], messages_total: 12, messages_open: 12, messages: Array.from({ length: 12 }, (_, i) => ({ id: "m" + i, kind: "message", who: "Person " + (i + 1), channel: "sms", channel_word: "SMS", service: "", at: "", state: "none", state_words: "no follow-up yet" })) };
o = await run("home", { data: manyM });
assert((o.H.match(/<article/g) || []).length === 8 && /And 4 more messages this week/.test(o.H), "With 12 messages the card shows 8 and says there are 4 more");
o = await run("home", { me: { role: "staff" } });
assert(!o.box, "Staff don't see the card");
o = await run("today", { inst: { custom: false }, data: onlyMsgs });
assert(o.box && /1 message this week could have been money/.test(o.H), "Studio's own Today shows it too");

console.log(bad ? "money messages 3c2b1: " + bad + " failed" : "money messages 3c2b1: all " + n + " passed");
if (bad) process.exit(1);
