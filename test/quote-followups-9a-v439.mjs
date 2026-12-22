// v439 (PREMIUM 9a) Follow up quotes that went quiet. On a client Command (Test Academy, Sydney, Growth) the owner
// switches "Quote follow-ups" on in Settings › Message replies and picks the pipeline stage that means "quote sent"
// (the picker lists their own GoHighLevel pipelines and suggests the "Quote sent" stage). The daily job finds open
// deals in that stage with no update for 2, 5 or 10 days and makes ONE approval card per step: a short check-in in the
// owner's name, under 50 words, that never names or changes the price. It skips anyone who opted out, can't be
// reached or has a booking, deals quiet for under 2 days or over 30, other stages and closed deals; a deal with a card
// waiting, or one already followed up for that step, gets no second card; a deal several steps along gets only the
// latest; a card the owner turned down stops the next steps. Never on autopilot or in Approve all. Approving sends
// exactly that text, unless the quote moved, was updated, or they booked (or GoHighLevel can't be asked). Off, Core
// and Studio's own Command don't run it. Everything mocked in memory. Fails on v438: POST /team/quotes/scan doesn't
// exist and no follow-up cards are made.
import { readFileSync } from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, T0 = Date.now();
const iso = (ms) => new Date(ms).toISOString();
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|like|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const PIPES = [{ id: "pipe-jobs", name: "Jobs", stages: [{ id: "st-new", name: "New enquiry", position: 0 }, { id: "st-quote", name: "Quote sent", position: 1 }, { id: "st-won", name: "Won", position: 2 }] }];
const opp = (id, cid, name, quietDays, extra = {}) => ({ id, name, contactId: cid, pipelineId: "pipe-jobs", pipelineStageId: "st-quote", status: "open", monetaryValue: 1850, createdAt: iso(T0 - 40 * D), updatedAt: iso(T0 - quietDays * D), lastStageChangeAt: iso(T0 - quietDays * D - H), ...extra });
const OPPS = [
  opp("o1", "ct1", "Bathroom regrout $1,850", 3), // step 1, the name has a price, so it isn't used
  opp("o2", "ct2", "Shower reseal", 6), // step 2
  opp("o3", "ct3", "Leaking shower", 12), // steps 1-3 reached: only step 3
  opp("o4", "ct4", "Tile repair", 1), // too soon
  opp("o5", "ct5", "Grout clean", 4), // asked not to be contacted
  opp("o6", "ct6", "Balcony leak", 3), // has a booking made since
  opp("o7", "ct7", "Old quote", 40), // too old
  opp("o8", "ct8", "Wet area", 3, { pipelineStageId: "st-new" }), // another stage
  opp("o9", "ct9", "Laundry reseal", 3, { status: "won" }), // closed
  opp("o10", "ct10", "Ensuite reseal", 3) // email only
];
const NAMES = ["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ivy", "Jo"];
const CONTACTS = {};
NAMES.forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000001" + String(i).padStart(2, "0"), tags: [] }; });
CONTACTS.ct5.dnd = true;
CONTACTS.ct10 = { id: "ct10", firstName: "Jo", lastName: "Lane", email: "jo@example.com", tags: [] };
const APPTS = { ct6: [{ id: "a6", appointmentStatus: "confirmed", startTime: iso(T0 + 4 * D), dateAdded: iso(T0 - D) }] };
const tg = [], sent = [];
let DOWN = false;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/opportunities/pipelines") return Response.json({ pipelines: PIPES });
    if (url.pathname === "/opportunities/search") { if (DOWN) return new Response("{\"message\":\"boom\"}", { status: 500 }); const pid = url.searchParams.get("pipeline_id"); return Response.json({ opportunities: OPPS.filter((o) => !pid || o.pipelineId === pid), meta: { total: OPPS.length } }); }
    const om = url.pathname.match(/^\/opportunities\/(o\d+)$/); if (om && m === "GET") { if (DOWN) return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json({ opportunity: OPPS.find((o) => o.id === om[1]) }); }
    const am = url.pathname.match(/^\/contacts\/(ct\d+)\/appointments$/); if (am) { if (DOWN) return new Response("{\"message\":\"boom\"}", { status: 500 }); return Response.json({ events: APPTS[am[1]] || [] }); }
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?qf9a")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const inbox = () => (DB.team_settings.find((x) => x.key === "inbox") || {}).value || {};

