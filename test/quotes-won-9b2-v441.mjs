// v441 (PREMIUM 9b2) "Quotes won after follow-up" in the value report. Test Academy (a real client build,
// worker-client.mjs, Growth plan, Sydney time).
// - GET /value counts the month's quotes that had a check-in go (approved quote follow-up cards: Ava, Ben, Cleo (two
//   check-ins, counted once) and Eli in December; Hal's waiting card, Ivy's turned-down one and a next-visit nudge
//   don't count) and how many quotes GoHighLevel shows won that month after a check-in went (Ava and Cleo, plus Dev,
//   followed up in November and won in December; Ben's is still open, Eli's was lost, Hal and Ivy were won but no
//   check-in went). November: Dev and Gus followed up, Gus won in November.
// - The report on the 1st (Telegram, the saved report, Tess's email) says "4 quotes followed up, 3 won after a
//   follow-up". When the follow-up cards can't be read the report waits; when GoHighLevel can't be asked the line
//   leaves the won number out instead of saying 0. Core has none. The Value screen shows it.
// Reading Value changes nothing in GoHighLevel, drafts nothing, sends nothing and asks no AI. No Studio words.
// Everything mocked in memory. Fails on v440: Value has no quotes-won count and the report has no line.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve", quotes: "on", quote_pipeline: "pipe-jobs", quote_stage: "st-quote" } }], team_actions: [], team_usage: [], studio_command_records: [] };
let seq = 0, FAIL_CARDS = false, FAIL_OPPS = false;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|lt|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
// what GoHighLevel shows for each deal now (read when the month is counted)
const deal = (id, status, changed) => ({ id, name: "Bathroom job", contactId: "ct-" + id, pipelineId: "pipe-jobs", pipelineStageId: "st-quote", status, updatedAt: changed, lastStatusChangeAt: changed, monetaryValue: 1850 });
const OPPS = {
  oA: deal("oA", "won", "2026-12-10T01:00:00Z"),
  oB: deal("oB", "open", "2026-12-05T01:00:00Z"),
  oC: deal("oC", "won", "2026-12-08T01:00:00Z"),
  oD: deal("oD", "won", "2026-12-04T01:00:00Z"),
  oE: deal("oE", "lost", "2026-12-11T01:00:00Z"),
  oG: deal("oG", "won", "2026-11-15T01:00:00Z"),
  oH: deal("oH", "won", "2026-12-12T01:00:00Z"),
  oI: deal("oI", "won", "2026-12-13T01:00:00Z")
};
const tg = [], sent = [], oppReads = [], ais = [], ghlWrites = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET" && FAIL_CARDS && path === "team_actions" && /params->>kind=eq\.quote/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) {
    const url = new URL(u);
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "own1" } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const om = url.pathname.match(/^\/opportunities\/(o[A-Z])$/); if (om && m === "GET") { oppReads.push(om[1]); if (FAIL_OPPS) return new Response("down", { status: 503 }); return Response.json({ opportunity: OPPS[om[1]] }); }
    if (/^\/opportunities\//.test(url.pathname) && m !== "GET" && !/search/.test(url.pathname)) { ghlWrites.push(u); return Response.json({}); }
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    const cm = url.pathname.match(/^\/contacts\/([\w-]+)$/); if (cm && m === "GET") return Response.json({ contact: { id: cm[1], firstName: "X", tags: [] } });
    if (m !== "GET" && !u.includes("/search")) sent.push({ url: u, body });
    return Response.json({ contacts: [], conversations: [], messages: [], events: [], pipelines: [], opportunities: [] });
  }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) { ais.push(1); return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?quotes9b2")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Bathroom and shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. GET /value: the month's quotes followed up, and how many were won after a check-in went
const qf = (id, oid, name, status, at, step = 1) => ({ id, type: "ghl_followup", status, created_at: at, ...(status === "done" || status === "rejected" ? { decided_at: at } : {}), title: "Quote follow-up: " + name, params: { kind: "quote", source: "quote_followups", opportunity_id: oid, pipeline_id: "pipe-jobs", stage_id: "st-quote", step, contact_id: "ct-" + oid, contact_name: name, quiet_since: "2026-11-25T00:00:00Z", drafted_at: at, channel: "sms", send_type: "SMS", message: "Hi " + name + ", just checking the quote we sent you came through okay." } });
DB.team_actions.push(
  qf("ava", "oA", "Ava", "done", "2026-12-03T23:00:00Z"),
  qf("ben", "oB", "Ben", "done", "2026-12-05T23:00:00Z"),
  qf("cleo1", "oC", "Cleo", "done", "2026-12-02T23:00:00Z", 1),
  qf("cleo2", "oC", "Cleo", "done", "2026-12-06T23:00:00Z", 2),
  qf("dev", "oD", "Dev", "done", "2026-11-20T23:00:00Z"),
  qf("eli", "oE", "Eli", "done", "2026-12-07T23:00:00Z"),
  qf("gus", "oG", "Gus", "done", "2026-11-01T23:00:00Z"),
  qf("hal", "oH", "Hal", "pending", "2026-12-09T23:00:00Z"),
  qf("ivy", "oI", "Ivy", "rejected", "2026-12-09T23:01:00Z"),
  { id: "due-other", type: "ghl_followup", status: "done", created_at: "2026-12-08T01:00:00Z", decided_at: "2026-12-08T01:00:00Z", params: { kind: "due", source: "due_visits", contact_id: "ctO", contact_name: "Ola", opportunity_id: "oH", channel: "sms", send_type: "SMS", message: "Hi Ola!" } }
);
const cards0 = DB.team_actions.length, sent0 = sent.length, ais0 = ais.length;
r = await call("/value");
const v = r.j && r.j.quotes_won;
assert(r.s === 200 && v && v.followed === 4, "GET /value counts December's 4 quotes followed up: Ava, Ben, Cleo (two check-ins, once) and Eli (Hal's waiting and Ivy's turned-down cards and a next-visit nudge don't count) (" + JSON.stringify(v) + ")");
assert(v && v.won === 3, "...and 3 won after a follow-up: Ava, Cleo and Dev (followed up in November, won in December); Ben's is open, Eli's lost, Hal and Ivy won with no check-in sent (" + (v && v.won) + ")");
assert(oppReads.includes("oA") && oppReads.includes("oD") && !oppReads.includes("oH") && !oppReads.includes("oI"), "GoHighLevel is asked about each followed-up deal, not the ones whose check-in never went");
assert(DB.team_actions.length === cards0 && sent.length === sent0 && ais.length === ais0 && !ghlWrites.length, "Reading Value changes nothing in GoHighLevel, drafts nothing, sends nothing and asks the AI nothing");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.quotes_won && r.j.quotes_won.followed === 2 && r.j.quotes_won.won === 1, "November: Dev and Gus followed up, Gus won in November (Dev's win counts in December) (" + JSON.stringify(r.j && r.j.quotes_won) + ")");
FAIL_OPPS = true;
r = await call("/value");
assert(r.j && r.j.quotes_won && r.j.quotes_won.followed === 4 && r.j.quotes_won.won === null, "When GoHighLevel can't be asked, the won number is unknown, not 0 (" + JSON.stringify(r.j && r.j.quotes_won) + ")");
FAIL_OPPS = false;

