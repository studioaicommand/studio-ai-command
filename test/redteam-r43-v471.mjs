// v471 (red team R43) One customer message gets ONE reply, even when it's handled twice at the same moment.
// Client build (Test Academy, texts on Auto-send), everything mocked in memory with a database that answers in 5 ms and
// an AI that takes 50 ms. Ben's "Can I move my Tuesday class to Thursday?" arrives through the GoHighLevel webhook while
// the sweep picks up the same message; before v471 both passed the "already answered?" check, both asked the AI and both
// texted him. Two webhooks at once did the same; the same complaint twice, or two angry texts together, gave two
// "Unhappy customer" alerts and two make-it-right cards.
// Now the message is claimed (one insert that does nothing if it's there) before anything is drafted, and the unhappy
// person is claimed before their alert. The claim is let go afterwards, whatever happened; one left by a run that died
// is taken over after 10 minutes; a copy that finds it claimed never marks the message as dealt with.
// Fails on v470 (two texts, two AI drafts, two alerts, two cards).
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
let drafts = 0, aiDown = false, histDown = 0, claimDown = "";
const ANGRY = /cancelled on me|this is a joke|still waiting/i;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-acad.test/rest/v1/")) { await wait(5); const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (claimDown && m === "POST" && [].concat(body).some((r) => String(r.key || "").startsWith(claimDown))) return new Response("no", { status: 400 });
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
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    await wait(50);
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (aiDown) return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "bad request" } }), { status: 400 });
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    drafts++;
    const lastU = [...(body?.messages || [])].reverse().find((x) => x.role === "user"), text = typeof lastU?.content === "string" ? lastU.content : JSON.stringify(lastU?.content || "");
    const out = ANGRY.test(text) ? { reply: "I'm really sorry about that.", handoff: false, intent: "client", label: { type: "complaint", mood: "angry", money: false, service: "" } }
      : { reply: "Thursday works, I've noted it.", handoff: false, intent: "client", label: { type: "existing_customer", mood: "neutral", money: false, service: "" } };
    return Response.json({ content: [{ type: "text", text: JSON.stringify(out) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?r43")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", BRAIN_QA: "off", PHONE_NO_RETRY: "1" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b) => { const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + env.STUDIO_TEST_KEY)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = (cid, text) => acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: text }) }), env, ctx);
const sweep = () => team("/inbox-sweep", {});
const together = async (...ps) => { waits.length = 0; const r = await Promise.all(ps.map((p) => p())); await drain(); return r; };
const toCt = (cid) => sent.filter((x) => x.contactId === cid);
const replies = (cid) => DB.team_actions.filter((a) => a.type === "ghl_reply" && a.params && a.params.contact_id === cid);
const fixes = (cid) => DB.team_actions.filter((a) => a.type === "ghl_followup" && a.params && a.params.kind === "make_it_right" && a.params.contact_id === cid);
const unhappyTg = (from) => tg.slice(from).filter((t) => /Unhappy customer/.test(String(t.text || "")));
const claims = () => DB.team_settings.filter((x) => /^(inbox_claim|uh_claim):/.test(x.key));
const only = (cid, id, text) => { for (const k of Object.keys(LAST)) delete LAST[k]; LAST[cid] = msg(id, text); };

let r = await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "We run a 6-week Beginners Meditation course in Sydney.", modules: {} });
await drain();
assert(r.s === 200, "Test Academy's profile is saved on its client Command, texts on Auto-send");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "core");

// 1. The red team's case: the webhook and the sweep on one message
only("ct2", "m-ct2-8", "Can I move my Tuesday class to Thursday?");
drafts = 0;
r = await together(() => hook("ct2", LAST.ct2.body), sweep);
assert(toCt("ct2").length === 1, "webhook and sweep on one message at once: Ben gets ONE text (" + toCt("ct2").length + ")");
assert(drafts === 1 && replies("ct2").length === 1, "...from one AI draft and one reply card (" + drafts + " drafts, " + replies("ct2").length + " cards)");
assert(!claims().length, "...and no claim is left behind (" + claims().map((x) => x.key).join(", ") + ")");
await together(sweep); await together(() => hook("ct2", LAST.ct2.body));
assert(toCt("ct2").length === 1 && drafts === 1, "a later sweep and a late webhook for it send nothing more");

// 2. Three webhooks for one message
only("ct4", "m-ct4-1", "Is the Saturday class on this week?");
drafts = 0;
await together(...[0, 1, 2].map(() => () => hook("ct4", LAST.ct4.body)));
assert(toCt("ct4").length === 1 && drafts === 1, "three webhooks for one message at once: one text, one AI draft (" + toCt("ct4").length + ", " + drafts + ")");

