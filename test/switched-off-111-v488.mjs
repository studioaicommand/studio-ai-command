// v488 (SHOULD 111, QA 26 Dec) A card still waiting in Approvals when the owner switches its feature off. The rule, held here
// for every kind of card that messages a customer because Command thought of it: while its switch is off, Approve sends
// nothing and says so in plain words (short enough for Telegram), the card stays, and with the switch back on Approve sends
// it once. The switch is read fresh at the tap: a database that can't answer sends nothing either. What goes to someone who
// wrote in or said yes still goes: replies, make-it-right messages, "that spot has gone". Reject always works.
// A new kind of customer card fails here until it's given a switch or listed as having none.
// Client Command (Test Academy, Sydney) and Studio's own review nudge; everything mocked. Fails on v487: every one was sent.
import { readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const H = 36e5, D = 24 * H, iso = (t) => new Date(t).toISOString();
const SPOT = Math.ceil(Date.now() / H) * H + 5 * H, QUIET = iso(Date.now() - 6 * D);
let DB, seq = 0, settingsDown = false;
const fresh = () => { DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: {} }], team_actions: [] }; };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const key = k.replace(/^params->>/, ""), val = k.startsWith("params->>") ? (r.params || {})[key] : r[k];
  const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  return m[1] === "eq" ? String(val ?? "") === m[2] : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {}, sent = [], tagged = [], tg = [];
const person = (id, first) => (CONTACTS[id] = { id, firstName: first, lastName: "Lane", phone: "+61400000" + String(100 + Object.keys(CONTACTS).length), email: first.toLowerCase() + "@example.com", tags: [] });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (settingsDown && path === "team_settings" && m === "GET" && /key=eq\.inbox|winback_cfg/.test(qq)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: iso(Date.now()), ...r })); for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = r; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) { const url = new URL(u), at = url.pathname;
    const tm = at.match(/^\/contacts\/(\w+)\/tags$/); if (tm && m === "POST") { tagged.push({ id: tm[1], tags: body.tags }); return Response.json({ tags: body.tags }); }
    if (/^\/contacts\/\w+\/appointments$/.test(at)) return Response.json({ events: [] });
    if (at === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = at.match(/^\/contacts\/(\w+)$/); if (cm) return Response.json({ contact: CONTACTS[cm[1]] });
    if (/^\/opportunities\/\w+$/.test(at)) return Response.json({ opportunity: { id: at.split("/")[2], status: "open", pipelineId: "pipe1", pipelineStageId: "stage1", lastStageChangeAt: QUIET, updatedAt: QUIET, createdAt: QUIET } });
    if (/^\/invoices\/\w+$/.test(at)) return Response.json({ _id: at.split("/")[2], status: "sent", invoiceNumber: "7", total: 120, amountDue: 120, currency: "AUD", dueDate: iso(Date.now() - 8 * D), contactDetails: { id: "ctinvoice", name: "Ivy Lane" } });
    if (/free-slots$/.test(at)) return Response.json({ _dates_: { slots: [iso(SPOT)] } });
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [] }); }
  if (u.includes("api.telegram.org")) { tg.push({ at: u.split("/").pop(), ...body }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); };
