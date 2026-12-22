// v440 (PREMIUM 9b1) Someone answers a quote check-in. On a client Command (Test Academy, Sydney, Growth) the quote
// follow-ups from 9a went to Ava, Ben and Cleo. A yes ("Yes please, go ahead!") alerts the owner on Telegram straight
// away, any hour, with ONE approval card to mark the deal Won in GoHighLevel, a link to the contact in GoHighLevel and
// the next step (book the job); nothing changes until they approve, and approving only marks it Won while the deal is
// still open. A question alerts them straight away too, once per quote. The same message arriving twice alerts once.
// Any answer stops further check-ins for that quote, and a check-in card already waiting can't be sent after they've
// answered. The inbox still drafts its usual reply. A yes from someone whose check-in never went is an ordinary
// message. Never on autopilot or in Approve all; Core gets none of it. Everything mocked in memory.
// Fails on v439: a reply to a quote check-in only gets the usual reply draft, no "mark it won" card or alert, and the
// next check-in still comes.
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
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const PIPES = [{ id: "pipe-jobs", name: "Jobs", stages: [{ id: "st-new", name: "New enquiry", position: 0 }, { id: "st-quote", name: "Quote sent", position: 1 }, { id: "st-won", name: "Won", position: 2 }] }];
const opp = (id, cid, name, quietDays) => ({ id, name, contactId: cid, pipelineId: "pipe-jobs", pipelineStageId: "st-quote", status: "open", monetaryValue: 1850, createdAt: iso(T0 - 40 * D), updatedAt: iso(T0 - quietDays * D), lastStageChangeAt: iso(T0 - quietDays * D - H) });
const OPPS = [opp("o1", "ct1", "Bathroom regrout", 3), opp("o2", "ct2", "Shower reseal", 6), opp("o3", "ct3", "Leaking shower", 12), opp("o4", "ct4", "Tile repair", 1)];
const NAMES = ["Ava", "Ben", "Cleo", "Dev"];
const CONTACTS = {};
NAMES.forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000001" + String(i).padStart(2, "0"), tags: [] }; });
const LAST = {};
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const tg = [], sent = [], status = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/opportunities/pipelines") return Response.json({ pipelines: PIPES });
    if (url.pathname === "/opportunities/search") { const pid = url.searchParams.get("pipeline_id"), cid = url.searchParams.get("contact_id"); return Response.json({ opportunities: OPPS.filter((o) => (!pid || o.pipelineId === pid) && (!cid || o.contactId === cid)) }); }
    const sm = url.pathname.match(/^\/opportunities\/(o\d+)\/status$/); if (sm && m === "PUT") { status.push({ id: sm[1], ...body }); const o = OPPS.find((x) => x.id === sm[1]); if (o) o.status = body.status; return Response.json({ succeded: true }); }
    const om = url.pathname.match(/^\/opportunities\/(o\d+)$/); if (om && m === "GET") return Response.json({ opportunity: OPPS.find((o) => o.id === om[1]) });
    const am = url.pathname.match(/^\/contacts\/(ct\d+)\/appointments$/); if (am) return Response.json({ events: [] });
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks so much, I'll be in touch shortly to sort a time.", handoff: false, intent: "client" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?qf9b1")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + env.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (cid) => { waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: LAST[cid].body }) }), env, ctx); await drain(); };
const reply = async (cid, text) => { say(cid, text); await hook(cid); };
const realNow = Date.now; let shift = 0; Date.now = () => realNow() + shift;

let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower and bathroom leak repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const fus = () => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "quote");
const fu = (oid, step) => fus().find((a) => a.params.opportunity_id === oid && (step == null || a.params.step === step));
const wons = (oid) => DB.team_actions.filter((a) => a.type === "ghl_opportunity_status" && a.params && a.params.source === "quote_reply" && (!oid || a.params.opportunity_id === oid));
const drafts = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === cid);
r = await call("/settings", { inbox: { quotes: "on", quote_stage: "pipe-jobs:st-quote" } });
r = await call("/quotes/scan", {});
assert(r.j && r.j.ok && fu("o1", 1) && fu("o2", 2) && fu("o3", 3) && !fu("o4"), "the quote check-ins are drafted for Ava, Ben and Cleo (" + JSON.stringify(r.j).slice(0, 160) + ")");
for (const o of ["o1", "o2", "o3"]) await call("/actions/" + fu(o).id + "/approve", {});
assert(sent.length === 3 && ["o1", "o2", "o3"].every((o) => fu(o).status === "done"), "the owner approves all three and they're sent");
sent.length = 0;

// 1. Dev's check-in never went: his yes is an ordinary message
await reply("ct4", "Yes please");
assert(!wons().length && drafts("ct4").length === 1, "Dev's yes (no check-in went to him) gets the usual reply draft, no quote card");

