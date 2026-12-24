// v472 (red team R44) A database blip never turns an angry complaint back into an auto-sent AI reply nobody saw.
// Client build (Test Academy, texts on Auto-send), everything mocked in memory. The read of team_settings unhappy_alerts
// (who was alerted in the last 3 days) answers 503 while Ava texts "This is the second time you've cancelled on me."
// Before v472 that meant no alert, no make-it-right card, nothing logged, and the AI's reply went straight to her.
// Now the read is tried once more, then the owner is alerted anyway with the card, the failure is logged, and the unread
// record is never written over. When a card isn't made for this message (its save failed, or theirs is from earlier) the
// reply waits for the owner, never on Auto-send, Autopilot or Approve all.
// Fails on v471.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto" } }], team_actions: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|like|in|lt)\.(.*)$/); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
["Ava", "Ben", "Cleo", "Dev", "Eve", "Fay", "Gus", "Hal", "Ivy"].forEach((f, i) => { const id = "ct" + (i + 1); CONTACTS[id] = { id, firstName: f, lastName: "Lane", phone: "+6140000001" + i, email: f.toLowerCase() + "@example.com", tags: [] }; });
const LAST = {}, QUEUE = {};
const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const msg = (id, text) => ({ id, direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 5 * 6e4).toISOString() });
const tg = [], sent = [];
let drafts = 0, histDown = 0, claimDown = "", recDown = 0, recPutDown = false, cardDown = false, tgDown = false;
const ANGRY = /cancelled on me|this is a joke|still waiting|not happy/i;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { await wait(5); const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (claimDown && m === "POST" && [].concat(body).some((r) => String(r.key || "").startsWith(claimDown))) return new Response("no", { status: 400 });
    if (m === "GET" && recDown > 0 && path === "team_settings" && /key=eq\.unhappy_alerts/.test(qq)) { recDown--; return new Response("down", { status: 503 }); }
    if (m === "POST" && recPutDown && [].concat(body).some((r) => r.key === "unhappy_alerts")) return new Response("down", { status: 503 });
    if (m === "POST" && cardDown && path === "team_actions" && [].concat(body).some((r) => r.type === "ghl_followup")) return new Response("no", { status: 400 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)).map((r) => structuredClone(r)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : path === "studio_command_records" ? t.findIndex((x) => x.id === r.id) : -1; if (i >= 0) { if (ignore) continue; t[i] = r; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { DB[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const url = new URL(u);
    if (url.pathname === "/conversations/search") { const cid = url.searchParams.get("contactId");
      if (cid && histDown > 0) { histDown--; return new Response("down", { status: 400 }); }
      return Response.json({ conversations: (cid ? [cid] : Object.keys(LAST)).filter((c) => LAST[c]).map((c) => ({ id: "cv-" + c, contactId: c, contactName: CONTACTS[c].firstName, lastMessageDate: Date.parse(LAST[c].dateAdded), lastMessageDirection: LAST[c].direction })) }); }
    const cvm = url.pathname.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/); if (cvm) { const q = QUEUE[cvm[1]]; if (q && q.length) return Response.json({ messages: { messages: [q.shift()] } }); return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } }); }
    if (url.pathname === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = url.pathname.match(/^\/contacts\/(ct\d+)$/); if (cm && m === "GET") return Response.json({ contact: CONTACTS[cm[1]] });
    if (url.pathname === "/calendars/" || url.pathname === "/calendars") return Response.json({ calendars: [] });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { if (tgDown) return Response.json({ ok: false, description: "down" }, { status: 502 }); tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    await wait(50);
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    drafts++;
    const lastU = [...(body?.messages || [])].reverse().find((x) => x.role === "user"), text = typeof lastU?.content === "string" ? lastU.content : JSON.stringify(lastU?.content || "");
    const out = ANGRY.test(text) ? { reply: "I'm really sorry about that. I'll sort it today.", handoff: false, intent: "client", label: { type: "complaint", mood: "angry", money: false, service: "" } }
      : { reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } };
    return Response.json({ content: [{ type: "text", text: JSON.stringify(out) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r44")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b) => { const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + env.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = (cid, text) => acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: text }) }), env, ctx);
const together = async (...ps) => { waits.length = 0; const r = await Promise.all(ps.map((p) => p())); await drain(); return r; };
const toCt = (cid) => sent.filter((x) => x.contactId === cid);
const replies = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === cid);
const fixes = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "make_it_right" && a.params.contact_id === cid);
const unhappyTg = (from) => tg.slice(from).filter((t) => /Unhappy customer/.test(String(t.text || "")));
const rec = () => ((DB.team_settings.find((x) => x.key === "unhappy_alerts") || {}).value) || {};
const write = async (cid, text) => { only(cid, "m-" + cid + "-" + (++seq), text); errs.length = 0; const from = tg.length; await together(() => hook(cid, text)); return unhappyTg(from); };
const only = (cid, id, text) => { for (const k of Object.keys(LAST)) delete LAST[k]; LAST[cid] = msg(id, text); };

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course in Sydney.", modules: {} });
await drain();
assert(r.s === 200, "Test Academy's profile is saved on its client Command, texts on Auto-send");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");

// 1. The red team's case: one 503 on the record, then the database is back
recDown = 1;
let u = await write("ct1", "This is the second time you've cancelled on me. Really not happy.");
assert(u.length === 1 && /Unhappy customer: Ava Lane \(SMS\)/.test(u[0].text) && /cancelled on me/.test(u[0].text), "one 503 on the unhappy record: the owner still gets ONE alert about Ava (" + u.length + ")");
assert(fixes("ct1").length === 1 && fixes("ct1")[0].status === "pending", "...and ONE make-it-right card waits for approval (" + fixes("ct1").length + ")");
assert(!toCt("ct1").length && !replies("ct1").length, "...and nothing is sent to Ava (" + toCt("ct1").length + " sent)");
assert(errs.some((e) => /unhappy customer record/.test(e)), "...and the failed read is logged");
assert(rec().items && rec().items["p:ct1"] && rec().items["p:ct1"].alerted, "...and the alert is saved, as the database came back");

// 2. The record can't be read at all: alerted anyway, and the people already in it aren't forgotten
recDown = 99;
u = await write("ct2", "You cancelled on me and nobody rang.");
assert(u.length === 1 && fixes("ct2").length === 1 && !toCt("ct2").length, "the record can't be read at all: Ben's complaint gives one alert, one card and nothing sent (" + [u.length, fixes("ct2").length, toCt("ct2").length] + ")");
assert(errs.some((e) => /still can't be read/.test(e)) && errs.some((e) => /couldn't be saved/.test(e)), "...and both the read and the unsaved alert are logged");
assert(rec().items && rec().items["p:ct1"] && rec().log.length === 1, "...and a record that was never read isn't written over (Ava is still in it)");

// 3. Ben again while it's still down: heard again, but no second card, and the reply waits
u = await write("ct2", "Still waiting. This is a joke.");
assert(u.length === 1 && /earlier, so there isn't a second one/.test(u[0].text) && /waits for your OK/.test(u[0].text), "Ben again while it's down: the owner is told again (better than not at all), in plain words");
assert(fixes("ct2").length === 1, "...with no second make-it-right card (" + fixes("ct2").length + ")");
let h = replies("ct2");
assert(h.length === 1 && h[0].status === "pending" && !h[0].auto && !toCt("ct2").length, "...and the reply waits as an approval card, not auto-sent (" + toCt("ct2").length + " sent)");
assert(h[0] && /waits for your OK/.test(h[0].reason) && /They wrote: "Still waiting/.test(h[0].reason), "...which says why it's waiting and what he wrote");

// 4. The database is back: his card from earlier is found, he's in the record from now on, then he's answered as usual
recDown = 0;
u = await write("ct2", "Honestly, not happy at all.");
assert(u.length === 1 && fixes("ct2").length === 1 && !toCt("ct2").length && rec().items["p:ct2"] && rec().items["p:ct2"].alerted, "back up: no second card, and Ben is saved in the record next to Ava (" + Object.keys(rec().items || {}).join(", ") + ")");
u = await write("ct2", "Not happy, just so you know.");
assert(!u.length && fixes("ct2").length === 1 && toCt("ct2").length === 1, "...so his next one gives no new alert and is answered as usual, as v468 does (" + u.length + ", " + toCt("ct2").length + ")");

// 5. The make-it-right card can't be saved: the owner is told, and the inbox's own reply is held
cardDown = true;
u = await write("ct3", "You cancelled on me again.");
cardDown = false;
assert(u.length === 1 && /couldn't draft/.test(u[0].text) && !toCt("ct3").length, "the card can't be saved: the owner is alerted and nothing is sent to Cleo (" + toCt("ct3").length + " sent)");
h = replies("ct3");
assert(h.length === 1 && h[0].status === "pending" && h[0].params.hold === "unhappy", "...her reply waits for the owner's OK instead");

// 6. ...and with Autopilot sending message replies by itself, it still waits
r = await team("/autopilot", { on: true, batch: false, kind: "ghl_reply:general", level: "auto" });
cardDown = true;
await write("ct4", "This is a joke, you cancelled on me.");
cardDown = false;
h = replies("ct4");
assert(r.s === 200 && h.length === 1 && h[0].status === "pending" && !(h[0].result && h[0].result.auto_at) && !toCt("ct4").length, "Autopilot on for message replies: the held reply isn't timed to send itself");
await team("/autopilot", { on: false });

// 7. Telegram and the record both down: nothing goes out, the card is waiting, and her next message tries the owner again
recDown = 99; tgDown = true;
await write("ct5", "You cancelled on me. Not happy.");
recDown = 0; tgDown = false;
assert(fixes("ct5").length === 1 && !toCt("ct5").length, "Telegram down too: the card still waits and nothing is sent to Eve");
u = await write("ct5", "Still waiting to hear back.");
assert(u.length === 1 && fixes("ct5").length === 1 && !toCt("ct5").length, "...and her next message reaches the owner, with no second card and nothing auto-sent (" + [u.length, fixes("ct5").length, toCt("ct5").length] + ")");

// 8. The alert went but the database won't save it: logged, and still no second card next time
recPutDown = true;
u = await write("ct6", "You cancelled on me.");
assert(u.length === 1 && errs.some((e) => /couldn't be saved/.test(e)), "an alert that can't be saved is logged");
recPutDown = false;
await write("ct6", "Still waiting.");
assert(fixes("ct6").length === 1 && !toCt("ct6").length, "...and Fay's next message makes no second card (" + fixes("ct6").length + ")");

// 9. Everyone else is untouched while it's down
recDown = 99;
u = await write("ct7", "Is the Saturday class on?");
assert(!u.length && toCt("ct7").length === 1 && recDown === 99, "an ordinary question while the record is down is auto-sent as before");
recDown = 0;

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