let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const cards = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "quote" && a.params.source === "quote_followups");
const card = (oid, step) => cards().find((a) => a.params.opportunity_id === oid && (step == null || a.params.step === step));
const words = (t) => String(t || "").split(/\s+/).filter(Boolean).length;

// 1. Off until the owner switches it on and picks the stage
r = await call(acad, env, "/quotes/scan", {});
assert(r.s === 200 && r.j && /switched off/.test(String(r.j.skipped || "")) && !cards().length, "quote follow-ups are off until the owner switches them on (" + JSON.stringify(r.j) + ")");
r = await call(acad, env, "/quotes/stages");
assert(r.s === 200 && r.j && r.j.ok && r.j.pipelines.length === 1 && r.j.pipelines[0].stages.map((s) => s.name).join(",") === "New enquiry,Quote sent,Won" && r.j.suggested === "pipe-jobs:st-quote", "the Settings picker lists the client's own pipeline stages and suggests \"Quote sent\" (" + JSON.stringify(r.j).slice(0, 200) + ")");
r = await call(acad, env, "/settings", { inbox: { quotes: "on" } });
assert(r.s >= 400 && inbox().quotes !== "on", "switching it on without a stage is refused (" + r.s + " " + JSON.stringify(r.j).slice(0, 120) + ")");
r = await call(acad, env, "/settings", { inbox: { quotes: "on", quote_stage: "pipe-jobs:st-quote" } });
assert(r.s === 200 && inbox().quotes === "on" && inbox().quote_pipeline === "pipe-jobs" && inbox().quote_stage === "st-quote" && inbox().sms_live === true, "the owner switches quote follow-ups on with the \"Quote sent\" stage, and the other message settings are kept (" + JSON.stringify(inbox()) + ")");
r = await call(acad, env, "/quotes");
const quiet = ((r.j && r.j.quiet) || []).map((x) => x.opportunity_id);
assert(r.j && r.j.ok && r.j.stage === "Quote sent" && quiet.join(",") === "o3,o2,o5,o1,o10,o6", "the quiet quotes list has open deals in that stage quiet 2 to 30 days, longest first (" + quiet.join(",") + ")");

