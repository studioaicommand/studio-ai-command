// v501 (NICE 121) One note, not one a job, when Command's whole database is down as jobs are marked done. Before v501 each job
// sent the owner its own urgent "A review request couldn't be made". Now jobs marked done together are in one note, and anyone
// marked done in the next hour is added to that same Telegram message. Nobody is left out, and nobody is named twice.
// Client Command (Test Academy, Sydney) and Studio's own. Everything mocked in memory. Fails on v500.
import "./noon.mjs"; // 1pm in Sydney
import crypto from "node:crypto";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const mkDB = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms_live: true, sms: "auto", reviews: "auto", review_flow: "command", review_first: "on", review_link: "https://g.page/r/test-academy-review" } }], team_actions: [] });
const DBS = { "sb-acad.test": mkDB(), "sb-studio.test": mkDB() };
const DB = DBS["sb-acad.test"];
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const jm = k.match(/^(params|value|result)->>(.+)$/), val = jm ? (r[jm[1]] || {})[jm[2]] : r[k];
  const m = v.match(/^(eq|gte|lte|like|in|lt)\.(.*)$/s); if (!m) return true;
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(val ?? ""));
  if (m[1] === "lt") return String(val ?? "") < m[2];
  if (m[1] === "lte") return val != null && String(val) <= m[2];
  return m[1] === "eq" ? String(val ?? "") === m[2] : m[1] === "like" ? String(val ?? "").startsWith(m[2].replace(/\*$/, "")) : String(val ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const CONTACTS = {};
for (let i = 1; i <= 120; i++) CONTACTS["ct" + i] = { id: "ct" + i, firstName: "Cust" + i, lastName: "Lane", phone: "+61400000" + (100 + i), email: "c" + i + "@cust.test", tags: [] };
// The owner's Telegram chat as it reads now: message id -> text. pings: what made the phone buzz. edits: messages changed.
const CHAT = new Map(), pings = [], edits = [], sent = [], mails = []; let ids = 100;
// db: nothing in the database answers. ghl: nor does GoHighLevel. tag: GoHighLevel doesn't take the review tag. tgDown: nor does Telegram. hang: the next note never gets through. slow: ms the first change to a message takes.
const X = {}; const fix = () => { for (const k of Object.keys(X)) delete X[k]; };
const down = () => new Response('{"message":"upstream unavailable"}', { status: 503 });
const badReq = (d) => new Response(JSON.stringify({ ok: false, description: d }), { status: 400 });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = new URL(u).hostname;
  if (DBS[host]) { const db = DBS[host]; const ignore = /ignore-duplicates/.test(JSON.stringify(init.headers || {})); const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = db[path] || (db[path] = []); const qq = decodeURIComponent(qs);
    if (X.db) return down();
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: path === "studio_command_jobs" ? crypto.randomUUID() : "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = []; for (const r of rows) { const key = path === "team_settings" ? "key" : path === "studio_command_jobs" ? "idempotency_key" : path === "team_actions" ? "id" : null; const i = key && r[key] != null ? t.findIndex((x) => x[key] === r[key]) : -1; if (i >= 0) { if (ignore) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const p = new URL(u).pathname; let mm;
    if (p === "/conversations/messages" && m === "POST") { (body.html ? mails : sent).push(body); return Response.json({ messageId: "out" + (sent.length + mails.length) }); }
    if (p === "/contacts/upsert") return Response.json({ contact: { id: "ctowner" } });
    if ((mm = p.match(/^\/contacts\/(ct\d+)$/)) && m === "GET") return X.ghl ? down() : CONTACTS[mm[1]] ? Response.json({ contact: CONTACTS[mm[1]] }) : new Response('{"message":"Contact not found"}', { status: 404 });
    if (/^\/contacts\/ct\d+\/tags$/.test(p) && X.tag) return down();
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { const how = u.split("/").pop();
    if (X.tgDown) return new Response('{"ok":false,"description":"Bad Gateway"}', { status: 502 });
    if (how === "sendMessage" && X.hang) { X.hang = false; return new Promise(() => {}); } // never answers, as for a request Cloudflare has ended
    if (how === "sendMessage") { const id = ++ids; CHAT.set(id, body.text); pings.push({ id, chat: body.chat_id, text: body.text }); return Response.json({ ok: true, result: { message_id: id } }); }
    if (how === "editMessageText") { const wait = X.slow; X.slow = 0; if (wait) await new Promise((ok) => setTimeout(ok, wait)); // the first change is slow, so a later one could overtake it
      if (!CHAT.has(body.message_id)) return badReq("Bad Request: message to edit not found"); if (CHAT.get(body.message_id) === body.text) return badReq("Bad Request: message is not modified");
      CHAT.set(body.message_id, body.text); edits.push({ id: body.message_id, chat: body.chat_id, text: body.text }); }
    return Response.json({ ok: true, result: { message_id: body?.message_id || 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?s121")).default, studio = (await import(W + "?s121")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", BRAIN_QA: "off", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "40", ALERT_CHAT_ID: "7", REVIEW_GATHER_MS: "600" };
const env = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "locacad01", PUBLIC_ORIGIN: "https://test-academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", GHL_LOCATION_ID: "locstudio1", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const team = async (p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer acad-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); return r.status; };
let shift = 0; { const D0 = Date; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } }; }
const MIN = 6e4;
const keyOf = (e) => crypto.createHash("sha256").update("inbox:" + e.STUDIO_TEST_KEY).digest("hex").slice(0, 28);
const post = async (cid, w = acad, e = env) => w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + keyOf(e), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event: "review", contact_id: cid }) }), e, ctx);
// several jobs marked done, `gap` ms apart, all worked through
const jobs = async (cids, { gap = 0, w = acad, e = env } = {}) => { for (const c of cids) { await post(c, w, e); if (gap) await new Promise((ok) => setTimeout(ok, gap)); } await drain(); };
const NOTE = /review requests? couldn't be made|couldn't be made/;
const chat = () => [...CHAT.values()].filter((t) => NOTE.test(t)), buzz = () => pings.filter((p) => NOTE.test(p.text));
const has = (t, c) => new RegExp("detail/" + c + "\\b").test(t || ""), named = (t, c) => new RegExp("\\bCust" + c.slice(2) + " Lane\\b").test(t || "");
const clear = () => { CHAT.clear(); pings.length = edits.length = mails.length = 0; };
const later = (min) => { shift += min * MIN; };
const flat = (t) => String(t || "").replace(/https?:\S+/g, "").replace(/\s+/g, " ").slice(0, 420);