// 2. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await call("/value/report", {});
assert(r.s === 200 && r.j && r.j.ok && !r.j.empty, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 120) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(/4 quotes followed up, 3 won after a follow-up/.test(rep), "The Telegram report says 4 quotes followed up, 3 won after a follow-up");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && /4 quotes followed up, 3 won after a follow-up/.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /4 quotes followed up, 3 won after a follow-up/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");
assert(!ghlWrites.length, "The report changes nothing in GoHighLevel");

// 3. The follow-up cards can't be read: the report waits rather than go without them
FAIL_CARDS = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await call("/value/report", {});
assert(!tg.slice(t1).some((t) => /What Command did for you/.test(t)), "With the quote follow-up cards unreadable, no report goes out (it tries again next hour)");
assert(!((DB.team_settings.find((x) => x.key === "value_ledger") || {}).value || {}).sent, "...and December isn't marked as sent");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.quotes_won_error === true && r.j.quotes_won == null && r.j.partial !== true, "Value still opens and says the quote follow-ups couldn't be read");
FAIL_CARDS = false;
r = await call("/value/report", {});
assert(tg.slice(t1).some((t) => /What Command did for you in December 2026/.test(t) && /4 quotes followed up, 3 won/.test(t)), "Once they can be read the report goes, with the line");

// 4. Core: no quotes-won count
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.quotes_won == null && !r.j.quotes_won_error, "On Core, Value has no quotes-won count (" + JSON.stringify(r.j && r.j.quotes_won) + ")");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 5. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), env, ctx)).text();
const a = js.indexOf("// v441 value quotes start"), b = js.indexOf("// v441 value quotes end");
assert(a > 0 && b > a && js.includes("+ v441quotes(d)") && js.indexOf("+ v441quotes(d)") > js.indexOf("+ v433due(d)"), "A client's app ships the quotes-won section on Value, under the next-visit nudges");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v441quotes;")(esc)(d);
let T = tile({ quotes_won: { followed: 4, won: 3 } });
assert(/QUOTES WON AFTER FOLLOW-UP/.test(T) && /4 quotes followed up/.test(T) && /3 won after a follow-up\./.test(T), "Value shows 4 quotes followed up, 3 won after a follow-up");
T = tile({ quotes_won: { followed: 1, won: 0 } });
assert(/1 quote followed up/.test(T) && /0 won after a follow-up/.test(T), "One quote reads as one quote");
T = tile({ quotes_won: { followed: 0, won: 1 } });
assert(/1 quote won after a follow-up/.test(T), "A quote followed up last month and won this month still shows");
T = tile({ quotes_won: { followed: 2, won: null } });
assert(/Couldn\u2019t check how many were won/.test(T), "An unknown won number says so instead of 0");
assert(/Couldn\u2019t read this month\u2019s quote follow-ups/.test(tile({ quotes_won: null, quotes_won_error: true })), "Unreadable follow-ups say so on Value");
assert(tile({ quotes_won: { followed: 0, won: 0 } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when none went (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

console.log("quotes won 9b2: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
if (bad) console.log(errs.slice(0, 5).join("\n"));
process.exit(bad ? 1 : 0);
