// v512 (SHOULD 146) When a customer writes "stop", the owner's Telegram said "A contact asked not to be contacted" and never who,
// and with GoHighLevel not taking the tag it asked them to "open their contact" with no name or link to go by. Now the message and
// the activity record name them (from the webhook, the conversation, or their contact) and the message links to their contact.
// Client Commands and Studio's own, side by side. Everything mocked in memory. Fails on v511.
import "./noon.mjs"; // Telegram's quiet hours never decide this test
import crypto from "node:crypto";
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname, WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); };
globalThis.caches = undefined;

const C = {};
for (const [i, id] of ["up", "down", "both", "hang", "sweep", "read", "phone", "bare", "gone", "odd", "studio", "studiob"].entries()) C[id] = { id, chat: 71 + i, studio: id.startsWith("studio"), tag: 0, read: 0, dbDown: false, conv: {}, contact: { firstName: "Cust1", lastName: "Lane", phone: "+61400000101" },
  says: "Please stop texting me", pings: [], reads: 0, tags: [], db: { team_settings: [{ key: "telegram", value: { chat_id: 71 + i } }, { key: "inbox", value: { sms_live: true, sms: "approve" } }], team_actions: [], team_audit: [], agent_prospects: [] } };
C.studiob.db.agent_prospects.push({ id: "p1", business_name: "Midway Dental", ghl_contact_id: "ct1", status: "sent" });
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const jm = k.match(/^(params|value|result)->>(.+)$/), val = String((jm ? (r[jm[1]] || {})[jm[2]] : r[k]) ?? ""), m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/s); if (!m) return true;
  return m[1] === "in" ? m[2].replace(/^\(|\)$/g, "").split(",").includes(val) : m[1] === "eq" ? val === m[2] : m[1] === "like" ? val.startsWith(m[2].replace(/\*$/, "")) : m[1] === "lt" ? val < m[2] : m[1] === "lte" ? val <= m[2] : val >= m[2]; });
const never = (init) => new Promise((_, no) => { const end = () => no(new DOMException("aborted", "AbortError")); if (init.signal) init.signal.aborted ? end() : init.signal.addEventListener("abort", end); });
const oops = (s) => new Response(JSON.stringify({ message: s === 404 ? "Contact not found" : "upstream unavailable" }), { status: s });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const url = new URL(u), c = C[(url.hostname.match(/^sb-([a-z]+)\.test$/) || [])[1]];
  if (c) { if (c.dbDown) return oops(503);
    const db = c.db, ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})), [path, qs = ""] = u.split("/rest/v1/")[1].split("?"), t = db[path] || (db[path] = []);
    if (m === "GET") return Response.json(structuredClone(t.filter((r) => match(r, qs))));
    if (m === "POST") { const out = []; for (const b of [].concat(body)) { const r = { id: "id" + (++seq), created_at: new Date().toISOString(), ...b }, k = path === "team_settings" ? "key" : "id", at = t.findIndex((x) => x[k] === r[k]); if (at >= 0) { if (ignore) continue; t[at] = { ...t[at], ...r }; } else t.push(r); out.push(r); } return Response.json(structuredClone(out)); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qs)); rows.forEach((r) => Object.assign(r, body)); return Response.json(structuredClone(rows)); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qs)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (url.hostname === "services.leadconnectorhq.com") { const g = C[String(init.headers?.Authorization || "").replace("Bearer pit-", "")], p = url.pathname; if (!g) return oops(401);
    if (p === "/contacts/ct1/tags" && m === "POST") { if (g.tag === "hang") return never(init); if (g.tag) return oops(g.tag); g.tags.push(...body.tags); return Response.json({ tags: g.tags }); }
    if (p === "/contacts/ct1" && m === "GET") { g.reads++; if (g.read === "hang") return never(init); return g.read ? oops(g.read) : Response.json({ contact: { id: "ct1", tags: g.tags, ...g.contact } }); }
    if (p === "/conversations/search") return Response.json({ conversations: [{ id: "conv1", contactId: "ct1", lastMessageDate: Date.now() - 6e5, lastMessageDirection: "inbound", ...g.conv }] });
    if (p === "/conversations/conv1/messages") return Response.json({ messages: { messages: [{ id: "in1", direction: "inbound", messageType: "TYPE_SMS", body: g.says, dateAdded: new Date(Date.now() - 6e5).toISOString() }] } });
    return Response.json({}); }
  if (url.hostname === "api.telegram.org") { const g = Object.values(C).find((x) => u.includes("/bot12345678:" + x.id + "/")); if (g && /sendMessage/.test(u)) g.pings.push({ text: body.text, at: performance.now() }); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (url.hostname === "api.anthropic.com") return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };

