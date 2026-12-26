// v511 (SHOULD 145, QA 27 Dec): the client guide tells an owner what their team can and can't open (v505-v508) and what happens
// when someone asks not to be contacted, with what each stop-sending message on Telegram asks them to do (v509). Before this the
// guide had two lines on the team ("Managers can approve messages") and no word on stop-sending or its alerts.
// The guide is held to the product: a staff member, a manager and the owner of a client's Command try each thing it says, the alerts
// it explains are really sent and read back, and three guards fail here until the guide has a line for it: a new kind of report kept
// for the owner, a new role, and a new stop-sending alert.
// Client build (worker-client.mjs, Test Academy, everything mocked). Fails on v510: the guide has none of it.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const ROOT = new URL("..", import.meta.url).pathname;
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const guide = fs.readFileSync(ROOT + "kit/CLIENT GUIDE - your Command.md", "utf8"), src = (f) => fs.readFileSync(ROOT + "src/" + f, "utf8");
const section = (h) => { const a = guide.indexOf("\n## " + h + "\n"); if (a < 0) return ""; const b = guide.indexOf("\n## ", a + 5); return guide.slice(a, b < 0 ? undefined : b); };
const teamSec = section("Your team"), stopSec = section("When someone asks you to stop");
const says = (sec, head, wants) => { const l = sec.split("\n").find((x) => x.startsWith("- ") && x.includes(head)) || ""; assert(l, "the guide has a line on: " + head); for (const w of wants) assert(l.includes(w), "  ...it says: " + w); };

const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [], team_audit: [], team_usage: [], team_memory: [], studio_command_records: [], studio_command_jobs: [], team_threads: [], team_messages: [], team_reports: [] };
const field = (r, k) => { const p = k.split(/->>?/); let v = r[p[0]]; for (const x of p.slice(1)) v = v == null ? null : v[x]; return v; };
const one = (val, f) => { const m = f.match(/^(not\.in|not\.is|is|eq|neq|gte|gt|lt|lte|like|in)\.(.*)$/s); if (!m) return true; const s = String(val ?? ""), list = m[2].replace(/^\(|\)$/g, "").split(",");
  switch (m[1]) { case "in": return list.includes(s); case "not.in": return !list.includes(s); case "eq": return val != null && s === m[2]; case "neq": return s !== m[2]; case "is": return m[2] === "null" ? val == null : s === m[2]; case "not.is": return val != null; case "like": return s.startsWith(m[2].replace(/\*$/, "")); case "lt": return s < m[2]; case "lte": return s <= m[2]; case "gt": return s > m[2]; default: return s >= m[2]; } };
