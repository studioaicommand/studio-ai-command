// v508 (red team R48c) The team can't open the owner's own conversations with Command, or the reports written for the owner. On a
// client Command (Test Academy, Sydney, Growth) the owner, a manager, a staff member and support each type to Command, talk to it,
// chat with a department head and give a head a job. Before v508 Records showed everyone all of it, the chats with the heads were
// listed for all, and the morning briefing, the weekly reviews, the Monday report, the answer to the owner's job and a shift report
// naming an unpaid invoice opened for the whole team. Now each team member has their own chats and nobody else's, on the screens and
// through the AI, the owner's reports are Not found to them, and the owner has everything as before. The stand-in AI repeats the
// question it was asked, so any answer shows whose it was. Everything mocked in memory. Fails on v507.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const U = (d) => d.repeat(8) + "-" + d.repeat(4) + "-4" + d.repeat(3) + "-a" + d.repeat(3) + "-" + d.repeat(12);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], team_actions: [], team_audit: [], team_usage: [], team_memory: [], studio_command_records: [], studio_command_jobs: [], team_threads: [], team_messages: [], team_reports: [] };
// a small stand-in for the database's filters, JSON fields (meta->>by) and or=(...) included
const field = (r, k) => { const p = k.split(/->>?/); let v = r[p[0]]; for (const x of p.slice(1)) v = v == null ? null : v[x]; return v; };
const test1 = (val, f) => { const m = f.match(/^(not\.in|not\.is|is|eq|neq|gte|gt|lt|lte|like|in|wfts\(english\))\.(.*)$/s); if (!m) return true;
  const s = String(val ?? ""), list = m[2].replace(/^\(|\)$/g, "").split(",");
  switch (m[1]) { case "in": return list.includes(s); case "not.in": return val != null && !list.includes(s); case "eq": return val != null && s === m[2]; case "neq": return val != null && s !== m[2]; case "is": return m[2] === "null" ? val == null : s === m[2]; case "not.is": return val != null;
    case "like": return s.startsWith(m[2].replace(/\*$/, "")); case "lt": return s < m[2]; case "lte": return s <= m[2]; case "wfts(english)": return true; default: return s >= m[2]; } };
