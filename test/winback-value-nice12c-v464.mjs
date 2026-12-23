// v464 (NICE 12c) "Won back" in the value report. Test Academy (a real client build, worker-client.mjs, Growth plan,
// Sydney time).
// - GET /value counts December's win-back messages sent (Ava, Ben and Cal from the 7 Dec list; Dee was left out as
//   do-not-contact, Eve isn't sent yet, Zoe had booked before her turn) and the past customers won back in December
//   (Mia, messaged in November and booked again on 3 Dec, plus Ava and Cal), with their names; November: Mia and Noah
//   messaged, nobody won back yet. The sends count in "What Command did" as staff time.
// - The report on the 1st (Telegram, the saved report, Tess's email) says "3 past customers sent a win-back message,
//   3 won back (booked again)". When the win-back record can't be read the report waits. Core has none.
//   The Value screen shows a Won back section under Fixed it.
// Reading Value changes nothing in the win-back record or GoHighLevel, sends nothing and asks no AI. No Studio words.
// Everything mocked in memory. Fails on v463: Value has no won-back count and the report has no line.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.parse("2026-12-18T02:00:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve", quotes: "on", quote_pipeline: "pipe-jobs", quote_stage: "st-quote" } }], team_actions: [], team_usage: [], studio_command_records: [] };
let seq = 0, FAIL_WB = false;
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
    if (m === "GET" && FAIL_WB && path === "team_settings" && /key=eq\.winback(&|$)/.test(qq)) return new Response("down", { status: 503 });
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
const acad = (await import(WC + "?winback12c")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", ALERT_EMAIL: "tess@testacademy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Dance classes for kids in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. GET /value: the month's win-back messages and who was won back
const q = (id, name, done, at, won) => ({ id, name, first: name, channel: "email", tries: 0, ...(done ? { done } : {}), ...(at ? { at } : {}), ...(won ? { won } : {}) });
const WB = { sent: { cMia: "2026-11-28T00:00:00Z", cNoah: "2026-11-29T00:00:00Z", cAva: "2026-12-08T00:00:00Z", cBen: "2026-12-08T01:00:00Z", cCal: "2026-12-09T00:00:00Z" }, campaigns: [
  { id: "wbA", action_id: "actA", created: "2026-11-24T00:00:00Z", approved: "2026-11-25T00:00:00Z", status: "sent", total: 3, sent: 2, won: 1, people: [], queue: [q("cMia", "Mia Lane", "sent", "2026-11-28T00:00:00Z", "2026-12-03T00:00:00Z"), q("cNoah", "Noah Park", "sent", "2026-11-29T00:00:00Z"), q("cZoe", "Zoe Ray", "booked")] },
  { id: "wbB", action_id: "actB", created: "2026-12-06T23:00:00Z", approved: "2026-12-07T00:00:00Z", status: "sending", total: 5, sent: 3, won: 2, people: [], queue: [q("cAva", "Ava Stone", "sent", "2026-12-08T00:00:00Z", "2026-12-10T00:00:00Z"), q("cBen", "Ben Hart", "sent", "2026-12-08T01:00:00Z"), q("cCal", "Cal Moss", "sent", "2026-12-09T00:00:00Z", "2026-12-12T00:00:00Z"), q("cDee", "Dee Fox", "do not contact"), q("cEve", "Eve Gold")] },
  { id: "wbC", action_id: "actC", created: "2026-12-14T23:00:00Z", status: "waiting", total: 4, sent: 0, won: 0, people: [{ id: "cFay", name: "Fay" }] }
] };
DB.team_settings.push({ key: "winback", value: JSON.parse(JSON.stringify(WB)) });
const wb0 = JSON.stringify(DB.team_settings.find((x) => x.key === "winback").value);
const cards0 = DB.team_actions.length, sent0 = sent.length, ais0 = ais.length;
r = await call("/value");
const v = r.j && r.j.won_back;
assert(r.s === 200 && v && v.sent === 3, "GET /value counts December's 3 win-back messages sent: Ava, Ben and Cal (Dee left out, Eve not sent yet, Zoe had booked, November's don't count) (" + JSON.stringify(v) + ")");
assert(v && v.won === 3, "...and 3 past customers won back in December: Mia (messaged in November), Ava and Cal (" + (v && v.won) + ")");
assert(v && Array.isArray(v.names) && ["Mia Lane", "Ava Stone", "Cal Moss"].every((x) => v.names.includes(x)) && !v.names.includes("Ben Hart") && !v.names.includes("Noah Park"), "...with their names, not the people who haven't booked again (" + JSON.stringify(v && v.names) + ")");
const line = (r.j && r.j.lines || []).find((l) => l.key === "winback");
assert(line && line.count === 3 && line.minutes === 12 && /win-back message/.test(line.label), "The 3 sends count in What Command did as staff time (" + JSON.stringify(line) + ")");
assert(JSON.stringify(DB.team_settings.find((x) => x.key === "winback").value) === wb0 && DB.team_actions.length === cards0 && sent.length === sent0 && ais.length === ais0 && !ghlWrites.length, "Reading Value changes nothing in the win-back record or GoHighLevel, sends nothing and asks the AI nothing");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.won_back && r.j.won_back.sent === 2 && r.j.won_back.won === 0, "November: Mia and Noah messaged, nobody won back yet (Mia's booking counts in December) (" + JSON.stringify(r.j && r.j.won_back) + ")");