const parts = (s) => { const out = []; let d = 0, c = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { out.push(c); c = ""; } else c += ch; } out.push(c); return out; };
const match = (r, q) => [...q].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "search_vector"].includes(k)).every(([k, v]) => k === "or" ? parts(v.slice(1, -1)).some((x) => { const i = x.indexOf("."); return one(field(r, x.slice(0, i)), x.slice(i + 1)); }) : one(field(r, k), v));
let seq = 0, dbDown = false, ghlDown = false; const waits = [], pings = [], sent = [], TAGS = {}, SAYS = {};
const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { if (dbDown) return new Response('{"message":"upstream unavailable"}', { status: 503 });
    const x = new URL(u), path = x.pathname.split("/rest/v1/")[1], q = x.searchParams, t = DB[path] || (DB[path] = []), ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {}));
    if (m === "GET") { const off = +q.get("offset") || 0; let rows = t.filter((r) => match(r, q)); if (/\.desc/.test(q.get("order") || "")) rows = rows.slice().reverse(); return Response.json(structuredClone(rows.slice(off, off + (+q.get("limit") || 1e3)))); }
    if (m === "POST") { const out = []; for (const b of [].concat(body)) { const r = { id: crypto.randomUUID(), created_at: new Date(Date.now() + ++seq).toISOString(), ...b }, key = path === "team_settings" ? "key" : "id", i = t.findIndex((y) => y[key] === r[key]); if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(structuredClone(out)); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(structuredClone(rows)); }
    if (m === "DELETE") { DB[path] = t.filter((r) => !match(r, q)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { const p = new URL(u).pathname; let mm;
    if ((mm = p.match(/^\/contacts\/(ct\d+)\/tags$/)) && m === "POST") { if (ghlDown) return new Response('{"message":"upstream unavailable"}', { status: 500 }); (TAGS[mm[1]] ||= []).push(...body.tags); return Response.json({ tags: TAGS[mm[1]] }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/))) return Response.json({ contact: { id: mm[1], firstName: "Cust" + mm[1].slice(2), lastName: "Lane", phone: "+6140000010" + mm[1].slice(2), email: mm[1] + "@cust.test", tags: TAGS[mm[1]] || [], dnd: mm[1] === "ct8" } });
    if (p === "/conversations/search") { const cid = new URL(u).searchParams.get("contactId"); return Response.json({ conversations: SAYS[cid] ? [{ id: "cv" + cid, contactId: cid }] : [] }); }
    if ((mm = p.match(/^\/conversations\/cv(ct\d+)\/messages$/))) return Response.json({ messages: { messages: [{ id: "in" + mm[1], direction: "inbound", messageType: "TYPE_SMS", body: SAYS[mm[1]], dateAdded: new Date().toISOString() }] } });
    if (p === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "m" + sent.length }); }
    return Response.json({ contacts: [], conversations: [], calendars: [], events: [], opportunities: [], pipelines: [], messages: [], total: 0 }); }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) pings.push(String(body.text)); return Response.json({ ok: true, result: { message_id: pings.length } }); }
  if (u.includes("api.anthropic.com")) { const last = body.messages.at(-1), text = typeof last.content === "string" ? last.content : (last.content || []).map((c) => c.text || "").join(" ");
    return Response.json({ content: [{ type: "text", text: "You asked: " + (text.match(/[A-Z]+Q\d/g) || ["nothing"]).pop() }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const w = (await import(ROOT + "worker-client.mjs?guide145")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "12345678:" + "t".repeat(35), GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "locacad0001", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const hit = async (path, b, who) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: who || OWNER, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const team = (p, b, who) => hit("/api/v1/team" + p, b, who);
const OWNER = "Bearer " + env.STUDIO_TEST_KEY, exp = Date.now() + 36e5, IDS = { manager: "b7b7b7b7b7b7b7b7", staff: "c7c7c7c7c7c7c7c7" };
const sess = (uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);
const WHO = { owner: OWNER, manager: sess(IDS.manager), staff: sess(IDS.staff) };
let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's client Command is set up");
await setPlan(w, env, env.PUBLIC_ORIGIN, "growth");
DB.team_settings.push({ key: "members", value: { users: Object.entries(IDS).map(([role, id]) => ({ id, name: "Sam " + role, role, gen: 1, creds: [] })), invites: [], used: [] } });
const app = (await hit("/app/app.js")).t;

// ── Your team ──
says(teamSec, "**Settings › Security › Invite someone**", ["**Staff**", "**Manager**", "**Owner** opens everything"]);
says(teamSec, "**Staff** can", ["can't approve messages", "never see money, prices or plan details"]);
says(teamSec, "**Managers** can", ["approve messages", "can't see or approve invoice reminders", "Only you can change settings or see money"]);
says(teamSec, "**Only you can open**", ["morning brief", "weekly and Monday reports", "**Value**", "who owes you or what came in", "your own chats with Command and its department heads", "typed or spoken"]);
says(teamSec, "**The AI keeps to the same rules.**", ["**Head of Finance** answers only you", "takings or invoices"]);
says(teamSec, "**Each person has their own chats**", ["can't see each other's", "**Records**"]);
says(teamSec, "An invoice reminder you send", ["conversation", "can read it"]);
assert(/Invite someone/.test(app) && /<option value="staff">Staff<\/option><option value="manager">Manager<\/option><option value="owner">Owner<\/option>/.test(app), "the client's app has Invite someone, with the roles the guide names");
// each of those, tried by the people it's about
const add = (id, title, params, department = "head_of_client_success") => { DB.team_actions.push({ id, type: "ghl_followup", status: "pending", department, title, reason: "", params, created_at: new Date().toISOString() }); return id; };
const uid = () => crypto.randomUUID(), PLAIN = add(uid(), "Text Cust5", { contact_id: "ct5", send_type: "SMS", message: "Your bowl is ready." });
const MONEY = add(uid(), "Invoice reminder: Cust6 Lane ($480, 9 days overdue)", { kind: "invoice", source: "invoice_reminders", contact_id: "ct6", send_type: "SMS", message: "$480 is owing." }, "head_of_finance");
const rep = (kind, subkind, title, body) => { const id = uid(); DB.team_reports.push({ id, department: "chief_of_staff", kind, subkind, title, body, thread_id: null, created_at: new Date().toISOString() }); return id; };
const OWN = { "morning brief": rep("briefing", null, "Morning briefing", "All quiet."), "weekly report": rep("weekly", null, "Weekly CEO review", "A good week."), "Monday report": rep("shift", "monday_report", "Monday report", "All quiet."), "report on who owes them": rep("shift", "client_health", "Client health check", "Cust6 still owes for November."), "report on what came in": rep("shift", "daily_review", "Daily review", "Takings were up.") };
const TEAMS = rep("shift", "daily_review", "Daily review", "All calls answered."), TH = {}, Q = { owner: "OWNERQ1", manager: "MANAGERQ1", staff: "STAFFQ1" };
for (const [role, K] of Object.entries(WHO)) { await hit("/api/v1/operator/chat", { message: Q[role] + " what's on?", session_id: uid(), request_id: uid() }, K); TH[role] = (await team("/chat", { department: "head_of_sales", message: Q[role] + " who should I ring?" }, K)).j.thread_id; }
for (const role of ["staff", "manager"]) { const K = WHO[role], ids = ((await team("/actions?status=pending", null, K)).j.actions || []).map((a) => a.id);
  assert(ids.includes(PLAIN) && !ids.includes(MONEY), "a " + role + " doesn't see the invoice reminder card, only the plain one");
  assert((await team("/actions/" + MONEY + "/approve", {}, K)).s === 403 && !sent.length, "...and can't approve it");
  if (role === "staff") assert((await team("/actions/" + PLAIN + "/approve", {}, K)).s === 403 && !sent.length, "...nor any message, as staff");
  assert((await team("/settings", { inbox: { sms: "auto" } }, K)).s === 403 && (await team("/value", null, K)).s === 403, "...can't change settings or open Value");
  for (const [k, id] of Object.entries(OWN)) assert((await team("/reports/" + id, null, K)).s === 404, "...can't open the owner's " + k);
  assert((await team("/reports/" + TEAMS, null, K)).s === 200, "...but opens a report with no money in it");
  r = await team("/chat", { department: "head_of_finance", message: "what came in?" }, K); assert(r.s === 403 && /Only Tess/.test(r.t), "...and the Head of Finance answers only the owner");
  const rec = (await team("/records?limit=50", null, K)).t; assert(rec.includes(Q[role]) && Object.entries(Q).every(([k, q]) => k === role || !rec.includes(q)), "...and Records has their own chats and nobody else's");
  assert((await team("/threads/" + TH.owner, null, K)).s === 404, "...nor the owner's chat with a head");
}
r = await team("/actions/" + PLAIN + "/approve", {}, WHO.manager); assert(r.s === 200 && sent.length === 1 && sent[0].contactId === "ct5", "a manager approves a message and it goes");
r = await team("/records?limit=50"); assert(Object.values(Q).every((q) => r.t.includes(q)), "the owner has everyone's chats in Records");
for (const [k, id] of Object.entries(OWN)) assert((await team("/reports/" + id)).s === 200, "...and opens the " + k);

// ── When someone asks you to stop ──
assert(guide.indexOf("## When someone asks you to stop") > guide.indexOf("## Messages Command writes to your customers"), "the guide has a section on people who ask to stop, after the messages Command writes");
says(stopSec, 'replies "stop"', ['"unsubscribe"', '"no thanks"', "marks them in GoHighLevel", "cancels any reply waiting", "sends them nothing, even if you tap **Approve**"]);
says(stopSec, "**Do not disturb** in GoHighLevel, and", ["unsubscribe from your emails", "mark one as spam", "stops working", "once GoHighLevel has told Command"]);
says(stopSec, "**If GoHighLevel isn't answering,**", ["tries again every hour", "before it sends anything else"]);
says(stopSec, "**A 🚫 message on Telegram**", ["**Nothing to do**", "open that person's contact in GoHighLevel and switch on **Do not disturb**", "don't approve anything for them"]);
const key = crypto.createHash("sha256").update("inbox:" + env.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
const hook = async (cid, x) => { pings.length = 0; await hit("/api/v1/inbox/ghl/" + key, { contact_id: cid, full_name: "Cust" + cid.slice(2) + " Lane", email: cid + "@cust.test", ...x }); return pings.find((p) => p.includes("\u{1F6AB}")) || ""; };
const stop = (cid, words) => { SAYS[cid] = words; return hook(cid, { type: "SMS", message: { body: words, type: "SMS" } }); }, ev = (cid, e) => hook(cid, { customData: { contact_id: cid, event: "email_" + e } });
const bolds = (t) => (t.match(/<b>([^<]+)<\/b>/) || [])[1] || "none", DND = /open their contact and switch on Do not disturb/, plain = (t) => t.replace(/\*\*/g, "");
const card = (id) => DB.team_actions.find((a) => a.id === id);
for (const [cid, words] of [["ct1", "stop"], ["ct2", "Unsubscribe"], ["ct3", "no thanks"]]) {
  const reply = uid(); DB.team_actions.push({ id: reply, type: "ghl_reply", status: "pending", department: "head_of_client_success", title: "Reply", reason: "", params: { contact_id: cid, send_type: "SMS", message: "Hi!" }, created_at: new Date().toISOString() });
  const later = add(uid(), "Text", { contact_id: cid, send_type: "SMS", message: "Your bowl is ready." }), was = sent.length, t = await stop(cid, words);
  assert((TAGS[cid] || []).includes("outreach-opted-out") && card(reply).status === "rejected", '"' + words + '" marks them in GoHighLevel and cancels the reply waiting');
  assert(/asked not to be contacted/.test(t) && /Nothing to do/.test(t) && !DND.test(t), "...and the owner's 🚫 message says there's nothing to do");
  await team("/actions/" + later + "/approve", {}); assert(sent.length === was && /opted out/.test(JSON.stringify([card(later).result, card(later).status, card(later).error])), "...and approving an earlier card sends nothing and says why");
}
{ const c = add(uid(), "Text", { contact_id: "ct8", send_type: "SMS", message: "Hi" }), was = sent.length; await team("/actions/" + c + "/approve", {}); assert(sent.length === was, "someone on Do not disturb in GoHighLevel is sent nothing"); }
for (const [cid, e] of [["ct10", "unsubscribed"], ["ct11", "complained"], ["ct12", "bounced"]]) { const t = await ev(cid, e); assert((TAGS[cid] || []).length && !t, "GoHighLevel says someone " + e + ": marked, and the owner isn't bothered"); }
const ALERTS = []; ghlDown = true;
ALERTS.push(await stop("ct13", "stop")); assert(/keep trying every hour/.test(ALERTS[0]) && DND.test(ALERTS[0]), "GoHighLevel down when someone writes stop: Command keeps trying each hour, and asks for Do not disturb to be sure");
dbDown = true; ALERTS.push(await ev("ct14", "unsubscribed"), await ev("ct15", "complained")); dbDown = false;
assert(ALERTS.slice(1).every((t) => /can't try again later/.test(t) && DND.test(t)), "GoHighLevel and the database both down: the owner is asked to do it");
DB.team_settings.find((x) => x.key.startsWith("stop_tag:ct13")).value.at = new Date(Date.now() - 15 * 864e5).toISOString();
pings.length = 0; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, ctx); await drain();
ALERTS.push(pings.find((p) => /shouldn't be sent/.test(p)) || ""); assert(/for 14 days, so Command has stopped trying/.test(ALERTS[3]) && DND.test(ALERTS[3]), "refused for 14 days: Command stops trying and asks the owner");
for (const t of ALERTS) { const b = bolds(t).replace(/^(Cust\d+ Lane|Someone) /, "").toLowerCase(); assert(plain(stopSec).toLowerCase().includes(b), 'the guide explains the message "' + bolds(t) + '"'); }
assert(/tried for 14 days and has stopped trying/.test(stopSec), "...and how long Command tries");

// ── a change to the product needs a line in the guide ──
const act = src("031-team-actions.mjs"), kinds = [...(act.match(/OWNER_REPORT_SUBKINDS = [^\[]*\[([^\]]+)\]/) || [])[1].matchAll(/"([a-z_]+)"/g)].map((x) => x[1]);
const LINE = { monday_report: "Monday reports", weekly_reports: "weekly", morning_briefing: "morning brief", command_task: "your own chats" };
assert(kinds.length >= 4, "read the kinds of report kept for the owner (" + kinds.join(", ") + ")");
for (const k of kinds) assert(LINE[k] && teamSec.includes(LINE[k]), "a report kept for the owner, \"" + k + "\", is in the guide" + (LINE[k] ? "" : ": add it to Your team in kit/CLIENT GUIDE - your Command.md"));
const roles = [...src("045-team-members.mjs").match(/var MEM_ROLES = \{([^}]+)\}/)[1].matchAll(/: "([^"]+)"/g)].map((x) => x[1]);
assert(roles.length >= 3 && roles.every((x) => teamSec.includes("**" + x)), "every role a person can be given is in the guide (" + roles.join(", ") + ")");
const hub = src("044-team-hub.mjs"), bans = hub.match(/\\u\{1F6AB\} <b>/g) || []; assert(bans.length === 3, "Command has the three stop-sending messages the guide explains (" + bans.length + "): a new one needs its line under When someone asks you to stop");
assert(teamSec && stopSec && !/—|–/.test(teamSec + stopSec) && !/\bGHL\b|webhook|\bcron\b|A\$|\bTy\b|\btag\b/.test(teamSec + stopSec), "both sections are in plain words: no dashes, jargon, prices or Studio's own names");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) console.log(errs.slice(-12).join("\n"));
process.exit(bad ? 1 : 0);