const waits = [], ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const drain = async (l = waits) => { for (let i = 0; i < 30 && l.length; i++) await Promise.all(l.splice(0)); };
for (const c of Object.values(C)) {
  c.env = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-" + c.id + ".test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", BRAIN_QA: "off", PHONE_NO_RETRY: "1", ALERT_CHAT_ID: String(c.chat), STUDIO_TEST_KEY: c.id + "-key", GHL_TOKEN: "pit-" + c.id, GHL_LOCATION_ID: "loc" + c.id, TELEGRAM_BOT_TOKEN: "12345678:" + c.id,
    PUBLIC_ORIGIN: c.studio ? "https://studioflowandsystems.app" : "https://" + c.id + ".test", ...(c.studio ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
  c.w = (await import((c.studio ? W : WC) + "?" + c.id)).default;
  if (!c.studio) { await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/team/instance", { method: "POST", headers: { Authorization: "Bearer " + c.env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ business_name: c.id + " Pottery", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes.", modules: {} }) }), c.env, ctx); await drain(); await setPlan(c.w, c.env, c.env.PUBLIC_ORIGIN, "growth"); await drain(); }
  c.pings.length = 0; c.reads = 0; }
const NAMED = { full_name: "Cust1 Lane", first_name: "Cust1", last_name: "Lane", email: "ct1@cust.test", phone: "+61400000101" };
const stop = async (c, who) => { const own = [], key = crypto.createHash("sha256").update("inbox:" + c.env.STUDIO_TEST_KEY).digest("hex").slice(0, 28), at = performance.now();
  await c.w.fetch(new Request(c.env.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + key, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contact_id: "ct1", type: "SMS", message: { body: c.says, type: "SMS" }, ...who }) }), c.env, { waitUntil(p) { own.push(p); }, passThroughOnException() {} });
  await drain(own); c.took = (c.pings.at(-1)?.at || Infinity) - at; };
const ban = (c) => c.pings.map((p) => p.text).filter((t) => /asked not to be contacted/.test(t)), one = (c) => ban(c)[0] || "", flat = (t) => t.replace(/\s+/g, " ").slice(0, 330) || "no message";
const linkOf = (c) => "https://app.gohighlevel.com/v2/location/loc" + c.id + "/contacts/detail/ct1", act = (c) => c.db.team_audit.filter((a) => a.action === "opt_out_recorded").map((a) => a.summary).join(" | ");
const named = (c, who, m) => { assert(ban(c).length === 1 && one(c).includes("<b>" + who + " asked not to be contacted</b>") && !/A contact/.test(one(c)), m + " (" + flat(one(c)) + ")"); assert(one(c).includes(linkOf(c)), "...with a link to their contact in the business's own GoHighLevel"); };

C.down.tag = C.both.tag = 500; C.both.dbDown = true; C.hang.tag = C.hang.read = "hang";
C.read.contact = { firstName: "Jo", lastName: "Park" }; C.phone.contact = { phone: "+61400000109" }; C.bare.read = 500; C.gone.tag = C.gone.read = 404;
C.sweep.conv = { contactName: "Cust1 Lane" };
await Promise.all([stop(C.up, NAMED), stop(C.down, NAMED), stop(C.both, NAMED), stop(C.hang, {}), stop(C.read, {}), stop(C.phone, {}), stop(C.bare, {}), stop(C.gone, NAMED), stop(C.odd, { full_name: "<i>Bo</i> & " + "x".repeat(90) }), stop(C.studio, NAMED), stop(C.studiob, NAMED)]);