const split = (s) => { const out = []; let d = 0, c = ""; for (const ch of s) { if (ch === "(") d++; if (ch === ")") d--; if (ch === "," && !d) { out.push(c); c = ""; } else c += ch; } out.push(c); return out; };
const match = (r, q) => [...q].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => k === "or" ? split(v.slice(1, -1)).some((x) => { const i = x.indexOf("."); return test1(field(r, x.slice(0, i)), x.slice(i + 1)); }) : k === "search_vector" ? true : test1(field(r, k), v));
let seq = 0; const waits = [], ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const ai = [], said = []; 
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})), x = new URL(u), path = x.pathname.split("/rest/v1/")[1], q = x.searchParams, t = DB[path] || (DB[path] = []);
    if (m === "GET") { let rows = t.filter((r) => match(r, q)); const o = (q.get("order") || "").split(",")[0].split("."); if (o[0]) rows = rows.map((r, i) => [r, i]).sort((a, b) => (String(a[0][o[0]] ?? "") < String(b[0][o[0]] ?? "") ? -1 : String(a[0][o[0]] ?? "") > String(b[0][o[0]] ?? "") ? 1 : a[1] - b[1]) * (o[1] === "desc" ? -1 : 1)).map(([r]) => r);
      const off = +q.get("offset") || 0, sel = q.get("select"); rows = rows.slice(off, off + (+q.get("limit") || 1e3)).map((r) => structuredClone(r)); return Response.json(sel && sel !== "*" ? rows.map((r) => Object.fromEntries(sel.split(",").filter((k) => k in r).map((k) => [k, r[k]]))) : rows); }
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: crypto.randomUUID(), created_at: new Date(Date.now() + ++seq).toISOString(), ...r })), out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : "id", i = t.findIndex((y) => y[key] === r[key]); if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(structuredClone(out)); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(structuredClone(rows)); }
    if (m === "DELETE") { DB[path] = t.filter((r) => !match(r, q)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.openai.com")) { if (init.body instanceof FormData) said.push(String(init.body.get("session"))); return new Response("v=0", { status: 201, headers: { Location: "/v1/realtime/calls/rtc_1" } }); }
  if (u.includes("api.anthropic.com")) { ai.push(body); const last = body.messages[body.messages.length - 1], text = typeof last.content === "string" ? last.content : (last.content || []).map((c) => c.text || "").join(" "), ask = (text.match(/[A-Z]+Q\d[^\n]*/g) || ["nothing"]).pop();
    if (body.tool_choice?.type === "tool" || !(body.tools || []).length) return Response.json({ content: [{ type: "text", text: '{"learn":[],"forget":[]}' }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: "You asked: " + ask }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r48c")).default;
const box = [];
const env = { COMMAND_QUEUE: { send: async (b) => { box.push(b); } }, COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", OPENAI_API_KEY: "fake-openai", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const runJobs = async () => { for (const b of box.splice(0)) { await acad.queue({ messages: [{ body: b, ack() {}, retry() {} }] }, env, ctx); await drain(); } };
const raw = async (path, init) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/" + path, init), env, ctx); await drain(); return r; };
const hit = async (path, b, who) => { const r = await raw(path, { method: b ? "POST" : "GET", headers: { Authorization: who, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j: j || {} }; };
const team = (p, b, who) => hit("team" + p, b, who);
const tool = async (name, args, who) => (await hit("operator/tool", { name, arguments: args || {} }, who)).j.result || {};
const OWNER = "Bearer " + env.STUDIO_TEST_KEY, exp = Date.now() + 36e5;
const IDS = { manager: "b7b7b7b7b7b7b7b7", staff: "c7c7c7c7c7c7c7c7", support: "d7d7d7d7d7d7d7d7" }, TESS = "a7a7a7a7a7a7a7a7";
const sess = (uid) => "Bearer m1." + uid + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(uid + "|" + exp + "|1").digest("hex").slice(0, 40);
const WHO = { owner: OWNER, manager: sess(IDS.manager), staff: sess(IDS.staff), support: sess(IDS.support) };

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} }, OWNER);
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
DB.team_settings.push({ key: "members", value: { users: [...Object.entries(IDS).map(([role, id]) => ({ id, name: "Sam " + role, role, gen: 1, creds: [] })), { id: TESS, name: "Tess Tester", role: "owner", gen: 1, creds: [] }], invites: [], used: [] } });

// what an older Command already holds: chats and reports saved with nothing to say who asked
const T0 = Date.now() - 3 * 864e5, at = (i) => new Date(T0 + i * 1e3).toISOString(), OT = U("9");
DB.team_threads.push({ id: OT, department: "head_of_sales", title: "OWNERQ1 old chat", created_at: at(1), updated_at: at(1) });
DB.team_messages.push({ id: U("a"), thread_id: OT, role: "user", content: "OWNERQ1 how much did we take?", meta: {}, created_at: at(1) }, { id: U("b"), thread_id: OT, role: "assistant", content: "OWNERQ1 $8,137.", meta: {}, created_at: at(2) });
const rec = (id, source, content, x = {}) => DB.studio_command_records.push({ id, source, external_key: id, role: "assistant", actor: "Studio AI Command", department: null, conversation_id: null, content, occurred_at: at(3), metadata: {}, ...x });
rec(U("1"), "command", "OWNERQ2 you've taken $8,137."); rec(U("2"), "voice", "OWNERQ3 you've taken $8,137."); rec(U("3"), "team", "OWNERQ1 $8,137.", { conversation_id: OT });
rec(U("4"), "report", "Morning briefing\n\nOWNERQ4 $8,137 in so far.", { department: "chief_of_staff" }); rec(U("5"), "report", "Head of Sales \u2014 week ending 19 Dec 2026\n\nOWNERQ5 two won.", { department: "head_of_sales" });
rec(U("6"), "report", "Client health check\n\nOWNERQ6 Gus still has invoice INV-7 open.", { department: "head_of_client_success" }); rec(U("7"), "report", "Morning sales sweep\n\nCall Fay about Thursday.", { department: "head_of_sales" }); rec(U("8"), "ghl", "Fay asked about Thursday.");
const rep = (key, department, kind, subkind, title, body, thread_id = null) => { const id = crypto.randomUUID(); DB.team_reports.push({ id, department, kind, subkind, title, body, thread_id, created_at: at(10 + DB.team_reports.length) }); return [key, id]; };
const HIDE = Object.fromEntries([rep("the morning briefing", "chief_of_staff", "briefing", null, "Morning briefing", "OWNERQ7 $8,137 in so far."),
  rep("a head's weekly review", "head_of_sales", "weekly", null, "Head of Sales \u2014 week ending 19 Dec", "OWNERQ7 two won."), rep("the weekly CEO review", "chief_of_staff", "weekly", null, "Weekly CEO review", "OWNERQ7 a good week."),
  rep("the Monday report", "chief_of_staff", "shift", "monday_report", "Monday report", "OWNERQ7 all quiet."), rep("the Value report", "chief_of_staff", "shift", "value_report", "Value report", "OWNERQ7 worth a lot."),
  rep("an answer to an older job of the owner's", "head_of_sales", "deliverable", "command_task", "Head of Sales: OWNERQ7", "OWNERQ7 done.", OT), rep("a document from the owner's chat with a head", "head_of_sales", "deliverable", "plan", "Plan", "OWNERQ7 the plan.", OT),
  rep("a shift report naming an open invoice", "head_of_client_success", "shift", "client_health", "Client health check \u2014 Wed", "OWNERQ7 Gus still has invoice INV-7 open."),
  rep("one saying who hasn't paid", "head_of_client_success", "shift", "client_health", "Client health check \u2014 Tue", "OWNERQ7 Gus still hasn't paid us."), rep("one saying who is behind", "head_of_client_success", "shift", "client_health", "Client health check \u2014 Mon", "OWNERQ7 Gus is behind on his payments."),
  rep("one with a sum paid", "head_of_sales", "shift", "sales_pm", "Afternoon check \u2014 Mon", "OWNERQ7 Ben paid the $480 today."), rep("one with the month so far", "head_of_sales", "shift", "sales_am", "Morning sales sweep \u2014 Mon", "OWNERQ7 $8,137 so far this month.")]);
const SHOW = Object.fromEntries([rep("a sales sweep", "head_of_sales", "shift", "sales_am", "Morning sales sweep \u2014 Tue", "Call Fay about Thursday, she wants a price for a second shower."), rep("a content plan", "head_of_content", "deliverable", "plan", "Next week's content", "Five posts, and a $50 voucher giveaway."),
  rep("a client health check with nothing about money", "head_of_client_success", "shift", "client_health", "Client health check \u2014 Thu", "Everyone is happy. Fay's day 30 check-in is due."), rep("the daily review", "chief_of_staff", "shift", "daily_review", "Daily review", "All calls answered.")]);

// 1. everyone uses Command: typed, by voice, with a head, and with a job
const CONV = {}, TH = {}, JOB = {};
const M = { owner: "OWNERQ", manager: "MANAGERQ", staff: "STAFFQ", support: "SUPPORTQ" };
for (const [role, K] of Object.entries(WHO)) {
  CONV[role] = crypto.randomUUID();
  r = await hit("operator/chat", { message: M[role] + "8 what's on?", session_id: CONV[role], request_id: crypto.randomUUID() }, K);
  assert(r.s === 200 && r.j.reply && r.j.reply.includes(M[role] + "8"), "The " + role + " types to Command and gets an answer (" + r.s + ")");
  if (role !== "staff") { r = await team("/records/transcripts", { session_id: crypto.randomUUID(), turns: [{ event_id: "e1", role: "user", content: M[role] + "9 by voice", at: new Date().toISOString() }, { event_id: "e2", role: "assistant", content: "Heard " + M[role] + "9", at: new Date().toISOString() }] }, K); assert(r.s === 200, "...and their voice chat is saved"); }
  r = await team("/chat", { department: "head_of_sales", message: M[role] + "10 who should I ring?" }, K); TH[role] = r.j.thread_id; assert(r.j.ok, "...and chats with the Head of Sales");
  if (role !== "staff") { const q = await tool("ask_department_head", { department: "head_of_operations", request: M[role] + "11 check the vans" }, K); await runJobs(); JOB[role] = DB.studio_command_jobs.find((j) => j.id === q.job_id); assert(JOB[role] && JOB[role].status === "completed", "...and gives a head a job, which finishes"); }
}
DB.team_reports.push({ id: U("c"), department: "head_of_sales", kind: "deliverable", subkind: "plan", title: "The manager's own plan", body: "MANAGERQ12 ring list", thread_id: TH.manager, created_at: new Date().toISOString() });

const seen = (role, x) => { const t = JSON.stringify(x ?? null), other = Object.entries(M).filter(([k]) => k !== role).map(([, v]) => v).join("|"), m = t.match(new RegExp("(" + other + ")\\d+|8,?137|INV-7")); return m ? t.slice(Math.max(0, m.index - 80), m.index + 40) : ""; };
const clean = (what, role, x) => { const c = seen(role, x); assert(!c, what + (c ? ": ..." + c : "")); };
for (const role of Object.keys(IDS)) {
  const K = WHO[role], me = M[role], own = (x) => new RegExp(me).test(JSON.stringify(x));
  // 2. Records
  for (const q of ["", "?source=command", "?source=voice", "?source=team", "?source=report", "?conversation_id=" + CONV.owner, "?conversation_id=" + OT, "?query=take"]) { r = await team("/records" + (q ? q + "&limit=50" : "?limit=50"), null, K); assert(r.s === 200, "Records" + q.replace(/[0-9a-f-]{36}/, "...") + " opens for a " + role); clean("...with nobody else's chat or report in it", role, r.j); }
  r = await team("/records?source=command", null, K); assert(own(r.j.records) && r.j.records.length === 2, "...and it has their own chat with Command: the question and the answer (" + r.j.records.length + ")");
  r = await team("/records?source=team", null, K); assert(own(r.j.records), "...and their own chat with the Head of Sales");
  if (role !== "staff") { r = await team("/records?source=voice", null, K); assert(r.j.records.length === 2 && own(r.j.records), "...and their own voice chat"); assert(r.j.records.find((x) => x.role === "user").actor === "Sam " + role, "...under their own name, not the owner's"); }
  r = await team("/records?limit=50", null, K); assert(r.j.records.some((x) => x.id === U("8")) && r.j.records.some((x) => x.id === U("7")), "...and the team's own records are still there: a customer's message and the sales sweep");
  for (const x of DB.studio_command_records.filter((y) => /OWNERQ/.test(y.content))) { const o = await team("/records/" + x.id, null, K); if (o.s !== 404) { assert(false, "The owner's " + x.source + " record \"" + x.content.slice(0, 40) + "\" is Not found to a " + role + " (" + o.s + ")"); break; } }
  const ids = DB.studio_command_records.filter((y) => /OWNERQ/.test(y.content)).map((x) => x.id), st = []; for (const id of ids) st.push((await team("/records/" + id, null, K)).s);
  assert(ids.length >= 14 && st.every((s) => s === 404), "All " + ids.length + " of the owner's saved chat and report records are Not found to a " + role + " by id");
  const mine = DB.studio_command_records.find((y) => y.source === "command" && y.content.includes(me)); r = await team("/records/" + mine.id, null, K); assert(r.s === 200 && own(r.j), "...while their own opens");
  // 3. chats with the heads
  r = await team("/threads", null, K); assert(r.s === 200 && r.j.threads.some((t) => t.id === TH[role]), "A " + role + "'s chats with the heads list their own"); clean("...and nobody else's", role, r.j);
  assert(!r.j.threads.some((t) => [OT, TH.owner].includes(t.id)), "...not the owner's, old or new");
  r = await team("/threads?department=head_of_sales", null, K); assert(r.j.threads.length === 1 && r.j.threads[0].id === TH[role], "...also under one head (" + r.j.threads.length + ")");
  for (const [k, id] of [["the owner's", TH.owner], ["the owner's older", OT], ...Object.keys(IDS).filter((x) => x !== role).map((x) => ["the " + x + "'s", TH[x]])]) assert((await team("/threads/" + id, null, K)).s === 404, "...and " + k + " chat is Not found to them");
  r = await team("/threads/" + TH[role], null, K); assert(r.s === 200 && r.j.messages.length === 2 && own(r.j.messages), "...while their own opens, question and answer (" + (r.j.messages || []).length + ")");
  // 4. the owner's reports
  r = await team("/reports?limit=100", null, K); const list = (r.j.reports || []).map((x) => x.id);
  for (const [k, id] of Object.entries(HIDE)) { const o = await team("/reports/" + id, null, K); assert(!list.includes(id) && o.s === 404, "A " + role + " can't list or open " + k + " (" + o.s + ")"); }
  for (const [k, id] of Object.entries(SHOW)) { const o = await team("/reports/" + id, null, K); assert(list.includes(id) && o.s === 200 && o.j.report.body, "...but still has " + k); }
  clean("...and nothing of anyone else's is in the list", role, r.j); assert(!r.j.reports.some((x) => "body" in x || "thread_id" in x), "...which still carries only titles");
  assert((await team("/reports?kind=briefing", null, K)).j.reports.length === 0, "...and has no briefings");
  if (JOB[role]) { const id = JOB[role].result.report_id; assert(list.includes(id) && (await team("/reports/" + id, null, K)).s === 200, "The answer to a job they gave a head is theirs to read"); }
  assert((await team("/reports/" + JOB.owner.result.report_id, null, K)).s === 404, "...and the answer to the owner's job isn't");
  assert((await team("/reports/" + U("c"), null, K)).s === (role === "manager" ? 200 : 404), role === "manager" ? "A document from their own chat with a head opens for them" : "The manager's document from their own chat isn't a " + role + "'s to open");
  // 5. the home screen
  r = await team("/summary", null, K); assert(r.s === 200 && r.j.latest_briefing === null && r.j.briefing_for === "Tess", "The home screen has no briefing for a " + role + ", and says whose it is"); clean("...nor any title of it", role, r.j);
  // 7. through the AI: their own Command chat's tools, what it is told at the start, and a voice call's start
  if (role !== "staff") {
    for (const [name, args] of [["search_records", { limit: 50 }], ["search_records", { source: "command" }], ["search_records", { source: "report" }], ["read_record", { id: U("1") }], ["read_record", { id: U("4") }], ["get_recent_reports", { limit: 20, include_body: true }], ["read_report", {}], ["read_report", { kind: "briefing" }], ["read_report", { kind: "department", department: "head_of_client_success" }], ["command_status", {}]]) clean("A " + role + "'s " + name + " " + JSON.stringify(args).slice(0, 40) + " has nothing of anyone else's", role, await tool(name, args, K));
    const s = await tool("search_records", { source: "command" }, K); assert(own(s), "...and the AI can look up their own earlier chat with it");
    const g = await tool("read_report", { kind: "department", department: "head_of_client_success" }, K); assert(g.ok && /Everyone is happy/.test(g.text), "...and reads them the newest client report with no money in it");
  }
  ai.length = 0; r = await hit("operator/chat", { message: me + "13 and tomorrow?", session_id: CONV[role] }, K); assert(r.s === 200 && ai.length > 0, "A " + role + " carries on with Command"); clean("...which is told nothing of anyone else's", role, [ai, r.j]);
  if (role === "manager") assert(/MANAGERQ(8|9|10|11)/.test(JSON.stringify(ai)), "...and can see their own earlier chats");
  said.length = 0; r = await raw("operator/voice", { method: "POST", headers: { Authorization: K, "Content-Type": "application/sdp" }, body: "v=0\r\nm=audio 9\r\n" }); assert(r.status === 200 && said.length === 1, "A " + role + " starts a voice call (" + r.status + ")"); clean("...which is told nothing of anyone else's either", role, said);
  DB.team_settings = DB.team_settings.filter((x) => !/voice_live/.test(x.key));
}
// 8. the owner asks something in the manager's chat: the manager keeps their own part of it, and never sees the owner's
r = await team("/chat", { department: "head_of_sales", thread_id: TH.manager, message: "OWNERQ14 how much did they bring in?" }, OWNER); assert(r.j.thread_id === TH.manager, "The owner writes in the manager's chat with the Head of Sales");
r = await team("/threads/" + TH.manager, null, WHO.manager); assert(r.s === 200 && r.j.messages.length === 2 && /MANAGERQ10/.test(JSON.stringify(r.j.messages)), "The manager still has their own question and answer in it"); clean("...and not the owner's", "manager", r.j);
clean("...nor in Records", "manager", (await team("/records?source=team", null, WHO.manager)).j);
assert((await team("/reports/" + U("c"), null, WHO.manager)).s === 404, "...and a document from that chat, which may now be the owner's, is Not found to them");
// 9. a chat that can't be checked shows nothing
const keep = DB.team_messages; DB.team_messages = keep.concat(Array.from({ length: 1000 }, (_, i) => ({ id: "x" + i, thread_id: JOB.manager.result.thread_id, role: "user", content: "more", meta: { by: IDS.manager }, created_at: new Date().toISOString() })));
assert((await team("/reports/" + JOB.manager.result.report_id, null, WHO.manager)).s === 404, "A report from a chat too long to check in full stays private"); DB.team_messages = keep;
// 10. new reports say their kind on their record, so the team's still show in Records
r = await team("/shifts/sales_am/run", {}, OWNER); await runJobs(); r = await team("/records?source=report&limit=50", null, WHO.staff);
assert(r.j.records.filter((x) => /Morning sales sweep/.test(x.content)).length === 2, "A new shift report with no money in it is in the team's Records");
r = await team("/shifts/morning_briefing/run", {}, OWNER); await runJobs(); const BR = (DB.team_reports.filter((x) => x.kind === "briefing").pop() || {}).id; assert(r.s === 200 && BR && BR !== HIDE["the morning briefing"], "The owner's morning briefing is written as before (" + r.s + ")");
const brec = DB.studio_command_records.find((x) => x.source === "report" && x.external_key === BR); assert(brec && (await team("/records/" + brec.id, null, WHO.manager)).s === 404 && (await team("/records/" + brec.id, null, OWNER)).s === 200, "...and its record opens for the owner alone");
// 11. the owner, by key or signed in with a passkey, has everything
for (const [k, K] of [["The owner", OWNER], ["The owner signed in with Face ID", sess(TESS)]]) {
  const got = await Promise.all(["/records?limit=50", "/records?source=command&limit=50", "/threads", "/reports?limit=100", "/summary"].map((p) => team(p, null, K)));
  assert(Object.values(M).every((x) => JSON.stringify(got[1].j).includes(x)), k + " still sees every chat with Command in Records");
  assert([OT, ...Object.values(TH)].every((id) => got[2].j.threads.some((t) => t.id === id)) && (await team("/threads/" + OT, null, K)).s === 200 && (await team("/threads/" + TH.staff, null, K)).s === 200, "...every chat with the heads");
  assert(Object.values({ ...HIDE, ...SHOW }).every((id) => got[3].j.reports.some((x) => x.id === id)), "...every report");
  assert(got[4].j.latest_briefing && got[4].j.latest_briefing.id === BR && !("briefing_for" in got[4].j), "...and the briefing on the home screen");
}
// 12. Studio's own Command, where the briefing and the weekly reviews can also be written on the spot: only by the owner
const users = DB.team_settings.find((x) => x.key === "members"); for (const k of Object.keys(DB)) DB[k] = []; DB.team_settings.push(users);
const studio = (await import(W + "?r48c")).default, envS = { ...env, FLEET_TOKEN: undefined, PUBLIC_ORIGIN: "https://studio.test" };
const st = async (p, b, who) => { waits.length = 0; const x = await studio.fetch(new Request("https://studio.test/api/v1/team" + p, { method: "POST", headers: { Authorization: who, "Content-Type": "application/json" }, body: JSON.stringify(b) }), envS, ctx); await drain(); return { s: x.status, j: await x.json().catch(() => ({})) }; };
for (const role of ["manager", "support"]) for (const [p, b] of [["/run/briefing", {}], ["/run/ceo", {}], ["/run/report", { department: "head_of_sales" }]]) { const c = ai.length; r = await st(p, b, WHO[role]); assert(r.s === 403 && /only Ty can run them/.test(r.j.error || "") && ai.length === c && !DB.team_reports.length, "On Studio's own Command a " + role + " can't run " + p + " to read one: told whose it is, no AI used (" + r.s + ")"); }
r = await st("/run/briefing", {}, OWNER); assert(r.s === 200 && r.j.report && DB.team_reports.length === 1, "...and the owner runs it as before (" + r.s + ")");
// 13. the app's own screens (the shipped page's code, run with stand-in elements)
const SRC = fs.readFileSync(WC, "utf8"), i0 = SRC.indexOf("  VIEWS.reports = async (el) => {"), i1 = SRC.indexOf("    const list = async () => {", i0), code = i0 > 0 && i1 > i0 ? SRC.slice(i0, i1) : "";
const page = async (role) => { const V = {}, el = { innerHTML: "" }, got = {}; try { await new Function("VIEWS", "REP", "DEPTS", "esc", "ic", "sk", "ME", "$", "runBriefing", "runWeekly", "list", code + "\n};\nreturn VIEWS.reports;")(V, { dept: "", kind: "briefing" }, [], String, () => "", () => "", role ? { role } : null, (s, e) => e.innerHTML.includes('id="' + s.slice(1) + '"') ? (got[s] = {}) : null, () => {}, () => {}, () => {})(el); } catch (e) { return "ERR " + e.message; } return el.innerHTML; };
const mp = await page("manager"), op = await page("owner"), kp = await page(null);
assert(!/ERR|Run briefing|Run weekly|>Briefings|>Weekly reports/.test(mp) && /Shift reports/.test(mp), "A manager's Reports screen has no button to write, or filter for, the owner's briefing and weekly reviews");
assert([op, kp].every((x) => /Run briefing/.test(x) && /Run weekly/.test(x) && />Briefings/.test(x)), "...and the owner's has them as before");
assert(/written for ' \+ esc\(S\.briefing_for\)/.test(SRC), "A team member's home screen says the briefing is written for the owner instead of offering to run one");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log([...new Set(errs)].slice(0, 8).join("\n")); process.exit(1); }
process.exit(0);