// 2. Three days on, Ava's check-in 2 is waiting when she answers
shift = 3 * D;
r = await call("/quotes/scan", {});
const ava2 = fu("o1", 2);
assert(ava2 && ava2.status === "pending", "three days on, Ava's check-in 2 is waiting for approval (" + JSON.stringify(r.j).slice(0, 160) + ")");
const tgBefore = tg.length;
await reply("ct1", "Yes please, go ahead!");
const won = wons("o1")[0];
assert(wons().length === 1 && won && won.status === "pending" && won.params.status === "won" && won.params.opportunity_id === "o1" && won.params.contact_id === "ct1", "Ava's yes makes ONE card to mark her deal Won, waiting for the owner (" + wons().length + ")");
assert(won && /Ava Lane said yes to the quote for bathroom regrout/.test(won.title) && /mark it won/.test(won.title), "the card says who said yes to which quote (" + (won && won.title) + ")");
assert(won && /Yes please, go ahead!/.test(won.reason) && /mark the deal Won in GoHighLevel, then book the job in/.test(won.reason) && /Nothing changes in GoHighLevel until you approve/.test(won.reason), "it shows what she wrote, the next step (mark it Won, book the job) and that nothing changes until approved (" + (won && won.reason) + ")");
assert(won && won.reason.includes("https://app.gohighlevel.com/v2/location/loc-acad/contacts/detail/ct1") && won.params.link === "https://app.gohighlevel.com/v2/location/loc-acad/contacts/detail/ct1", "it links straight to Ava in the client's own GoHighLevel");
const tgWon = tg.slice(tgBefore).find((t) => /Ava Lane said yes/.test(String(t.text || "")));
assert(tgWon && String(tgWon.chat_id) === "7", "the owner is told on their own Telegram straight away, at any hour (" + (tg.length - tgBefore) + " messages)");
assert(!status.length, "nothing is changed in GoHighLevel yet");
assert(drafts("ct1").length === 1 && drafts("ct1")[0].status === "pending", "the inbox still drafts the usual reply to Ava for approval");
assert(!wons().some((a) => /Studio|\bTy\b|Brazel/.test(a.title + " " + a.reason)), "no Studio words on the card");

// 3. The same message again makes nothing new
const tgN = tg.length;
await hook("ct1");
assert(wons().length === 1 && !tg.slice(tgN).some((t) => /said yes/.test(String(t.text || ""))), "the same message arriving again makes no second card or alert");

// 4. Her waiting check-in 2 can't go now she's answered
r = await call("/actions/" + ava2.id + "/approve", {});
assert(!sent.length && /replied since/.test(JSON.stringify(r.j || {})), "approving Ava's waiting check-in sends nothing now she's replied, and says why (" + JSON.stringify(r.j).slice(0, 140) + ")");

// 5. Ben asks a question: an alert straight away, no card, once
const tgB = tg.length;
await reply("ct2", "Does that include the materials?");
const benAlert = tg.slice(tgB).filter((t) => /Ben Lane asked about the quote for shower reseal/.test(String(t.text || "")));
assert(benAlert.length === 1 && String(benAlert[0].chat_id) === "7" && /Does that include the materials\?/.test(benAlert[0].text) && /contacts\/detail\/ct2/.test(benAlert[0].text) && /won't send them any more check-ins/.test(benAlert[0].text), "Ben's question alerts the owner straight away with what he asked and a link to him (" + (benAlert[0] && benAlert[0].text) + ")");
assert(!wons("o2").length && drafts("ct2").length === 1, "a question gets no 'mark it won' card, and the inbox drafts the answer as usual");
const tgB2 = tg.length;
await reply("ct2", "And how long would it take?");
assert(!tg.slice(tgB2).some((t) => /asked about the quote/.test(String(t.text || ""))), "his second question doesn't alert again");

// 6. No more check-ins for quotes that were answered
shift = 8 * D;
r = await call("/quotes/scan", {});
assert(r.j && r.j.ok && !fu("o1", 3) && !fu("o2", 3) && fu("o4"), "eight days on, Ava and Ben (who answered) get no more check-ins, while Dev's quote still gets its first (" + JSON.stringify(r.j).slice(0, 200) + ")");
DB.team_settings.find((x) => x.key === "quote_followups").value = {};
r = await call("/quotes/scan", {});
assert(!fu("o1", 3), "with the memory wiped, Ava's 'mark it won' card still stops another check-in");

// 7. Approving: only while the deal is still open
await reply("ct3", "Yep sounds good");
const cleo = wons("o3")[0];
assert(cleo && cleo.status === "pending", "Cleo's yes makes her card too");
OPPS.find((o) => o.id === "o3").status = "lost";
r = await call("/actions/" + cleo.id + "/approve", {});
assert(!status.length && /already marked lost/.test(JSON.stringify(r.j || {})), "a deal already marked lost isn't changed, and the owner is told why (" + JSON.stringify(r.j).slice(0, 140) + ")");
r = await call("/actions/" + won.id + "/approve", {});
assert(r.s === 200 && status.length === 1 && status[0].id === "o1" && status[0].status === "won", "approving Ava's card marks her deal Won in GoHighLevel (" + r.s + " " + JSON.stringify(status) + ")");

// 8. Never on autopilot, never in Approve all
const code = readFileSync(WC, "utf8");
const grab = (re) => { const m = code.match(re); return m ? m[0] : ""; };
const ap = new Function([/var AP_TYPES = [^\n]*/, /var AP_COLD = [^\n]*/, /var AP_NEVER_BULK = [^\n]*/, /function apNeverBulk\(a\) \{[^\n]*/, /function apEligible\(a\) \{[^\n]*/].map(grab).join("\n") + "\nreturn { apNeverBulk, apEligible };")();
assert(ap.apNeverBulk(won) && !ap.apEligible(won), "a 'mark it won' card is never approved in bulk or on autopilot");

// 9. Core gets none of it
DB.team_actions = DB.team_actions.filter((a) => !(a.params && a.params.source === "quote_reply"));
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");
await reply("ct1", "Yes, all good to go ahead");
assert(!wons().length, "a Core client gets no quote card");
Date.now = realNow;

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