const envFor = (key, origin) => ({ COMMAND_2FA: "off", STUDIO_TEST_KEY: key, FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TIMEOUT_MS: "500", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", GHL_CALENDAR_ID: "cal1", PUBLIC_ORIGIN: origin, BRAIN_QA: "off", PHONE_NO_RETRY: "1" });
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const caller = (w, env) => async (p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j: j || {} }; };

fresh();
const acad = (await import(WC + "?off111")).default, env = envFor("acad-key", "https://test-academy.test"), call = caller(acad, env);
let r = await call("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Bathroom and shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");
const setting = (key) => { let x = DB.team_settings.find((y) => y.key === key); if (!x) DB.team_settings.push(x = { key, value: {} }); return x; };
const ON = { sms_live: true, sms: "approve", reviews: "approve", followup: "approve", review_first: "on", rebook: "on", spots: "on", due: "on", quotes: "on", quote_pipeline: "pipe1", quote_stage: "stage1", invoices: "on" };
const inbox = (v) => { setting("inbox").value = { ...ON, ...v }; };
const put = (id, first, type, params) => { person("ct" + id, first); const a = { id: "card" + id, department: "head_of_sales", type, title: "Text to " + first, reason: "why", status: "pending", created_at: iso(Date.now() - D), params: { contact_id: "ct" + id, contact_name: first + " Lane", channel: "sms", send_type: "SMS", subject: "", message: "Hi " + first + ", a message.", drafted_at: iso(Date.now() - D), ...params } }; DB.team_actions.push(a); return a; };
const went = (id) => sent.filter((x) => x.contactId === "ct" + id).length + tagged.filter((x) => x.id === "ct" + id && x.tags.includes("ask-for-review")).length;
const approve = (a) => call("/actions/" + a.id + "/approve", {});
const M = "Settings › Autopilot", B = "Settings › Brand & features";

// 1. Every card Command starts by itself, with its own switch
const KINDS = [
  ["review", "Ava", "ghl_followup", { kind: "review" }, { reviews: "off" }, "Google review requests are"],
  ["ask", "Ben", "ghl_followup", { kind: "review", ask_first: true }, { review_first: "off", review_flow: "command" }, "Ask how it went first is"], // v492 no review link set, so no plain request can take its place (test/plain-review-114-v492.mjs has when one can)
  ["askr", "Cleo", "ghl_followup", { kind: "review", ask_first: true }, { reviews: "off" }, "Google review requests are"],
  ["tag", "Dev", "ghl_tags", { kind: "review_tag", add: ["ask-for-review"] }, { reviews: "off" }, "Google review requests are"],
  ["link", "Eve", "ghl_followup", { kind: "review_link", answered: true }, { reviews: "off" }, "Google review requests are"],
  ["nudge", "Fay", "ghl_followup", { kind: "review_chase" }, { reviews: "off" }, "Google review requests are"],
  ["spot", "Gus", "ghl_followup", { kind: "spot", source: "spot_fill", calendar_id: "cal1", start: iso(SPOT) }, { spots: "off" }, "Fill freed spots is"],
  ["due", "Hal", "ghl_followup", { kind: "due", source: "due_visits", last_visit_at: iso(Date.now() - 60 * D) }, { due: "off" }, "Next-visit nudges are"],
  ["rebook", "Jo", "ghl_followup", { kind: "rebook", source: "rebook", missed_at: iso(Date.now() - 2 * D) }, { rebook: "off" }, "Rebook missed appointments is"],
  ["quote", "Kit", "ghl_followup", { kind: "quote", source: "quote_followups", opportunity_id: "opp1", pipeline_id: "pipe1", stage_id: "stage1", quiet_since: QUIET }, { quotes: "off" }, "Quote follow-ups are"],
  ["invoice", "Ivy", "ghl_followup", { kind: "invoice", source: "invoice_reminders", invoice_id: "inv7", amount_due: 120 }, { invoices: "off" }, "Invoice reminders are"],
  ["fu", "Lou", "ghl_followup", { kind: "followup", step: 1 }, { followup: "off" }, "Follow-ups are"],
  ["money", "Max", "ghl_followup", { kind: "followup", source: "money_list", step: 1 }, { followup: "off" }, "Follow-ups are"]
];
for (const [id, first, type, params, off, words] of KINDS) {
  const what = id + " card (" + words.replace(/ (is|are)$/, "") + ")";
  inbox(off);
  const a = put(id, first, type, params);
  let x = await approve(a);
  const said = String(x.j.error || "");
  assert(x.s !== 200 && went(id) === 0, what + ": switched off while it waited, Approve sends nothing");
  assert(a.status === "pending" && said.startsWith(words + " switched off, so nothing was sent.") && said.includes(M) && /back on/.test(said) && /tap Reject\.$/.test(said) && said.length <= 185, "...the card stays, and it says why and what to do (" + said + ")");
  assert(a.result && a.result.held === said && !/\bGHL\b|Studio|\bTy\b|—|–/.test(said), "...the same words are on the card in Approvals");
  inbox({}); settingsDown = true; x = await approve(a); settingsDown = false;
  assert(x.s !== 200 && went(id) === 0 && a.status === "pending" && /Couldn't check your settings just now, so nothing was sent/.test(x.j.error), "...the database can't say whether it's on: nothing sent, the card stays");
  x = await approve(a); await approve(a);
  assert(x.s === 200 && went(id) === 1 && a.status === "done", "...switched back on, Approve sends it, once (" + (x.j.error || "sent") + ")");
}
// any other switch being off doesn't hold a card
inbox({ reviews: "off", spots: "off", due: "off", quotes: "off", invoices: "off", followup: "off", review_first: "off" });
let a = put("other", "Ned", "ghl_followup", { kind: "rebook", source: "rebook", missed_at: iso(Date.now() - 2 * D) });
await approve(a); assert(went("other") === 1 && a.status === "done", "a rebooking text goes with every switch off but its own");
inbox({ review_first: "off" }); a = put("rl2", "Oli", "ghl_followup", { kind: "review_link", answered: true });
await approve(a); assert(went("rl2") === 1, "with only Ask how it went first off, a review link still goes");

// 2. Win back past customers: approving queues nothing while it's off, by the owner's own setting or the older one
const people = [{ id: "ctwb", name: "Pia Lane", first: "Pia", channel: "email" }]; person("ctwb", "Pia");
const wb = () => setting("winback").value;
setting("winback").value = { sent: {}, campaigns: [{ id: "wb1", action_id: "cardwb", created: iso(Date.now() - D), status: "waiting", total: 1, sent: 0, won: 0, people: [] }] };
const list = { id: "cardwb", department: "head_of_sales", type: "winback_campaign", title: "Win back 1 past customer", reason: "why", status: "pending", created_at: iso(Date.now() - D), params: { campaign_id: "wb1", subject: "Hi", message: "Hi {first_name}", people } }; DB.team_actions.push(list);
r = await call("/winback/settings", { on: false });
let x = await approve(list);
assert(r.s === 200 && x.s !== 200 && wb().campaigns[0].status === "waiting" && list.status === "pending" && String(x.j.error).startsWith("Win back past customers is switched off, so nothing was sent.") && x.j.error.includes(B) && x.j.error.length <= 185, "a win-back list approved after win-back was turned off isn't queued, and says so (" + x.j.error + ")");
settingsDown = true; x = await approve(list); settingsDown = false;
assert(x.s !== 200 && wb().campaigns[0].status === "waiting" && /Couldn't check your settings/.test(x.j.error), "...nor when the setting can't be read");
await call("/winback/settings", { on: true }); x = await approve(list);
assert(x.s === 200 && wb().campaigns[0].status === "sending" && wb().campaigns[0].queue.length === 1, "...turned back on, approving queues it");
DB.team_settings = DB.team_settings.filter((y) => y.key !== "winback_cfg"); wb().on = false; wb().campaigns[0].status = "waiting"; list.status = "pending"; list.decided_at = null;
x = await approve(list); assert(x.s !== 200 && wb().campaigns[0].status === "waiting", "a Command with only the older win-back setting, off, holds it too");

// 3. An answer to someone who wrote in or said yes still goes, with everything switched off
inbox({ sms: "off", reviews: "off", spots: "off", due: "off", rebook: "off", quotes: "off", invoices: "off", followup: "off", review_first: "off" });
for (const [id, first, type, params, what] of [
  ["rep", "Quin", "ghl_reply", { inbound: "Are you open Friday?" }, "a reply to a customer's message"],
  ["mir", "Rae", "ghl_followup", { kind: "make_it_right", source: "review_first" }, "a make-it-right message after a low score"],
  ["mir2", "Sid", "ghl_followup", { kind: "make_it_right", source: "unhappy" }, "a make-it-right message to an unhappy customer"],
  ["resc", "Tia", "ghl_followup", { kind: "review_rescue" }, "a private message after a low Google review"],
  ["gone", "Uma", "ghl_followup", { kind: "spot_gone", source: "spot_fill" }, "\"that spot has gone\" to someone who said yes"]
]) { a = put(id, first, type, params); x = await approve(a); assert(x.s === 200 && went(id) === 1, what + " still goes when the owner approves it (" + (x.j.error || "sent") + ")"); }

// 4. On Telegram: the same words, the buttons come back, and Reject works while it's off
const SECRET = createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 9000;
const tap = async (data) => { waits.length = 0; await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message: { message_id: 77, chat: { id: 7 }, text: "Text to Vic" } } }) }), env, ctx); await drain(); };
a = put("tg1", "Vic", "ghl_followup", { kind: "due", source: "due_visits", last_visit_at: iso(Date.now() - 60 * D) });
let t0 = tg.length; await tap("ap:" + a.id);
const tgLast = (at) => tg.slice(t0).filter((t) => t.at === at && t.text).pop(), ed = tgLast("editMessageText"), an = tgLast("answerCallbackQuery");
assert(went("tg1") === 0 && a.status === "pending" && an && /Next-visit nudges are switched off, so nothing was sent\. .*tap Reject\.$/.test(an.text), "Approve on Telegram sends nothing and says why, not cut off (" + (an && an.text) + ")");
assert(ed && /ap:cardtg1/.test(JSON.stringify(ed.reply_markup)) && /rj:cardtg1/.test(JSON.stringify(ed.reply_markup)), "...with Approve and Reject back under it");
await tap("rj:" + a.id);
assert(a.status === "rejected" && went("tg1") === 0, "...and Reject puts it away while the switch is off");