// 1. A named customer writes "stop"
named(C.up, "Cust1 Lane", "all well: the owner is told who");
assert(/Nothing to do/.test(one(C.up)) && !/Do not disturb/.test(one(C.up)) && /Please stop texting me/.test(one(C.up)), "...what they wrote, and that there's nothing to do");
assert(C.up.reads === 0, "...with no extra call to GoHighLevel when the message came with the name");
assert(/^Cust1 Lane opted out on sms: Please stop/.test(act(C.up)), "...and the activity record names them (" + act(C.up) + ")");
named(C.down, "Cust1 Lane", "GoHighLevel down: the owner is told who");
assert(/keep trying every hour/.test(one(C.down)) && /Do not disturb/.test(one(C.down)) && one(C.down).indexOf("Do not disturb") < one(C.down).indexOf("https://"), "...and what to do, with the link after it");
assert(/^Cust1 Lane opted out/.test(act(C.down)), "...and so does the activity record");
assert(!JSON.stringify(C.down.db.team_settings.filter((r) => r.key.startsWith("stop_tag:"))).includes("Lane"), "...the note kept for the hourly run still has no name in it");
named(C.both, "Cust1 Lane", "GoHighLevel and the database both down: the owner is told who");
assert(/couldn't mark them/.test(one(C.both)) && /Do not disturb/.test(one(C.both)), "...and to do it themselves");
// 2. The message comes without a name
named(C.read, "Jo Park", "no name in the message: it's read from their contact");
named(C.phone, "+61400000109", "a contact with no name: their phone number");
assert(ban(C.bare).length === 1 && /A contact asked/.test(one(C.bare)) && one(C.bare).includes(linkOf(C.bare)), "nothing to go by at all: the link still says who (" + flat(one(C.bare)) + ")");
assert(ban(C.hang).length === 1 && one(C.hang).includes(linkOf(C.hang)) && C.hang.took < 25e3 && C.hang.reads === 0, "GoHighLevel never answers: the owner is told in time, and it isn't asked for the name as well (" + (C.hang.took / 1000).toFixed(1) + "s)");
// 3. Edges
assert(/<b>Cust1 Lane asked/.test(one(C.gone)) && !/https:/.test(one(C.gone)), "a contact deleted from GoHighLevel: named, with no dead link");
assert(one(C.odd).includes("<b>&lt;i&gt;Bo&lt;/i&gt; &amp; xx") && !one(C.odd).includes("x".repeat(60)), "a name with code in it, or a very long one, can't break the message (" + flat(one(C.odd)) + ")");
// 4. The hourly check of the inbox, when the webhook never came
await C.sweep.w.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, C.sweep.env, ctx); await drain();
named(C.sweep, "Cust1 Lane", "found by the hourly check of the inbox: named from the conversation");
// 5. Studio's own Command
named(C.studio, "Cust1 Lane", "Studio's own: someone who isn't a prospect is named");
named(C.studiob, "Midway Dental", "...and a prospect still goes by their business");
assert(C.studiob.db.agent_prospects[0].status === "do_not_contact", "...and is marked do not contact, as before");
for (const c of [C.up, C.read, C.phone, C.sweep, C.studio, C.studiob]) assert(c.tags.includes("outreach-opted-out") && c.tags.includes("hold-do-not-send"), c.id + ": marked in GoHighLevel, as before");
// 6. The client guide
const guide = fs.readFileSync(new URL("../kit/CLIENT GUIDE - your Command.md", import.meta.url), "utf8");
assert(!/not their name/.test(guide) && /The message shows who it is and the words they wrote/.test(guide) && /The link in the message takes you to their contact/.test(guide), "the client guide says the message names them and links to their contact");

console.log(`\n${n} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
