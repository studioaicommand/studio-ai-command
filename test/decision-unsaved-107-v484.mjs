// v484 (SHOULD 107) Approving or rejecting while the database fails on the very first save. Before v484 the owner saw the
// database's raw error in the app and on Telegram, and a save that landed without answering left the card stuck: out of
// Approvals, nothing sent. Now that first save is tried up to three times; one that landed is recognised by its own time stamp
// and carried on with; if it still can't be saved nothing is sent, the owner reads "Command couldn't save your yes just now, so
// nothing was sent. Try again in a minute." and Approve and Reject stay, carrying the stamp, so the next tap works either way.
// Never twice, never one the owner rejected. Client Command (Test Academy, Sydney) and Studio's own. The database answers times
// the way Postgres does. Everything mocked in memory. Fails on v483.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
// Postgres keeps microseconds, drops trailing zeros and says +00:00
const pg = (t) => { const f = (String(t).match(/\.(\d+)/) || [, ""])[1].slice(0, 6).replace(/0+$/, ""); return String(t).replace(/(\.\d+)?(Z|\+00:00)$/, "") + (f ? "." + f : "") + "+00:00"; };
const out1 = (r) => { const c = structuredClone(r); if (c.decided_at) c.decided_at = pg(c.decided_at); return c; };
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
  if (k === "decided_at" && m[1] === "eq") return !!r[k] && pg(r[k]) === pg(m[2]);
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
["Ava", "Ben", "Cleo", "Dev", "Eli", "Fay", "Gus", "Hal", "Ida"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000004" + i, email: f.toLowerCase() + "@cust.test", tags: [] }; });
const tg = [], sent = []; let tried = 0, LAST = null, sendAs = null;
// the database: what happens to the next saves of a yes or a no (status running or rejected), in order. "down" answers 503 and
// "drop" loses the connection, saving nothing; "late" saves it and never answers; "ok" works. `all`: that, for every one of them.
// `blind`: reads of that card by its id fail as well. onSave runs just after a decision was tried.
let plan = [], all = null, blind = false, tries = 0, onSave = null; const statuses = {};
const DECIDE = (b) => b && ["running", "rejected"].includes(b.status);
const ok1 = () => { plan = []; all = null; blind = false; onSave = null; };
// how GoHighLevel answers a send: null takes it; a [status, message]; "hang" never answers; "drop" breaks the connection AFTER taking it
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    const dec = path === "team_actions" && m === "PATCH" && DECIDE(body); let how = "ok"; if (dec) { tries++; how = all || plan.shift() || "ok"; }
    const hook = () => { const f = onSave; onSave = null; f && f(); };
    if (how === "down") { hook(); return new Response('{"message":"upstream database unavailable"}', { status: 503 }); }
    if (how === "drop") { hook(); throw new TypeError("network connection lost"); }
    if (blind && path === "team_actions" && m === "GET" && /(^|&)id=eq\./.test(qq)) return new Response('{"message":"upstream database unavailable"}', { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map(out1));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => { Object.assign(r, body); if (path === "team_actions" && body.status) (statuses[r.id] = statuses[r.id] || []).push(body.status); }); if (how === "late") throw new TypeError("network connection lost"); return Response.json(rows.map(out1)); }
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
const acad = (await import(WC + "?s107")).default, studio = (await import(W + "?s107")).default;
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
const mk = (type, params, title = "Card", db = DB, more = {}) => { const id = crypto.randomUUID(); db.team_actions.push({ id, type, status: "pending", department: "head_of_sales", title, params, created_at: new Date().toISOString(), ...more }); return id; };
const approve = (id, again, params) => team("/actions/" + id + "/approve", { ...(params ? { params } : {}), ...(again ? { again } : {}) });
const reject = (id, b) => team("/actions/" + id + "/reject", b || {});
const to = (cid) => sent.filter((x) => x.contactId === cid);
const said = (r) => String((r.j && r.j.error) || "");
const RAW = /Supabase|PATCH|upstream|GHL |POST|\/conversations|\{|traceId|\b50\d\b|\b4\d\d\b/;
const YES = "Command couldn't save your yes just now, so nothing was sent. Try again in a minute.";
const NO = "Command couldn't save your no just now. Nothing was sent. Try again in a minute.";
const text = (cid, first = CONTACTS[cid].firstName, more) => mk("ghl_sms", { contact_id: cid, message: "Hi " + first + ", Friday at 9 is free." }, "Text to " + first, DB, more);

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. A blip: tried again, one message, nothing odd to see
for (const [cid, steps] of [["ct1", ["down"]], ["ct2", ["drop", "down"]]]) {
  const id = text(cid); plan = [...steps]; tries = 0; r = await approve(id); ok1();
  assert(r.s === 200 && r.j.ok && to(cid).length === 1 && card(id).status === "done" && tries === steps.length + 1, steps.join(", ") + ", then it works: one message, done (" + r.s + " " + said(r) + ", sent " + to(cid).length + ", tries " + tries + ")");
}

// 2. The first save lands but its answer is lost: carried on with, once
for (const [cid, steps] of [["ct3", ["late"]], ["ct4", ["late", "down"]]]) {
  const id = text(cid); plan = [...steps]; r = await approve(id, null, { message: "Hi, Friday at 10 instead." }); ok1();
  assert(r.s === 200 && to(cid).length === 1 && to(cid)[0].message === "Hi, Friday at 10 instead." && statuses[id].join(">") === "running>done", steps.join(", ") + ": the save had landed, one message in the owner's own words, done (" + said(r) + ", sent " + to(cid).length + ", " + statuses[id].join(">") + ")");
}

// 3. The database stays down: nothing sent, plain words, still waiting; approving again sends once
let id = text("ct5"); all = "down"; tries = 0; r = await approve(id); ok1();
assert(r.s === 400 && said(r) === YES && tries === 3 && !to("ct5").length && card(id).status === "pending", "down: \"" + said(r) + "\" (tries " + tries + ", sent " + to("ct5").length + ", " + card(id).status + ")");
r = await approve(id, r.j.again); const twice = await approve(id);
assert(r.s === 200 && to("ct5").length === 1 && card(id).status === "done" && twice.s === 400 && /isn't pending any more/.test(said(twice)), "approving again sends once, and once more sends nothing (" + to("ct5").length + ", " + said(twice) + ")");

// 4. It landed, but Command couldn't find that out: nothing sent, and the next tap from the same card takes it over, once
id = text("ct6"); plan = ["late", "down", "down"]; r = await approve(id); ok1();
const s1 = r.j.again;
assert(said(r) === YES && /^[0-9a-z]{10}$/.test(s1) && card(id).status === "running" && !to("ct6").length, "landed with no answer and then down: nothing sent, plain words (" + said(r) + ", " + s1 + ")");
const other = await approve(id), forged = await approve(id, "zzzzzzzzzz"), junk = await approve(id, { a: 1 });
assert([other, forged, junk].every((x) => x.s === 400) && !to("ct6").length, "a tap without that stamp, or with a made-up one, sends nothing");
blind = true; r = await approve(id, s1); ok1();
assert(said(r) === YES && r.j.again === s1 && !to("ct6").length, "the database can't be read on the next tap: still nothing sent, the same stamp kept");
plan = ["late", "down", "down"]; r = await approve(id, s1); ok1();
const s2 = r.j.again;
assert(said(r) === YES && s2.length === 20 && s2.startsWith(s1) && !to("ct6").length, "taking it over lands with no answer too: nothing sent, both stamps kept (" + s2 + ")");
const race = await Promise.all([0, 1, 2].map(() => acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team/actions/" + id + "/approve", { method: "POST", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ again: s2 }) }), env, ctx))); await drain();
assert(race.filter((x) => x.status === 200).length === 1 && to("ct6").length === 1 && card(id).status === "done", "three taps at once with those stamps: one message (" + race.map((x) => x.status) + ", sent " + to("ct6").length + ")");
await approve(id, s1); await approve(id, s2); await hourly();
assert(to("ct6").length === 1, "the old stamps and the hourly run send nothing more");

// 5. While the save was failing, the owner approved it on another device: one message, and this tap says it's no longer waiting
id = text("ct7"); let elsewhere; plan = ["down"]; onSave = () => { elsewhere = approve(id); }; r = await approve(id); await elsewhere; ok1();
assert(to("ct7").length === 1 && card(id).status === "done", "approved in two places during a blip: one message (" + to("ct7").length + ", " + said(r) + ")");

// 6. Rejecting
id = text("ct8"); all = "down"; r = await reject(id, { note: "Too pushy" }); ok1();
assert(r.s === 400 && said(r) === NO && card(id).status === "pending", "a no that can't be saved: \"" + said(r) + "\"");
r = await reject(id, { note: "Too pushy", again: r.j.again });
assert(r.s === 200 && card(id).status === "rejected" && card(id).result.owner_note === "Too pushy", "rejecting again works, with the reason kept");
id = text("ct8"); plan = ["late"]; r = await reject(id); ok1();
assert(r.s === 200 && card(id).status === "rejected", "a no that landed with no answer counts, and says so");
id = text("ct8"); plan = ["late", "down", "down"]; r = await reject(id); ok1(); const n1 = r.j.again;
const yesAfter = await approve(id, n1); r = await reject(id, { again: n1 });
assert(yesAfter.s === 400 && r.s === 200 && card(id).status === "rejected" && !to("ct8").length, "a no that landed unseen is never sent, even approved with its stamp; saying no again says it's done (" + said(yesAfter) + " / " + r.s + ")");
id = text("ct8"); plan = ["late", "down", "down"]; r = await approve(id); ok1(); const y1 = r.j.again; r = await reject(id, { again: y1 }); const late = await approve(id, y1);
assert(r.s === 200 && card(id).status === "rejected" && late.s === 400 && !to("ct8").length, "a yes that landed unseen, then a no: rejected, and nothing can send it");

// 7. Telegram: plain words, Approve and Reject stay on the card, and tapping again sends once
const lastEdit = () => tg.filter((t) => t.method === "editMessageText").at(-1);
const btns = (t) => (t?.reply_markup?.inline_keyboard || []).flat(), btn = (t, k) => btns(t).find((b) => b.callback_data.startsWith(k + ":"))?.callback_data;
const n9 = () => to("ct9").length;
id = text("ct9"); plan = ["late", "down", "down"]; await tap("ap:" + id); ok1();
let e = lastEdit(), t = String(e?.text || "");
assert(t.includes(YES) && !RAW.test(t) && btn(e, "ap") && btn(e, "rj") && btns(e).every((b) => Buffer.byteLength(b.callback_data) <= 64), "on Telegram: \"" + t.replace(/\n/g, " ") + "\", with Approve and Reject still there");
plan = ["late", "down", "down"]; await tap(btn(e, "ap") || "ap:" + id); ok1(); e = lastEdit();
assert(btns(e).length && btns(e).every((b) => Buffer.byteLength(b.callback_data) <= 64) && !n9(), "failing again keeps them, within Telegram's 64 bytes (" + Math.max(...btns(e).map((b) => b.callback_data.length)) + ")");
const go = btn(e, "ap") || "ap:" + id; await tap(go); t = String(lastEdit()?.text || ""); await tap(go);
assert(/Approved: Text to Ida/.test(t) && n9() === 1 && card(id).status === "done", "tapping Approve again sends once, a second tap nothing (" + n9() + ")");
id = text("ct9"); all = "down"; await tap("rj:" + id); ok1(); e = lastEdit();
assert(String(e?.text).includes(NO) && btn(e, "ap") && btn(e, "rj") && card(id).status === "pending", "a no on Telegram that can't be saved says so and keeps the buttons");
await tap(btn(e, "rj") || "rj:" + id); assert(card(id).status === "rejected" && n9() === 1, "...and tapping Reject again rejects it");
id = text("ct9"); all = "down"; await tap("rn:" + id); const ask = 100 + tg.findIndex((x) => /What should change/.test(String(x.text))) + 1;
await hook({ message: { message_id: 950, chat: { id: 7 }, from: { username: "owner" }, text: "Make it warmer", reply_to_message: { message_id: ask } } }); ok1();
t = String(tg.find((x) => x.method === "sendMessage")?.text || "");
assert(/Command couldn't save your note just now\. Nothing was sent\./.test(t) && !tg.some((x) => RAW.test(String(x.text))) && card(id).status === "pending", "\"Change it\" that can't be saved says so (" + t + ")");

// 8. "Approve all" on the decision list: says the rest weren't saved, and they keep waiting
const notes = [1, 2, 3].map((i) => mk("ghl_note", { contact_id: "ct1", note: "Note " + i }, "Note " + i));
DB.team_settings = DB.team_settings.filter((x) => x.key !== "ap_list"); DB.team_settings.push({ key: "ap_list", value: { ids: notes } });
plan = ["ok", "down", "down", "down"]; tries = 0; await tap("da:all"); ok1(); t = String(lastEdit()?.text || "");
assert(/Approved 1\b/.test(t) && /couldn't save the rest just now, so nothing was sent for them\. They're still in Approvals/.test(t) && tries === 4 && notes.map((x) => card(x).status).join() === "done,pending,pending", "Approve all stops there and says so (" + t.split("\n\n").pop().replace(/\n/g, " ") + ")");

// 9. A message going by itself: not sent, the owner asked once with working buttons, then sent once
LAST = { cid: "ct9", msg: { id: "m-ct9-1", direction: "inbound", messageType: "TYPE_SMS", body: "Can I move my Tuesday job to Thursday?", dateAdded: new Date(Date.now() - 5 * 6e4).toISOString() } };
tg.length = 0; plan = ["late", "down", "down"]; await team("/inbox-sweep", {}); ok1();
const mine = () => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params?.contact_id === "ct9");
const held = tg.filter((x) => x.method === "sendMessage" && /has not gone/.test(String(x.text)));
assert(n9() === 1 && held.length === 1 && /Command couldn't save it just now, so nothing was sent/.test(held[0].text) && !RAW.test(held[0].text), "an Auto-send reply that couldn't be saved isn't sent, and the owner is asked once (" + String(held[0]?.text).replace(/\n/g, " ").slice(0, 160) + ")");
await team("/inbox-sweep", {}); await hourly(); assert(n9() === 1 && mine().length === 1, "the next sweep and hourly run send nothing by themselves");
await tap(btn(held[0], "ap") || "ap:none"); assert(n9() === 2 && mine()[0].status === "done", "the owner's Approve sends it once (" + n9() + ")");
LAST = null;

// 10. Claude's suggestion: the yes on the card it points to can't be saved, so both keep waiting; approving the suggestion again sends once
id = text("ct1"); const orig = card(id), had = to("ct1").length;
const print = crypto.createHash("sha256").update(JSON.stringify([orig.type, orig.params])).digest("hex").slice(0, 32);
const sug = mk("claude_decide", { target_id: id, decision: "approve", target_type: "ghl_sms", target_title: "Text to Ava", print, source: "claude_link" }, "Claude suggests: approve");
plan = ["ok", "down", "down", "down"]; r = await approve(sug); ok1();
assert(r.s === 400 && said(r) === YES && card(sug).status === "pending" && orig.status === "pending" && to("ct1").length === had, "a suggestion whose card couldn't be saved keeps both waiting (" + said(r) + ", " + card(sug).status + ")");
r = await approve(sug); assert(r.s === 200 && card(sug).status === "done" && to("ct1").length === had + 1, "...and approving it again sends once (" + said(r) + ")");

// 11. Studio's own Command says the same
id = mk("ghl_sms", { contact_id: "ct2", message: "Hi Ben, it's Ty." }, "Text to Ben", SDB); const nb = to("ct2").length;
all = "down"; r = await call(studio, envS, "/actions/" + id + "/approve", {}); ok1();
assert(said(r) === YES && to("ct2").length === nb, "Studio's own Command says it too (" + said(r) + ")");
r = await call(studio, envS, "/actions/" + id + "/approve", { again: r.j.again }); assert(r.s === 200 && to("ct2").length === nb + 1, "...and sends once when approved again");

// 12. The app's own code (from /app/app.js), run on a stand-in page: the card stays with its buttons, and the next tap takes it over
const js = await (await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/app/app.js"), env, ctx)).text();
const a0 = js.indexOf("async function decide(item, id, what, body) {"), b0 = js.indexOf("\n  }\n", a0);
{
  const toasts = [], buttons = [{ disabled: false }, { disabled: false }]; let gone = false; const item = { style: {}, remove() { gone = true; } };
  const decide = new Function("$", "$$", "team", "toast", "bust", "refreshBadges", "render", "esc", "setTimeout", js.slice(a0, b0) + "\n  }\nreturn decide;")
    (() => null, (q) => q === "button" ? buttons : [], async (p, o) => { const x = await team(p, o.body); if (x.s !== 200) throw Object.assign(new Error(x.j.error), { data: x.j }); return x.j; }, (x) => toasts.push(x), () => {}, () => {}, () => {}, String, (f) => f());
  id = text("ct2", "Ben"); const n2 = to("ct2").length;
  plan = ["late", "down", "down"]; await decide(item, id, "approve", { params: { message: "Hi Ben, 10 is free." } }); ok1();
  assert(!gone && toasts.at(-1) === YES && buttons.every((b) => !b.disabled) && to("ct2").length === n2, "in the app: \"" + toasts.at(-1) + "\", the card and its buttons stay");
  await decide(item, id, "approve", { params: { message: "Hi Ben, 10 is free." } });
  assert(gone && toasts.at(-1) === "Done \u2713" && to("ct2").length === n2 + 1 && to("ct2").at(-1).message === "Hi Ben, 10 is free.", "tapping Approve again sends once, with the owner's words (" + toasts.at(-1) + ")");
}

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