// 2. The value report on the 1st
NOW = Z("2026-12-31T22:00:00Z"); // 9am 1 Jan Sydney
const t0 = tg.length, s0 = sent.length;
r = await call("/value/report", {});
assert(r.s === 200 && r.j && r.j.ok && !r.j.empty, "December's value report goes out (" + JSON.stringify(r.j).slice(0, 120) + ")");
const rep = tg.slice(t0).find((t) => /What Command did for you in December 2026/.test(t)) || "";
assert(/Won back: 3 past customers sent a win-back message, 3 won back \(booked again\)/.test(rep), "The Telegram report says 3 past customers sent a win-back message, 3 won back");
assert(/Past customers sent a win-back message: 3/.test(rep), "...and lists the sends in the work done");
const saved = (DB.team_reports || []).filter((x) => x.subkind === "value_report").pop();
assert(saved && /3 past customers sent a win-back message, 3 won back/.test(saved.body), "...and so does the report saved in Reports");
const mail = sent.slice(s0).find((x) => x && /What Command did for Test Academy/.test(x.subject || ""));
const html = mail ? String(mail.html || mail.message || "") : "";
assert(mail && /3 past customers sent a win-back message, 3 won back/.test(html), "Tess's monthly email has the line too (" + (mail ? "sent" : "no email") + ")");
assert(!/Studio Flow|\bTy\b/.test(rep + html), "No Studio words in the report or the email");
assert(!ghlWrites.length && sent.slice(s0).every((x) => x === mail || !/win-back|It's been a while/i.test(JSON.stringify(x))), "The report changes nothing in GoHighLevel and sends no win-back message");

// 3. The win-back record can't be read: the report waits rather than go without it
FAIL_WB = true;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "value_ledger");
const t1 = tg.length;
r = await call("/value/report", {});
assert(!tg.slice(t1).some((t) => /What Command did for you/.test(t)), "With the win-back record unreadable, no report goes out (it tries again next hour)");
assert(!((DB.team_settings.find((x) => x.key === "value_ledger") || {}).value || {}).sent, "...and December isn't marked as sent");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.won_back_error === true && r.j.won_back == null && r.j.partial !== true, "Value still opens and says the win-back messages couldn't be read");
FAIL_WB = false;
r = await call("/value/report", {});
assert(tg.slice(t1).some((t) => /What Command did for you in December 2026/.test(t) && /3 won back/.test(t)), "Once it can be read the report goes, with the line");

// 4. Core: no won-back count
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call("/value?month=last");
assert(r.s === 200 && r.j && r.j.won_back == null && !r.j.won_back_error && !(r.j.lines || []).some((l) => l.key === "winback"), "On Core, Value has no won-back count (" + JSON.stringify(r.j && r.j.won_back) + ")");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 5. The Value screen
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), env, ctx)).text();
const a = js.indexOf("// v464 value winback start"), b = js.indexOf("// v464 value winback end");
assert(a > 0 && b > a && js.includes("+ v464winback(d)") && js.indexOf("+ v464winback(d)") > js.indexOf("+ v446fixed(d)"), "A client's app ships the Won back section on Value, under Fixed it");
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const tile = (d) => new Function("esc", js.slice(a, b) + "\nreturn v464winback;")(esc)(d);
let T = tile({ won_back: { sent: 3, won: 3, names: ["Mia Lane", "Ava Stone", "Cal Moss"] } });
assert(/WON BACK/.test(T) && /3 past customers won back/.test(T) && /3 past customers sent a win-back message this month\./.test(T) && /Mia Lane, Ava Stone, Cal Moss have booked again\./.test(T), "Value shows 3 past customers won back, 3 messaged, and who booked again");
T = tile({ won_back: { sent: 1, won: 0, names: [] } });
assert(/1 past customer sent a win-back message/.test(T) && !/won back</.test(T), "One message and nobody back yet reads as one past customer messaged");
T = tile({ won_back: { sent: 0, won: 1, names: ["Mia Lane"] } });
assert(/1 past customer won back/.test(T) && /Messaged last month, booked again this month\./.test(T) && /Mia Lane has booked again/.test(T), "Someone messaged last month and back this month still shows");
T = tile({ won_back: { sent: 12, won: 12, names: ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"] } });
assert(/and 2 more have booked again/.test(T), "More than ten won back names ten and counts the rest");
T = tile({ won_back: { sent: 1, won: 1, names: ["<b>Mia</b>"] } });
assert(!/<b>Mia/.test(T), "Names are escaped");
assert(/Couldn\u2019t read this month\u2019s win-back messages/.test(tile({ won_back: null, won_back_error: true })), "An unreadable win-back record says so on Value");
assert(tile({ won_back: { sent: 0, won: 0, names: [] } }) === "" && tile({}) === "" && tile(null) === "", "Nothing on Value when none went (or on an older server)");
assert(!/Studio Flow|\bTy\b/.test(js.slice(a, b)), "No Studio words in the section");

console.log("won back 12c: " + n + " passed" + (bad ? ", " + bad + " failed" : ""));
if (bad) console.log(errs.slice(0, 5).join("\n"));
process.exit(bad ? 1 : 0);
