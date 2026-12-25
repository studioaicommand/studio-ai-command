// v482 (SHOULD 105) A customer message that fails on the send itself. Every check passed, then GoHighLevel answered the send
// with an error or didn't answer. It may have gone, so it is never sent again by itself. Before v482 the owner saw
// "GHL POST /conversations/messages 503: {...}" and the card was a dead end. Now, on a client Command (Test Academy, Sydney)
// and on Studio's own: plain words in the app and on Telegram; a button that puts the card back to waiting once the owner
// has looked in Conversations; putting it back sends nothing, and approving then sends once with every check made again.
// Turned down by GoHighLevel says so with its reason; too busy (429) means nothing went, so the card keeps waiting; an
// Auto-send or autopilot message that failed this way tells the owner once. Everything mocked in memory. Fails on v481.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const D = 864e5;
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto" } }], team_actions: [] });
const DBS = { "sb-acad.test": mkDB(), "sb-studio.test": mkDB() };
const DB = DBS["sb-acad.test"], SDB = DBS["sb-studio.test"];
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  if (m[1] === "lte") return val != null && String(val) <= m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ida"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000004" + i, email: f.toLowerCase() + "@cust.test", tags: [] }; });
const tg = [], sent = []; let tried = 0, LAST = null, sendAs = null, dbDown = false;
// how GoHighLevel answers a send: null takes it; a [status, message]; "hang" never answers; "drop" breaks the connection AFTER taking it
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (dbDown && path === "team_actions") return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map((r) => structuredClone(r)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows.map((r) => structuredClone(r))); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = new URL(u).pathname; let mm;
    if (p === "/conversations/search") return Response.json({ conversations: LAST ? [{ id: "cv1", contactId: LAST.cid, lastMessageDate: Date.now() - 6e5, lastMessageDirection: "inbound" }] : [] });
    if (p === "/conversations/cv1/messages") return Response.json({ messages: { messages: LAST ? [LAST.msg] : [] } });
    if (p === "/conversations/messages" && m === "POST") { tried++;
      if (sendAs === "hang") return new Promise((ok, no) => init.signal.addEventListener("abort", () => no(new Error("aborted"))));
      if (sendAs === "drop") { sent.push(body); throw new TypeError("network connection lost"); }
      if (sendAs) return new Response(JSON.stringify({ statusCode: sendAs[0], message: sendAs[1] || "no", traceId: "8c1f-aa" }), { status: sendAs[0] });
      sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return Response.json({ contact: CONTACTS[mm[1]] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push({ method: u.split("/").pop(), ...(body || {}) }); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s105")).default, studio = (await import(W + "?s105")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b, auth) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: auth || "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const team = (p, b, auth) => call(acad, env, p, b, auth);
const SECRET = crypto.createHash("sha256").update(env.STUDIO_TEST_KEY + "|telegram").digest("hex").slice(0, 48);
let upd = 9000;
const hook = async (u) => { tg.length = 0; waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": SECRET }, body: JSON.stringify({ update_id: ++upd, ...u }) }), env, ctx); await drain(); return r.status; };
const tap = (data) => hook({ callback_query: { id: "cb" + upd, data, from: { username: "owner" }, message: { message_id: 77, chat: { id: 7 }, text: "Text to Fay" } } });
const hourly = async () => { waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, env, ctx); await drain(); };
const card = (id) => DB.team_actions.find((a) => a.id === id);
const mk = (type, params, title = "Card", db = DB, more = {}) => { const id = "s105-" + (++seq); db.team_actions.push({ id, type, status: "pending", department: "head_of_sales", title, params, created_at: new Date().toISOString(), ...more }); return id; };
const approve = (id, params) => team("/actions/" + id + "/approve", params ? { params } : {});
const putBack = (id, auth) => team("/actions/" + id + "/put-back", {}, auth);
const to = (cid) => sent.filter((x) => x.contactId === cid);
const said = (r) => String((r.j && r.j.error) || "");
const RAW = /GHL |POST|\/conversations|\{|traceId|\b50\d\b|\b4\d\d\b/;
const UNSURE = /^GoHighLevel didn't confirm this went\. Look in Conversations before sending it again\. /;

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. A 503 on the send: plain words, nothing more sent, and it stays that way
const ava = mk("ghl_sms", { contact_id: "ct1", message: "Hi Ava, Friday at 9 is free." }, "Text to Ava");
sendAs = [503, "Service Unavailable"]; tried = 0;
r = await approve(ava);
assert(r.s === 400 && UNSURE.test(said(r)) && !RAW.test(said(r)), "a 503 on the send tells the owner in plain words (" + said(r) + ")");
assert(tried === 1 && card(ava).status === "failed" && UNSURE.test(String(card(ava).result?.error)) && !RAW.test(card(ava).result.error), "it was tried once, and Past decisions says the same (" + tried + " / " + JSON.stringify(card(ava).result) + ")");
assert(r.j.put_back === ava && card(ava).result.put_back === true, "...and the app is told the card can be put back");
sendAs = null;
r = await approve(ava); await hourly(); await team("/inbox-sweep", {});
assert(tried === 1 && !to("ct1").length && card(ava).status === "failed", "with GoHighLevel back, another approve, the hourly run and the sweep send nothing (" + tried + ")");
r = await team("/actions?status=history");
assert((r.j.actions || []).some((a) => a.id === ava && a.result.put_back === true), "Past decisions lists it with put back");

// 2. Putting it back needs the owner's tap, sends nothing, and approving then sends once
r = await putBack(ava);
assert(r.s === 200 && card(ava).status === "pending" && !card(ava).decided_at && card(ava).auto === false && tried === 1, "the owner puts it back: it waits again and nothing is sent (" + r.s + " " + said(r) + " " + card(ava).status + ")");
assert(/you put this back after looking in Conversations/.test(String(card(ava).result?.held)), "...and the card says so (" + JSON.stringify(card(ava).result) + ")");
await team("/autopilot", { on: true, kind: "ghl_sms:general", level: "auto" });
await hourly(); await hourly();
assert(!to("ct1").length && card(ava).status === "pending", "even with this kind of text on autopilot, the hourly run never sends a card that was put back");
r = await putBack(ava);
assert(r.s === 400 && /already back in Approvals/.test(said(r)), "a second tap changes nothing (" + said(r) + ")");
r = await approve(ava);
assert(r.s === 200 && to("ct1").length === 1 && to("ct1")[0].message === "Hi Ava, Friday at 9 is free." && card(ava).status === "done", "approving it then sends it, once (" + r.s + " " + said(r) + ")");
r = await approve(ava); const pb1 = await putBack(ava);
assert(to("ct1").length === 1 && pb1.s === 400 && card(ava).status === "done", "a card that went can't be put back or sent again (" + said(pb1) + ")");
await team("/autopilot", { on: false });

// 3. They opted out while the card sat there: the checks are made again
const ben = mk("ghl_reply", { contact_id: "ct2", send_type: "SMS", message: "Hi Ben." }, "Reply to Ben");
sendAs = [502, "Bad gateway"]; await approve(ben); sendAs = null;
r = await putBack(ben); CONTACTS.ct2.dnd = true;
assert(r.s === 200 && card(ben).status === "pending", "a reply can be put back too");
r = await approve(ben);
assert(!to("ct2").length && /opted out/.test(said(r)) && card(ben).status === "failed" && !card(ben).result.put_back, "they opted out since: nothing goes, and that isn't put back (" + said(r) + ")");
r = await putBack(ben);
assert(r.s === 400 && /can't be put back/.test(said(r)) && card(ben).status === "failed", "a card a safety check stopped can't be put back (" + said(r) + ")");

// 4. No answer at all, and an answer lost after GoHighLevel took it: both may have gone
for (const [how, cid] of [["hang", "ct3"], ["drop", "ct4"]]) {
  const id = mk("ghl_followup", { kind: "followup", contact_id: cid, send_type: "SMS", message: "Just checking in." }, "Follow-up");
  sendAs = how; tried = 0; r = await approve(id); sendAs = null;
  assert(tried === 1 && UNSURE.test(said(r)) && !/timed out|network/.test(said(r)) && card(id).status === "failed" && card(id).result.put_back === true, how + ": tried once, same plain words (" + tried + ", " + said(r) + ")");
}
assert(to("ct4").length === 1, "the one GoHighLevel took before the line dropped was never sent twice");

// 5. GoHighLevel answered no: it didn't go, with its reason in plain words
const cleo = mk("ghl_email", { contact_id: "ct3", subject: "Friday", body: "Hi Cleo, Friday works." }, "Email to Cleo");
sendAs = [422, "Contact has no email address."]; r = await approve(cleo);
assert(/^GoHighLevel turned this down, so it didn't go \(Contact has no email address\)\./.test(said(r)) && !RAW.test(said(r)) && card(cleo).result.put_back === true, "a no from GoHighLevel says it didn't go, and why (" + said(r) + ")");
sendAs = null; await putBack(cleo); sendAs = [400, "Error: {\"code\":11000} at Object.<anonymous>"]; r = await approve(cleo);
assert(/turned this down, so it didn't go\./.test(said(r)) && !/11000|Object/.test(said(r)), "a reason that isn't plain words is left out (" + said(r) + ")");
sendAs = null; await putBack(cleo); sendAs = [401, "Invalid JWT"]; r = await approve(cleo); sendAs = null;
assert(/key isn't being accepted/.test(said(r)) && !/JWT/.test(said(r)), "a refused key says so (" + said(r) + ")");

// 6. Too busy (429 every time): GoHighLevel took none of them, so the card simply keeps waiting
const dev = mk("ghl_sms", { contact_id: "ct5", message: "Hi Eli." }, "Text to Eli");
sendAs = [429, "Too Many Requests"]; r = await approve(dev); sendAs = null;
assert(card(dev).status === "pending" && /too busy to take this just now, so nothing was sent/.test(said(r)) && !r.j.put_back, "too busy: still waiting, in plain words (" + card(dev).status + ", " + said(r) + ")");
r = await approve(dev);
assert(r.s === 200 && to("ct5").length === 1, "...and approving again sends it once");

// 7. Telegram: the same words, a put back button, then Approve and Reject again
const lastEdit = () => tg.filter((t) => t.method === "editMessageText").at(-1);
const keys = (t) => JSON.stringify(t?.reply_markup?.inline_keyboard || []);
const fay = mk("ghl_sms", { contact_id: "ct6", message: "Hi Fay, see you Monday." }, "Text to Fay");
sendAs = [503, "x"]; await tap("ap:" + fay); sendAs = null;
let t = String(lastEdit()?.text || "");
assert(/didn't confirm this went\. Look in Conversations before sending it again\./.test(t) && /Past decisions\.$/.test(t) && !RAW.test(t), "on Telegram: the plain words, whole (" + t.replace(/\n/g, " ") + ")");
assert(keys(lastEdit()).includes('"pb:' + fay + '"') && !keys(lastEdit()).includes("ap:"), "...with a put back button and no Approve (" + keys(lastEdit()) + ")");
dbDown = true; await tap("pb:" + fay); dbDown = false;
assert(card(fay).status === "failed" && /Try again in a minute/.test(String(lastEdit()?.text)) && keys(lastEdit()).includes('"pb:' + fay + '"'), "the database down at that tap: nothing changes and the button stays (" + String(lastEdit()?.text).replace(/\n/g, " ") + ")");
await tap("pb:" + fay);
assert(card(fay).status === "pending" && !to("ct6").length && /Back to waiting\. Nothing has been sent again/.test(String(lastEdit()?.text)) && keys(lastEdit()).includes('"ap:' + fay + '"') && keys(lastEdit()).includes('"rj:' + fay + '"'), "tapping it puts the card back, sends nothing, and brings Approve and Reject back (" + keys(lastEdit()) + ")");
await tap("ap:" + fay);
assert(to("ct6").length === 1 && card(fay).status === "done", "Approve then sends it once (" + to("ct6").length + ")");
await tap("pb:" + fay);
assert(card(fay).status === "done" && to("ct6").length === 1 && /can't be put back/.test(String(lastEdit()?.text)), "an old put back button does nothing once it went");
const gus = mk("ghl_reply", { contact_id: "ct7", contact_name: "Gus", channel: "sms", send_type: "SMS", message: "Draft", tg_msg: 555 }, "Reply to Gus");
sendAs = [500, "x"]; await hook({ message: { message_id: 901, chat: { id: 7 }, from: { username: "owner" }, text: "send: See you at 4, Gus.", reply_to_message: { message_id: 555 } } }); sendAs = null;
const g = tg.find((x) => x.method === "sendMessage" && /didn't confirm this went/.test(String(x.text)));
assert(g && keys(g).includes('"pb:' + gus + '"') && !tg.some((x) => /Sent to/.test(String(x.text))), "\"send: ...\" that wasn't confirmed says so, with the button");
await tap("pb:" + gus);
assert(card(gus).status === "pending" && card(gus).params.message === "See you at 4, Gus.", "...and the owner's own words are still on the card");

// 8. A message that was going by itself: the owner is told once, and nothing sends it again
LAST = { cid: "ct8", msg: { id: "m-ct8-1", direction: "inbound", messageType: "TYPE_SMS", body: "Can I move my Tuesday job to Thursday?", dateAdded: new Date(Date.now() - 5 * 6e4).toISOString() } };
tg.length = 0; tried = 0; sendAs = [503, "x"]; await team("/inbox-sweep", {}); sendAs = null;
const auto = DB.team_actions.find((a) => a.type === "ghl_reply" && a.params?.contact_id === "ct8");
const told = () => tg.filter((x) => x.method === "sendMessage" && auto && keys(x).includes('"pb:' + auto.id + '"'));
assert(tried === 1 && auto && auto.status === "failed" && told().length === 1 && /This was going by itself\. GoHighLevel didn't confirm this went/.test(told()[0].text) && !RAW.test(told()[0].text), "an Auto-send reply GoHighLevel didn't confirm tells the owner on Telegram, once (" + tried + ", " + (auto && auto.status) + ", told " + told().length + ")");
await team("/inbox-sweep", {}); await hourly();
assert(tried === 1 && told().length === 1 && DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params?.contact_id === "ct8").length === 1, "the next sweep and hourly run neither send, draft nor tell again (" + tried + ", told " + told().length + ")");
await putBack(auto && auto.id); await team("/inbox-sweep", {}); await hourly();
assert(tried === 1 && auto && auto.status === "pending" && auto.auto === false, "put back, an Auto-send reply waits for the owner instead of sending itself");
r = await approve(auto && auto.id);
assert(r.s === 200 && to("ct8").length === 1, "the owner's yes sends it once");
LAST = null;

// 9. Who can: staff can't, as with approving. A card that isn't there, or was never sent, can't be put back
const MID = "0123456789abcdef", exp = Date.now() + 5 * D;
DB.team_settings.push({ key: "members", value: { users: [{ id: MID, name: "Sam", role: "staff", gen: 1, creds: [] }], invites: [], used: [] } });
const staff = "Bearer m1." + MID + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(MID + "|" + exp + "|1").digest("hex").slice(0, 40);
const ida = mk("ghl_sms", { contact_id: "ct9", message: "Hi Ida." }, "Text to Ida");
sendAs = [503, "x"]; await approve(ida); sendAs = null;
r = await putBack(ida, staff);
assert(r.s === 403 && card(ida).status === "failed", "a staff member can't put a card back (" + r.s + ")");
r = await team("/actions/nope/put-back", {});
assert(r.s === 400 && /can't find that card/.test(said(r)), "a card that isn't there (" + said(r) + ")");
const rej = mk("ghl_sms", { contact_id: "ct9", message: "No." }); await team("/actions/" + rej + "/reject", {});
r = await putBack(rej);
assert(r.s === 400 && card(rej).status === "rejected", "a card the owner turned down can't be put back");

// 10. Studio's own Command: the same words, and never for an email its hourly run sends by itself once it's waiting
const s1 = mk("ghl_sms", { contact_id: "ct9", message: "Hi Ida, it's Ty." }, "Text to Ida", SDB);
const s2 = mk("ghl_email", { contact_id: "ct9", source: "studio_followup", auto: true, email: "ida@cust.test", subject: "Your concept", body: "Hi Ida, it's ready." }, "Concept ready", SDB);
sendAs = [503, "x"]; r = await call(studio, envS, "/actions/" + s1 + "/approve", {}); const r2 = await call(studio, envS, "/actions/" + s2 + "/approve", {}); sendAs = null;
const S = (id) => SDB.team_actions.find((a) => a.id === id);
assert(UNSURE.test(said(r)) && S(s1).result.put_back === true, "Studio's own Command says it in plain words too (" + said(r) + ")");
assert(S(s2).status === "failed" && UNSURE.test(said(r2) + " ") && !/put it back/.test(said(r2)) && !S(s2).result.put_back && !r2.j.put_back && (await call(studio, envS, "/actions/" + s2 + "/put-back", {})).s === 400, "an email Studio's hourly run would send by itself is never put back (" + JSON.stringify(S(s2).result) + ")");

// 11. The app's own code (from /app/app.js), run on a stand-in page: a failed approve swaps Approve and Reject for the words
// and the put back button; the button calls the server; the failed card in Past decisions has it too
const js = await (await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/app/app.js"), env, ctx)).text();
const cut = (from, to) => { const a = js.indexOf(from), b = js.indexOf(to, a); return a > 0 && b > a ? js.slice(a, b) : null; };
const pbCode = cut("const PUTBACK = ", "const KIND = "), decCode = cut("async function decide(item, id, what, body) {", "\n  }\n") + "\n  }\n";
assert(pbCode && decCode, "the app ships the put back button");
if (pbCode && decCode) {
  const toasts = [], calls = []; let renders = 0, wired = null;
  const btn = (id) => ({ dataset: { putback: id }, disabled: false });
  const item = { style: {}, remove() {}, html: null, buttons: [{ disabled: false }, { disabled: false }] };
  const acts = { set outerHTML(h) { item.html = h; wired = btn((h.match(/data-putback="([^"]+)"/) || [])[1]); } };
  const $ = (q, root) => q === ".acts" && root === item ? acts : null;
  const $$ = (q, root) => q === "[data-putback]" ? (wired ? [wired] : []) : q === "button" ? root.buttons : [];
  const app = new Function("$", "$$", "team", "toast", "bust", "refreshBadges", "render", "esc", "setTimeout", "let apprHistory = true;\n" + pbCode + decCode + "\nreturn { decide, PUTBACK, history: () => apprHistory };")
    ($, $$, async (p, o) => { calls.push(p); const x = await team(p, o.body); if (x.s !== 200) throw Object.assign(new Error(x.j.error), { data: x.j }); return x.j; }, (t) => toasts.push(t), () => {}, () => {}, () => { renders++; }, (t) => String(t).replace(/[&<>"]/g, (c) => "&#" + c.charCodeAt(0) + ";"), () => {});
  const hal = mk("ghl_sms", { contact_id: "ct9", message: "Hi Ida, all set." }, "Text to Ida");
  sendAs = [503, "x"]; await app.decide(item, hal, "approve", {}); sendAs = null;
  assert(item.html && /didn't confirm this went/.test(item.html.replace(/&#39;/g, "'")) && wired.dataset.putback === hal, "in the app, a send that wasn't confirmed shows the words and the button in place of Approve and Reject (" + item.html + ")");
  const was = to("ct9").length; await wired.onclick();
  assert(card(hal).status === "pending" && to("ct9").length === was && calls.at(-1) === "/actions/" + hal + "/put-back" && /Nothing has been sent again/.test(toasts.at(-1)) && renders === 1 && app.history() === false, "tapping it puts the card back, sends nothing, and shows what's waiting");
  item.html = null; wired = null; const no = mk("ghl_sms", { contact_id: "ct2", message: "Hi." });
  await app.decide(item, no, "approve", {});
  assert(item.html === null && item.buttons.every((b) => !b.disabled), "a message a safety check stopped shows no put back button");
}
assert(/a\.status === "failed" && a\.result && a\.result\.put_back === true \? PUTBACK\(a\.id\)/.test(js), "a failed card in Past decisions carries the button only when it can be put back");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
