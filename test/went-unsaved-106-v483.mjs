// v483 (SHOULD 106) A customer message that GoHighLevel took, then the database fails as the card is saved. Before v483 the
// save sat inside the same try as the send, so the card was marked failed with the database's raw error, though the message
// went. Now the send and the save are apart: the save is tried again, the send never is; the card never reads failed; and if
// it still can't be saved the owner is told "This went, but Command couldn't save that just now." in the app, on Telegram and
// through the chat, with no put back button. Client Command (Test Academy, Sydney) and Studio's own. Everything mocked in
// memory. Fails on v482.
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
const tg = [], sent = []; let tried = 0, LAST = null, sendAs = null;
// the database: the next `saves` saves of how a card ended fail (Infinity: all of them); "late" lands the save, then never answers
let saves = 0, how = "down", savesTried = 0, onLate = null; const statuses = {};
const ENDING = (b) => b && ["done", "failed", "pending"].includes(b.status);
// how GoHighLevel answers a send: null takes it; a [status, message]; "hang" never answers; "drop" breaks the connection AFTER taking it
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    const ending = path === "team_actions" && m === "PATCH" && ENDING(body); if (ending) savesTried++;
    if (ending && saves > 0) { saves--; if (how === "down") return new Response('{"message":"upstream database unavailable"}', { status: 503 }); if (how === "drop") throw new TypeError("network connection lost"); }
    const late = ending && how === "late"; if (late) how = "down";
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map((r) => structuredClone(r)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => { Object.assign(r, body); if (path === "team_actions" && body.status) (statuses[r.id] = statuses[r.id] || []).push(body.status); }); if (late) { onLate && onLate(rows); throw new TypeError("network connection lost"); } return Response.json(rows.map((r) => structuredClone(r))); }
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
const acad = (await import(WC + "?s106")).default, studio = (await import(W + "?s106")).default;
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
const mk = (type, params, title = "Card", db = DB, more = {}) => { const id = "s106-" + (++seq); db.team_actions.push({ id, type, status: "pending", department: "head_of_sales", title, params, created_at: new Date().toISOString(), ...more }); return id; };
const approve = (id, params) => team("/actions/" + id + "/approve", params ? { params } : {});
const putBack = (id, auth) => team("/actions/" + id + "/put-back", {}, auth);
const passed = (id, mins) => { card(id).decided_at = new Date(Date.now() - mins * 6e4).toISOString(); };
const past = async (id) => ((await team("/actions?status=history")).j.actions || []).find((a) => a.id === id);
const to = (cid) => sent.filter((x) => x.contactId === cid);
const said = (r) => String((r.j && r.j.error) || "");
const RAW = /Supabase|PATCH|upstream|GHL |POST|\/conversations|\{|traceId|\b50\d\b|\b4\d\d\b/;
const WENT = "This went, but Command couldn't save that just now. There's no need to send it again.";

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Shower repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. The save fails once, then twice, after GoHighLevel took the message: one message, and the card reads done
for (const [times, cid, type, params] of [[1, "ct1", "ghl_sms", { message: "Hi Ava, Friday at 9 is free." }], [2, "ct2", "ghl_reply", { send_type: "SMS", message: "Hi Ben, yes we can." }]]) {
  const id = mk(type, { contact_id: cid, ...params }, "Message to " + CONTACTS[cid].firstName);
  saves = times; savesTried = 0; r = await approve(id); saves = 0;
  assert(r.s === 200 && r.j.ok && !r.j.note && to(cid).length === 1 && card(id).status === "done", "the save fails " + (times === 1 ? "once" : "twice") + ": one message, the card is done and the owner sees nothing odd (" + r.s + " " + said(r) + ", sent " + to(cid).length + ", " + card(id).status + ")");
  assert(savesTried === times + 1 && !statuses[id].includes("failed") && !card(id).result?.error, "...and it never read failed (" + statuses[id].join(" > ") + ")");
}
const cleo = mk("ghl_email", { contact_id: "ct3", subject: "Friday", body: "Hi Cleo, Friday works." }, "Email to Cleo");
saves = 1; how = "drop"; r = await approve(cleo, { body: "Hi Cleo, Friday at 10 works." }); saves = 0; how = "down";
assert(r.s === 200 && to("ct3").length === 1 && card(cleo).status === "done" && card(cleo).params.body === "Hi Cleo, Friday at 10 works.", "the connection drops on the save: sent once, done, with the owner's own words kept (" + card(cleo).status + ")");

// 2. The save never goes through: the owner is told it went, in plain words, and nothing sends it again
const dev = mk("ghl_sms", { contact_id: "ct4", message: "Hi Dev, see you at 2." }, "Text to Dev");
saves = Infinity; savesTried = 0; r = await approve(dev); saves = 0;
assert(r.s === 200 && r.j.ok && r.j.note === WENT && !r.j.put_back && !said(r), "the database stays down: \"" + (r.j.note || said(r)) + "\"");
assert(savesTried === 3 && to("ct4").length === 1 && card(dev).status === "running" && !(statuses[dev] || []).includes("failed"), "three tries at the save, one message, and not marked failed (" + savesTried + ", " + to("ct4").length + ", " + card(dev).status + ")");
const again = await approve(dev), pb = await putBack(dev); await hourly(); await team("/inbox-sweep", {});
assert(again.s === 400 && pb.s === 400 && /can't be put back/.test(said(pb)) && to("ct4").length === 1, "approving again, put back, the hourly run and the sweep send nothing (" + said(again) + " / " + said(pb) + ")");
assert(!(await past(dev)), "a card that is still being sent isn't in Past decisions yet");
passed(dev, 11); let h = await past(dev);
assert(h && h.status === "not saved" && /^Command couldn't save how this ended\. It may have gone: look in Conversations before sending anything again\.$/.test(h.result.error) && !h.result.put_back, "ten minutes on, Past decisions shows it as not saved, with no put back (" + JSON.stringify(h && h.result) + ")");
const tag = mk("ghl_note", { contact_id: "ct4", note: "Likes mornings." }, "Note on Dev");
saves = Infinity; r = await approve(tag); saves = 0; passed(tag, 11); h = await past(tag);
assert(r.s === 200 && r.j.note === "This was done, but Command couldn't save that just now. There's no need to do it again." && /It may have been done: check before doing it again/.test(h && h.result.error), "a card that isn't a message says it was done (" + r.j.note + ")");

// 3. The save lands but its answer is lost, and the card has moved on by the next try: the next try can't pull it back
const eli = mk("ghl_sms", { contact_id: "ct5", message: "Hi Eli." }, "Text to Eli");
sendAs = [429, "Too Many Requests"]; how = "late";
onLate = (rows) => { onLate = null; if (rows[0].status === "pending") Object.assign(card(eli), { status: "running", decided_at: new Date(Date.now() + 1000).toISOString() }); };
await approve(eli); sendAs = null; how = "down";
assert(card(eli).status === "running" && !to("ct5").length, "a held card approved again while the first save was unanswered isn't pulled back to waiting (" + card(eli).status + ")");

// 4. A send that failed, with the database down as well: GoHighLevel's plain words, never the database's, and no button that wouldn't work
const fay = mk("ghl_sms", { contact_id: "ct6", message: "Hi Fay." }, "Text to Fay");
sendAs = [503, "x"]; saves = Infinity; r = await approve(fay); sendAs = null; saves = 0;
assert(r.s === 400 && /^GoHighLevel didn't confirm this went\. Look in Conversations before sending it again\. Command couldn't save that just now either/.test(said(r)) && !RAW.test(said(r)) && !r.j.put_back && !/put it back/.test(said(r)), "both down: \"" + said(r) + "\"");
sendAs = [503, "x"]; const fay2 = mk("ghl_sms", { contact_id: "ct6", message: "Hi Fay, again." }, "Text to Fay"); saves = 1; r = await approve(fay2); sendAs = null; saves = 0;
assert(r.j.put_back === fay2 && card(fay2).status === "failed" && card(fay2).result.put_back === true, "a send that failed with one blip on the save still offers put back");

// 5. Telegram: Approve, and "send: ..." in the owner's own words
const lastEdit = () => tg.filter((t) => t.method === "editMessageText").at(-1);
const keys = (t) => JSON.stringify(t?.reply_markup?.inline_keyboard || []);
const gus = mk("ghl_sms", { contact_id: "ct7", message: "Hi Gus, see you Monday." }, "Text to Gus");
saves = Infinity; await tap("ap:" + gus); saves = 0;
let t = String(lastEdit()?.text || "");
assert(t.includes("Approved: Text to Gus\n" + WENT) && !RAW.test(t) && keys(lastEdit()) === "[]" && to("ct7").length === 1, "on Telegram: it went, in plain words, with no buttons left (" + t.replace(/\n/g, " ") + ")");
const hal = mk("ghl_reply", { contact_id: "ct8", contact_name: "Hal", channel: "sms", send_type: "SMS", message: "Draft", tg_msg: 555 }, "Reply to Hal");
saves = Infinity; await hook({ message: { message_id: 901, chat: { id: 7 }, from: { username: "owner" }, text: "send: See you at 4, Hal.", reply_to_message: { message_id: 555 } } }); saves = 0;
t = String(tg.find((x) => x.method === "sendMessage" && /word for word/.test(String(x.text)))?.text || "");
assert(t.includes(WENT) && !tg.some((x) => RAW.test(String(x.text))) && to("ct8").length === 1 && to("ct8")[0].message === "See you at 4, Hal.", "\"send: ...\" says it too, sent once (" + t.replace(/\n/g, " ") + ")");

// 6. A message going by itself: sent once, the owner told once that it went, and the next runs send, draft and tell nothing more
LAST = { cid: "ct9", msg: { id: "m-ct9-1", direction: "inbound", messageType: "TYPE_SMS", body: "Can I move my Tuesday job to Thursday?", dateAdded: new Date(Date.now() - 5 * 6e4).toISOString() } };
tg.length = 0; tried = 0; saves = Infinity; await team("/inbox-sweep", {}); saves = 0;
const mine = () => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params?.contact_id === "ct9");
const told = () => tg.filter((x) => x.method === "sendMessage" && /going by itself/.test(String(x.text)));
assert(tried === 1 && to("ct9").length === 1 && told().length === 1 && told()[0].text.includes(WENT) && keys(told()[0]) === "[]", "an Auto-send reply that went tells the owner so, once (" + tried + ", told " + told().length + ")");
await team("/inbox-sweep", {}); await hourly(); await hourly();
assert(tried === 1 && told().length === 1 && mine().length === 1 && mine()[0].status === "running", "the next sweep and hourly runs do nothing more (" + tried + ", cards " + mine().length + ")");
LAST = null;

// 7. Studio's own Command says the same
const s1 = mk("ghl_sms", { contact_id: "ct1", message: "Hi Ava, it's Ty." }, "Text to Ava", SDB), n1 = to("ct1").length;
saves = Infinity; r = await call(studio, envS, "/actions/" + s1 + "/approve", {}); saves = 0;
assert(r.s === 200 && r.j.note === WENT && to("ct1").length === n1 + 1, "Studio's own Command says it went too (" + (r.j.note || said(r)) + ")");

// 8. The app's own code (from /app/app.js), run on a stand-in page: the card leaves the list and the toast says it went
const js = await (await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/app/app.js"), env, ctx)).text();
const a0 = js.indexOf("async function decide(item, id, what, body) {"), b0 = js.indexOf("\n  }\n", a0);
assert(a0 > 0 && b0 > a0, "the app ships decide()");
{
  const toasts = []; let gone = false; const item = { style: {}, remove() { gone = true; } };
  const decide = new Function("$", "$$", "team", "toast", "bust", "refreshBadges", "render", "esc", "setTimeout", js.slice(a0, b0) + "\n  }\nreturn decide;")
    (() => null, () => [], async (p, o) => { const x = await team(p, o.body); if (x.s !== 200) throw Object.assign(new Error(x.j.error), { data: x.j }); return x.j; }, (x) => toasts.push(x), () => {}, () => {}, () => {}, String, (f) => f());
  const id = mk("ghl_sms", { contact_id: "ct3", message: "Hi Cleo, all set." }, "Text to Cleo");
  saves = Infinity; await decide(item, id, "approve", {}); saves = 0;
  assert(gone && toasts.join("|") === WENT, "in the app: \"" + toasts.join("|") + "\"");
  const ok = mk("ghl_sms", { contact_id: "ct3", message: "Hi Cleo, thanks." }, "Text to Cleo"); await decide(item, ok, "approve", {});
  assert(toasts.at(-1) === "Done \u2713" && card(ok).status === "done", "an ordinary approve still says Done");
}

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