// 2. The daily job: one card per deal, for its step
const tgBefore = tg.length;
r = await call(acad, env, "/quotes/scan", {});
assert(r.s === 200 && r.j && r.j.ok && r.j.queued === 4, "the job makes 4 follow-up cards (" + r.s + " " + JSON.stringify(r.j).slice(0, 240) + ")");
const which = cards().map((a) => a.params.opportunity_id + ":" + a.params.step).sort().join(",");
assert(which === "o10:1,o1:1,o2:2,o3:3", "3 days quiet gets check-in 1, 6 days check-in 2, 12 days only check-in 3 (" + which + ")");
assert(!card("o4") && !card("o7"), "a quote quiet for under 2 days, or over 30, gets no card");
assert(!card("o5"), "someone who asked not to be contacted gets no card");
assert(!card("o6"), "someone with a booking made since the quote gets no card");
assert(!card("o8") && !card("o9"), "a deal in another stage, or already won, gets no card");
const ava = card("o1");
assert(ava && ava.status === "pending" && ava.params.channel === "sms" && ava.params.send_type === "SMS" && ava.params.contact_id === "ct1", "Ava's card is a text waiting for the owner's approval");
assert(ava && /^Hi Ava,/.test(ava.params.message) && /Tess from Test Academy/.test(ava.params.message) && /the quote we sent you/.test(ava.params.message) && /came through/.test(ava.params.message), "check-in 1 is in the owner's name and asks if the quote came through (" + (ava && ava.params.message) + ")");
assert(cards().every((a) => !/\$|1,?850|\bprice|\bcost|discount/i.test(a.params.message + " " + (a.params.subject || ""))), "no follow-up names or changes the price (the deal's \"$1,850\" name isn't used)");
assert(cards().every((a) => words(a.params.message) < 50), "every follow-up is under 50 words (" + cards().map((a) => words(a.params.message)).join(", ") + ")");
const ben = card("o2"), cleo = card("o3"), jo = card("o10");
assert(ben && /quote for shower reseal/.test(ben.params.message) && /go ahead/.test(ben.params.message), "check-in 2 names the job and asks if they'd like to go ahead (" + (ben && ben.params.message) + ")");
assert(cleo && /last check-in/i.test(cleo.params.message) && /No pressure/.test(cleo.params.message), "check-in 3 is a gentle last check-in (" + (cleo && cleo.params.message) + ")");
assert(jo && jo.params.channel === "email" && jo.params.send_type === "Email" && /^Your quote for ensuite reseal$/.test(jo.params.subject), "someone with only an email gets an email with a plain subject (" + JSON.stringify(jo && { c: jo.params.channel, s: jo.params.subject }) + ")");
assert(ava && /Ava Lane/.test(ava.title) && /3 days quiet/.test(ava.title) && /\u201cQuote sent\u201d for 3 days/.test(ava.reason) && /check-in 1 of 3/.test(ava.reason) && /doesn't mention or change the price/.test(ava.reason) && /Nothing is sent until you approve it/.test(ava.reason), "the card says who, how long it's been quiet, which check-in it is, and that nothing goes without approval (" + (ava && ava.reason) + ")");
assert(!cards().some((a) => /Studio|\bTy\b|Brazel/.test(a.params.message + " " + a.reason + " " + a.title)), "no Studio words on the cards");
const bh = +new Date().toLocaleString("en-AU", { hour: "numeric", hour12: false, timeZone: "Australia/Brisbane" });
if (bh >= 21 || bh < 7) assert(tg.length === tgBefore, "Telegram's quiet hours (9pm to 7am) hold the ask; the cards wait in Approvals");
else assert(tg.length > tgBefore && tg.some((t) => String(t.chat_id) === "7" && /Quote follow-up: Ava Lane/.test(String(t.text || ""))), "the owner is asked on their own Telegram");
assert(!sent.length, "nothing is sent before the owner approves");

// 3. No second card while one waits, even with the memory wiped
r = await call(acad, env, "/quotes/scan", {});
assert(r.j && r.j.ok && r.j.queued === 0 && cards().length === 4, "running it again makes no second card while one is waiting (" + JSON.stringify(r.j).slice(0, 160) + ")");
const st = DB.team_settings.find((x) => x.key === "quote_followups"); if (st) st.value = {};
r = await call(acad, env, "/quotes/scan", {});
assert(cards().length === 4, "with its memory wiped, the waiting cards themselves stop a second card (" + cards().length + ")");

// 4. Never on autopilot, never in Approve all
const code = readFileSync(WC, "utf8");
const grab = (re) => { const m = code.match(re); return m ? m[0] : ""; };
const apSrc = [/var AP_TYPES = [^\n]*/, /var AP_COLD = [^\n]*/, /var AP_NEVER_BULK = [^\n]*/, /function apNeverBulk\(a\) \{[^\n]*/, /function apEligible\(a\) \{[^\n]*/].map(grab).join("\n");
const ap = new Function(apSrc + "\nreturn { apNeverBulk, apEligible };")();
assert(ava && ap.apNeverBulk(ava) && !ap.apEligible(ava), "a quote follow-up is never approved in bulk and never sent on autopilot");
assert(/\["Quote follow-ups", inst\.custom && typeof quoteScan === "function"/.test(code) && /now\.hour < 9 \|\| s\.last_scan_day === day/.test(code), "it runs by itself once a day, from 9am on the client's clock");
assert(/data-v439-quotes/.test(code) && /id="ib_qstage"/.test(code) && /\/quotes\/stages/.test(code), "Settings › Message replies has the Quote follow-ups switch and the stage picker");

// 5. Approving sends exactly that text; then the next step comes, once
r = await call(acad, env, "/actions/" + ava.id + "/approve", {});
assert(r.s === 200 && sent.length === 1 && sent[0].contactId === "ct1" && sent[0].type === "SMS" && sent[0].message === ava.params.message, "approving Ava's card sends exactly that text to Ava (" + r.s + " " + JSON.stringify(r.j).slice(0, 140) + ")");
r = await call(acad, env, "/actions/" + ben.id + "/reject", { note: "I'll call him" });
assert(r.s === 200 && card("o2").status === "rejected", "the owner turns Ben's down");
r = await call(acad, env, "/quotes/scan", {});
assert(r.j && r.j.ok && r.j.queued === 0 && cards().length === 4, "a check-in already sent isn't drafted again, and a turned-down deal gets nothing more (" + JSON.stringify(r.j).slice(0, 200) + ")");
const realNow = Date.now; Date.now = () => realNow() + 3 * D;
r = await call(acad, env, "/quotes/scan", {});
const later = cards().map((a) => a.params.opportunity_id + ":" + a.params.step).sort().join(",");
assert(r.j && r.j.ok && card("o1", 2) && !card("o2", 3) && card("o4", 1) && cards().length === 6, "three days on, Ava's quote (6 days quiet) gets check-in 2, Dev's (4 days) its first, and turned-down Ben's gets no check-in 3 (" + later + ")");
Date.now = realNow;

// 6. Nothing goes if the quote moved on, was updated, they booked, or GoHighLevel can't be asked
let before = sent.length;
OPPS.find((o) => o.id === "o3").pipelineStageId = "st-won";
r = await call(acad, env, "/actions/" + cleo.id + "/approve", {});
assert(sent.length === before && /moved to another stage/.test(JSON.stringify(r.j || {})), "a quote moved to another stage gets nothing, and the owner is told why (" + JSON.stringify(r.j).slice(0, 140) + ")");
OPPS.find((o) => o.id === "o10").updatedAt = iso(T0 - H);
r = await call(acad, env, "/actions/" + jo.id + "/approve", {});
assert(sent.length === before && /updated since/.test(JSON.stringify(r.j || {})), "a quote updated since gets nothing (" + JSON.stringify(r.j).slice(0, 140) + ")");
APPTS.ct1 = [{ id: "a1", appointmentStatus: "confirmed", startTime: iso(T0 + 5 * D), dateAdded: iso(T0) }];
r = await call(acad, env, "/actions/" + card("o1", 2).id + "/approve", {});
assert(sent.length === before && /booked since/.test(JSON.stringify(r.j || {})), "someone who has booked since gets nothing (" + JSON.stringify(r.j).slice(0, 140) + ")");
delete APPTS.ct1;
DOWN = true;
r = await call(acad, env, "/actions/" + card("o4", 1).id + "/approve", {});
assert(sent.length === before && /Couldn't check/.test(JSON.stringify(r.j || {})), "if GoHighLevel can't be asked, nothing is sent (" + JSON.stringify(r.j).slice(0, 140) + ")");

// 7. If the deals can't be read, no cards are made
DB.team_actions = DB.team_actions.filter((a) => !(a.params && a.params.kind === "quote"));
DB.team_settings = DB.team_settings.filter((x) => x.key !== "quote_followups");
r = await call(acad, env, "/quotes/scan", {});
assert(r.j && r.j.error && !cards().length, "if the deals can't be read, no follow-up cards are made (" + JSON.stringify(r.j).slice(0, 160) + ")");
DOWN = false;

// 8. Off, Core and Studio's own Command don't run it
r = await call(acad, env, "/settings", { inbox: { quotes: "off" } });
r = await call(acad, env, "/quotes/scan", {});
assert(r.j && /switched off/.test(String(r.j.skipped || "")) && !cards().length, "switched off, no follow-up cards (" + JSON.stringify(r.j) + ")");
await call(acad, env, "/settings", { inbox: { quotes: "on" } });
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
r = await call(acad, env, "/quotes/scan", {});
assert(r.j && /Growth/.test(String(r.j.skipped || "")) && !cards().length, "a Core client gets no follow-up cards (" + JSON.stringify(r.j) + ")");
const studio = (await import(W + "?qf9a-studio")).default;
const envS = { ...env, PUBLIC_ORIGIN: "https://studioflowandsystems.app", FLEET_TOKEN: undefined, SUPABASE_URL: "https://sb-acad.test" };
DB.team_settings = DB.team_settings.filter((x) => !/^instance|plan/.test(x.key));
r = await call(studio, envS, "/quotes/scan", {});
assert(r.j && /Studio's own Command/.test(String(r.j.skipped || "")) && !cards().length, "Studio's own Command makes no quote follow-up cards (" + JSON.stringify(r.j) + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 5).join("\n")); process.exit(1); }