// 3. One webhook couldn't read GoHighLevel's history, so it carries a stand-in id: still the same message
only("ct5", "m-ct5-1", "Do I need to bring a mat?");
drafts = 0; histDown = 1;
await together(() => hook("ct5", LAST.ct5.body), () => hook("ct5", LAST.ct5.body));
histDown = 0;
assert(toCt("ct5").length === 1 && drafts === 1, "the same message under a stand-in id and its real id at once: one text (" + toCt("ct5").length + ")");

// 4. The same complaint twice at once
only("ct1", "m-ct1-1", "This is the second time you've cancelled on me.");
let t0 = tg.length;
await together(() => hook("ct1", LAST.ct1.body), sweep);
assert(unhappyTg(t0).length === 1 && fixes("ct1").length === 1, "the same complaint twice at once: ONE alert and ONE make-it-right card (" + unhappyTg(t0).length + ", " + fixes("ct1").length + ")");
assert(!toCt("ct1").length && !replies("ct1").length, "...and nothing is sent to Ava");

// 5. Two different angry texts together
QUEUE.ct3 = [msg("m-ct3-1", "You cancelled on me again"), msg("m-ct3-2", "Honestly this is a joke")];
LAST.ct3 = QUEUE.ct3[1];
t0 = tg.length;
await together(() => hook("ct3", "You cancelled on me again"), () => hook("ct3", "Honestly this is a joke"));
assert(unhappyTg(t0).length === 1 && fixes("ct3").length === 1, "two angry texts from Cleo together: ONE alert and ONE make-it-right card (" + unhappyTg(t0).length + ", " + fixes("ct3").length + ")");
assert(replies("ct3").length === 1, "...the other is her next message, answered as usual, as it is a moment later (" + replies("ct3").length + ")");
assert(!claims().length, "no claims are left behind");

// 6. A run that died mid-message: its claim holds for 10 minutes, the sweep keeps the message, then it's answered once
only("ct6", "m-ct6-1", "What time do doors open?");
aiDown = true; // find the claim's own key by catching it mid-run
let seen = null; const spy = setInterval(() => { seen = seen || structuredClone(claims().find((x) => x.key.includes("ct6")) || null); }, 2);
await together(() => hook("ct6", LAST.ct6.body)); clearInterval(spy); aiDown = false;
assert(seen && !/doors/i.test(JSON.stringify(seen)), "the claim holds none of the customer's words");
assert(!claims().length, "a run that failed lets go of its claim");
DB.team_actions = DB.team_actions.filter((a) => a.params?.contact_id !== "ct6"); sent.length = 0;
DB.team_settings = DB.team_settings.filter((x) => x.key !== "inbox_sweep");
if (seen) DB.team_settings.push({ ...seen, value: { token: "dead", at: new Date(Date.now() - 5 * 6e4).toISOString() } });
drafts = 0;
await together(sweep);
const sw = (DB.team_settings.find((x) => x.key === "inbox_sweep") || {}).value || {};
assert(!toCt("ct6").length && !drafts && !(sw.seen || {})["cv-ct6"] && !(sw.fail || {})["cv-ct6"], "while another run holds the message the sweep leaves it, without marking it dealt with or failed");
const dead = claims()[0]; if (dead) dead.value.at = new Date(Date.now() - 11 * 6e4).toISOString();
await together(sweep, () => hook("ct6", LAST.ct6.body));
assert(toCt("ct6").length === 1 && drafts === 1, "after 10 minutes the dead run's claim is taken over by one run only, and Fay gets one text (" + toCt("ct6").length + ")");
assert(!claims().length, "...and the claim is gone");

// 7. The database won't take the claim: nothing is sent, and the next sweep answers it
only("ct7", "m-ct7-1", "Can I bring a friend along?");
claimDown = "inbox_claim:";
await together(() => hook("ct7", LAST.ct7.body));
assert(!toCt("ct7").length && !replies("ct7").length, "a message that can't be claimed isn't answered on a guess");
claimDown = "";
await together(sweep);
assert(toCt("ct7").length === 1, "...the next sweep answers it, once (" + toCt("ct7").length + ")");

// 8. The unhappy claim can't be saved: the owner is still told
only("ct8", "m-ct8-1", "You cancelled on me and nobody rang.");
claimDown = "uh_claim:"; t0 = tg.length;
await together(() => hook("ct8", LAST.ct8.body));
claimDown = "";
assert(unhappyTg(t0).length === 1 && fixes("ct8").length === 1 && !toCt("ct8").length, "when the unhappy claim can't be saved the owner still gets the alert and the card, and nothing is sent to Hal");

// 9. Two different customers at once are both answered
only("ct9", "m-ct9-1", "Is parking free?"); LAST.ct2 = msg("m-ct2-9", "And is Friday on too?");
await together(() => hook("ct9", LAST.ct9.body), () => hook("ct2", LAST.ct2.body));
assert(toCt("ct9").length === 1 && toCt("ct2").length === 1, "two customers at once each get their own reply");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(0, 8).join("\n")); process.exit(1); }