assert(await team("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Pottery classes in Sydney.", modules: {} }) === 200, "Test Academy's profile is saved on its client Command");
await setPlan(acad, env, env.PUBLIC_ORIGIN, "growth");

// 1. Three jobs marked done while the database is down: one note that names all three
clear(); X.db = true; await jobs(["ct1", "ct2", "ct3"], { gap: 100 });
let t = chat()[0];
assert(buzz().length === 1 && chat().length === 1, "three jobs marked done together with the database down: one note, one ping (" + buzz().length + ")");
assert(["ct1", "ct2", "ct3"].every((c) => has(t, c) && named(t, c)), "...that names all three, with a link to each (" + flat(t) + ")");
assert(/3 review requests couldn't be made/.test(t) && /Jobs were marked done/.test(t) && /isn't answering/.test(t) && /Nothing was sent/.test(t) && /any of them/.test(t), "...and says what happened and that nothing was sent");
assert(/Look here again/.test(t) && /next hour/.test(t) && /without another ping/.test(t), "...and that others may be added to it without a ping");
assert(!/Supabase|GHL |\b50\d\b|\bTy\b|[\u2013\u2014]/.test(t) && !sent.length, "...in plain words, and no customer was messaged");

// 2. Minutes later: added to the same message, no second ping
later(4); await jobs(["ct4"]); later(20); await jobs(["ct5"]);
t = chat()[0];
assert(buzz().length === 1 && chat().length === 1 && edits.length === 2, "jobs 4 and 24 minutes later: the same note, no more pings (" + [buzz().length, chat().length, edits.length].join(", ") + ")");
assert(/5 review requests/.test(t) && ["ct1", "ct2", "ct3", "ct4", "ct5"].every((c) => has(t, c)), "...with all five in it (" + flat(t) + ")");
later(2); await jobs(["ct4", "ct1"]);
assert(buzz().length === 1 && edits.length === 2 && (t.match(/detail\/ct4\b/g) || []).length === 1, "a second job for someone already in it: nothing new, and they're named once");
assert(edits.every((e) => String(e.chat) === "7"), "...changed in the owner's own chat");
// ...two close together, the first change slow to land: neither is lost
later(2); await jobs(["ct6"]); X.slow = 2500; await jobs(["ct7", "ct8"], { gap: 1500 });
t = chat()[0];
assert(chat().length === 1 && ["ct6", "ct7", "ct8"].every((c) => has(t, c)) && /8 review requests/.test(t), "two changes close together, the first one slow: the note still ends with everyone (" + flat(t).slice(0, 60) + ")");
// ...over an hour after the note went: a new one, because the owner was told to look for an hour
later(45); await jobs(["ct9"]);
assert(buzz().length === 2 && chat().length === 2 && has(chat()[1], "ct9") && !has(chat()[1], "ct1") && /<b>A review request couldn't be made/.test(chat()[1]), "over an hour after the note: a new note, with only the new one in it (" + buzz().length + ")");

// 3. Nobody is lost on the way
later(70); clear(); await jobs(["ct10"]); CHAT.clear(); later(3); await jobs(["ct11"]);
assert(buzz().length === 2 && chat().length === 1 && has(chat()[0], "ct11") && !has(chat()[0], "ct10"), "the owner deleted the note: the next person gets a note of their own");
later(70); clear(); X.tgDown = true; await jobs(["ct12", "ct13"]); const none = buzz().length; X.tgDown = false; later(3); await jobs(["ct14"]);
assert(!none && buzz().length === 1 && ["ct12", "ct13", "ct14"].every((c) => has(chat()[0], c)), "Telegram was down too: they're kept, and are in the next note (" + [none, buzz().length].join(", ") + ")");
// ...the webhook that was sending the note is cut off halfway: its customers go in the next one's
later(70); clear(); X.hang = true; await post("ct24"); await post("ct25"); for (let i = 0; i < 100 && X.hang; i++) await new Promise((ok) => setTimeout(ok, 50)); waits.length = 0; later(3); await jobs(["ct26"]);
assert(buzz().length === 1 && ["ct24", "ct25", "ct26"].every((c) => has(chat()[0], c)), "a note cut off halfway: its customers are in the next one's (" + buzz().length + ": " + flat(chat()[0]).slice(0, 60) + ")");
// ...GoHighLevel is down as well
later(70); clear(); X.ghl = true; await jobs(["ct15"]); X.ghl = false;
assert(buzz().length === 1 && has(chat()[0], "ct15") && !/undefined|null/.test(chat()[0]) && /A customer/.test(chat()[0]), "GoHighLevel can't say who it is: still told, with the link");
// ...Telegram down, the alert goes by email: it doesn't promise anyone will be added, and the next job gets its own
later(70); clear(); X.tgDown = true; const envM = { ...env, ALERT_EMAIL: "tess@academy.test" }; await jobs(["ct16", "ct17"], { e: envM }); const m1 = mails.length, h1 = String(mails[0]?.html || ""); later(5); await jobs(["ct18"], { e: envM }); await jobs(["ct18"], { e: envM }); X.tgDown = false;
assert(m1 === 1 && has(h1, "ct16") && has(h1, "ct17") && !/Look here again/.test(h1), "by email when Telegram is down: one email with both, and no promise to add to it (" + m1 + ")");
assert(mails.length === 2 && has(String(mails[1].html), "ct18") && !has(String(mails[1].html), "ct16"), "...the next job gets one email of its own, once (" + mails.length + ")");

// 4. Who shouldn't be asked isn't in it
later(70); clear(); CONTACTS.ct19.dnd = true; CONTACTS.ct20.tags.push("review-left"); CONTACTS.ct21.tags.push("ask-for-review"); delete CONTACTS.ct22; await jobs(["ct19", "ct20", "ct21", "ct22"]); const quiet = buzz().length; await jobs(["ct19", "ct23"]);
assert(!quiet && buzz().length === 1 && has(chat()[0], "ct23") && !["ct19", "ct20", "ct21", "ct22"].some((c) => has(chat()[0], c)), "opted out, already reviewed, already asked or deleted: the owner isn't told to ask them (" + quiet + ")");

// 5. A big day: at most 40 in a note, everyone in exactly one, and none too long for Telegram
later(70); clear(); const lots = Array.from({ length: 50 }, (_, i) => "ct" + (31 + i)); await jobs(lots); const all = chat();
assert(all.length === 2 && buzz().length === 2 && lots.every((c) => all.filter((x) => named(x, c)).length === 1) && all.every((x) => x.length < 3900 && /ask them yourself/.test(x)), "50 jobs: two notes, each person named in exactly one (" + all.map((x) => x.length).join(", ") + ")");

// 6. The database is back: asked as usual, and no note
later(70); clear(); fix(); sent.length = 0; later(2); await jobs(["ct90"]);
assert(sent.filter((x) => x.contactId === "ct90").length === 1 && !buzz().length, "the database is back: the customer is asked as usual and there's no note");
assert(!DB.team_settings.some((x) => /^review_later:/.test(x.key)), "...and nothing is left behind");

// 7. Studio's own Command (with the database down it still puts GoHighLevel's review tag on; this is when that's refused too): the
// same, and never mixed with a client's
clear(); X.db = true; X.tag = true; later(2); await Promise.all([jobs(["ct91", "ct92"], { w: studio, e: envS }), post("ct93")]); await drain(); fix();
const st = chat().find((x) => has(x, "ct91"));
assert(chat().length === 2 && has(st, "ct92") && !has(st, "ct93") && /look in Conversations before you ask/.test(st) && has(chat().find((x) => x !== st), "ct93"), "Studio's own Command: one note for its two, and a client's customer never in it (" + chat().length + ")");

console.log(`\n${n} passed, ${bad} failed`);
if (bad) { console.log(errs.slice(-12).join("\n")); process.exit(1); }