// 5. Every kind of follow-up card the client build can make has a switch above, or is one that has none
const NONE = { make_it_right: "someone unhappy", review_rescue: "someone unhappy", spot_gone: "someone who said yes", billing_chase: "Studio's own billing, no switch in Settings" };
const have = new Set(KINDS.map((k) => k[3].kind)), made = new Set();
for (const f of readdirSync(new URL("../src/", import.meta.url)).filter((f) => f.endsWith(".mjs"))) for (const l of readFileSync(new URL("../src/" + f, import.meta.url), "utf8").split("\n")) if (/type: ?["']ghl_followup["']/.test(l)) for (const k of l.matchAll(/params: \{ kind: ?["']([a-z_]+)["']/g)) made.add(k[1]);
assert(made.size >= 13, "read the kinds of follow-up card Command makes (" + [...made].join(", ") + ")");
for (const k of made) assert(have.has(k) || NONE[k], "\"" + k + "\" " + (NONE[k] ? "has no switch: " + NONE[k] : have.has(k) ? "is held by its switch" : "is a new kind of customer card: give it a switch in switchesFor (src/031-team-actions.mjs) and a line here, or list it as having none"));

// 6. Studio's own Command keeps the same rule for its review nudge
fresh();
const own = (await import(W + "?off111s")).default, senv = envFor("studio-key", "https://studio.test"), scall = caller(own, senv);
inbox({ reviews: "off" }); a = put("st", "Wes", "ghl_followup", { kind: "review_chase" });
x = await scall("/actions/cardst/approve", {}); assert(x.s !== 200 && went("st") === 0 && a.status === "pending", "Studio's own review nudge isn't sent while review requests are off (" + x.j.error + ")");
inbox({}); x = await scall("/actions/cardst/approve", {}); assert(x.s === 200 && went("st") === 1, "...and goes once they're on (" + (x.j.error || "sent") + ")");
console.log(bad ? bad + " FAILED, " + n + " passed" : n + " passed, 0 failed");
process.exit(bad ? 1 : 0);
