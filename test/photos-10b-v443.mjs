// v443 (PREMIUM 10b) What the photo showed, where the owner looks. Test Academy (a real client build, worker-client.mjs).
// - Mia texts a photo of a dripping tap: once her reply card is saved, her GoHighLevel contact gets ONE note that starts
//   "Command photos" with one dated line ("Photo 23 Dec: A chrome mixer tap dripping from the spout..."), the date on
//   the client's own clock (Sydney). A second photo adds a second line to the SAME note, never a second note; at most 6
//   lines, the oldest drop off; a line the owner already has isn't added twice.
// - The card keeps the photo's link; GET /team/photo/<card id> hands the app the picture itself as data (fetched from
//   the message file host, checked as a real jpg); a card with no photo, a link that isn't a message file host, a file
//   that's gone, or an id that isn't a card are refused. The Today screen script asks for it and shows the line.
// - The Telegram card says what the photo showed.
// - When GoHighLevel can't list Mia's notes, nothing is written, and her card is still made.
// - A photo the AI couldn't make out, a shared reel, or a message with no photo: no note.
// - Studio's own Command: no photo note, and /team/photo isn't part of it.
// Fails on v442: no note is ever written and the card has no photo link.
import fs from "node:fs";
// Noon in Brisbane today, so the Telegram card isn't held by quiet hours whenever the suite runs
{ const RD = Date, d0 = new RD(), NOW = RD.UTC(d0.getUTCFullYear(), d0.getUTCMonth(), d0.getUTCDate(), 2, 0, 0); let tick = 0;
  globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW + tick++); } static now() { return NOW + tick++; } }; }
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DBS = {
  "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "phone_status", value: { ok: true, at: new Date().toISOString() } }] },
  "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }, { key: "inbox", value: { sms: "approve", ig: "approve", fb: "approve", chat: "approve" } }] }
};
const DB = DBS["sb-acad.test"];
let seq = 0;
const val = (r, k) => k.startsWith("params->>") ? (r.params || {})[k.slice(9)] : k.startsWith("metadata->>") ? (r.metadata || {})[k.slice(11)] : r[k];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|lte|lt|neq|in|like|is)\.(.*)$/); if (!m) return true; const x = String(val(r, k) ?? "");
  if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2];
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return x.startsWith(m[2].replace(/\*$/, "")); if (m[1] === "is") return m[2] === "null" ? val(r, k) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const LAST = {}, sent = [], tg = [], drafts = [], sees = [], leadAsks = [], fetched = [];
const NOTES = {}, NOTES_FAIL = new Set(), noteCalls = []; let noteSeq = 0;
let msgSeq = 0, SEE = "A chrome mixer tap dripping from the spout, with white limescale around its base.", seeCredit = true, LEAD = null;
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 1, 0, 1, 0, 0, 0xff, 0xd9]);
const PDF = new TextEncoder().encode("%PDF-1.4 not a picture at all");
const FILES = {
  "/msgsndr/loc-acad/media/tap.jpg": () => new Response(JPG, { headers: { "content-type": "image/jpeg" } }),
  "/msgsndr/loc-acad/media/tile.jpg": () => new Response(JPG, { headers: { "content-type": "image/jpeg" } }),
  "/msgsndr/loc-acad/media/gone.jpg": () => new Response("nope", { status: 404 }),
  "/msgsndr/loc-acad/media/huge.jpg": () => new Response(JPG, { headers: { "content-type": "image/jpeg", "content-length": String(6 * 1024 * 1024) } }),
  "/msgsndr/loc-acad/media/fake.jpg": () => new Response(PDF, { headers: { "content-type": "image/jpeg" } }),
  "/msgsndr/loc-acad/media/screen.png": () => new Response(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]), { headers: { "content-type": "image/png" } })
};
const say = (cid, text, att = []) => { LAST[cid] = { id: "m-" + cid + "-" + (++msgSeq), direction: "inbound", messageType: "TYPE_SMS", body: text, attachments: att, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
const CREDIT_ERR = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const D = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[path] || (D[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings" || path === "studio_command_records") { const i = t.findIndex((x) => (path === "team_settings" ? x.key === r.key : x.id === r.id)); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (host === "storage.googleapis.com" || host === "evil.example.com") { fetched.push(u); const f = FILES[u.split(host)[1]]; return f ? f() : new Response("no", { status: 404 }); }
  if (u.includes("services.leadconnectorhq.com")) {
    const path = u.split("services.leadconnectorhq.com")[1], [where, qs = ""] = path.split("?"), sp = new URLSearchParams(qs);
    if (where === "/contacts/upsert") return Response.json({ contact: { id: "alerts1" } });
    const nm = where.match(/^\/contacts\/(ct\w+)\/notes(?:\/([^/]+))?$/);
    if (nm) { const L = NOTES[nm[1]] || (NOTES[nm[1]] = []); noteCalls.push([m, nm[1]]);
      if (m === "GET") return NOTES_FAIL.has(nm[1]) ? new Response("busy", { status: 500 }) : Response.json({ notes: L });
      if (m === "POST") { const n = { id: "note" + (++noteSeq), body: body.body, dateAdded: new Date(Date.now() + noteSeq).toISOString() }; L.push(n); return Response.json({ note: n }); }
      if (m === "PUT") { const n = L.find((x) => x.id === decodeURIComponent(nm[2] || "")); if (n) n.body = body.body; return Response.json({ note: n || null }); }
      return Response.json({}); }
    if (where.startsWith("/conversations/search")) { const cid = sp.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = where.match(/^\/conversations\/cv-(ct\w+)\/messages$/);
    if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (where === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = where.match(/^\/contacts\/(ct\w+)$/);
    if (cm && m === "GET") return Response.json({ contact: { id: cm[1], firstName: { ct1: "Mia", ct2: "Noah", ct3: "Jo" }[cm[1]] || "Ash", phone: "+6141234567" + cm[1].slice(-1), tags: [] } });
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 });
  }
  if (u.includes("api.telegram.org")) { tg.push(String(body?.text || "")); return Response.json({ ok: true, result: { message_id: 100 + tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const s = JSON.stringify(body?.system || ""), usage = { input_tokens: 10, output_tokens: 10 };
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    const c0 = body?.messages?.[0]?.content;
    if (Array.isArray(c0) && c0.some((b) => b && b.type === "image")) {
      sees.push(body);
      if (!seeCredit) return Response.json(CREDIT_ERR, { status: 400 });
      return Response.json({ model: "claude-haiku-5-5", content: [{ type: "text", text: SEE }], stop_reason: "end_turn", usage: { input_tokens: 1234, output_tokens: 30 } });
    }
    if ((body?.tools || []).some((t) => t.name === "lead_check")) {
      const txt = JSON.stringify(body.messages); leadAsks.push(txt);
      const out = LEAD ? LEAD(txt) : { lead: true, needs_ty: false, why: "asking" };
      return Response.json({ model: "claude-haiku-5-5", content: [{ type: "tool_use", id: "t1", name: "lead_check", input: out }], stop_reason: "tool_use", usage });
    }
    drafts.push(typeof body?.system === "string" ? body.system : s);
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks for the photo! We can take a look.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?photos10b")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-acad.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test", PHONE_NO_RETRY: "1", GHL_TIMEOUT_MS: "500", BRAIN_QA: "off" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = async (k) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + k)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (w, e, cid) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + (await hookKey(e.STUDIO_TEST_KEY)), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: LAST[cid].body, attachments: LAST[cid].attachments }) }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const cards = (cid, D = DB) => (D.team_actions || []).filter((x) => x.type === "ghl_reply" && x.params?.contact_id === cid);
const G = "https://storage.googleapis.com/msgsndr/loc-acad/media/";

const note = (cid) => (NOTES[cid] || []).filter((x) => /^Command photos/.test(x.body || ""));
const pLines = (cid) => (note(cid)[0]?.body || "").split("\n").filter((l) => l.startsWith("- ")).map((l) => l.slice(2));
const today = new Intl.DateTimeFormat("en-AU", { timeZone: "Australia/Sydney", day: "numeric", month: "short" }).format(new Date()).replace(/\./g, "");

let r = await call(acad, env, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Plumbing and bathroom repairs in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney)");

// 1. Mia texts a photo: one dated line in one "Command photos" note on her contact
say("ct1", "Hi, can you fix this?", [G + "tap.jpg"]);
let t0 = tg.length;
r = await hook(acad, env, "ct1");
const c1 = cards("ct1")[0];
assert(c1 && c1.status === "pending" && /chrome mixer tap/.test(c1.params?.photo || ""), "Mia's reply card waits for the owner's OK and keeps what the photo showed (" + JSON.stringify(r.j).slice(0, 120) + ")");
assert(note("ct1").length === 1, "Mia's contact gets ONE note that starts \"Command photos\" (" + (NOTES.ct1 || []).length + " notes)");
assert(pLines("ct1").length === 1 && pLines("ct1")[0] === "Photo " + today + ": A chrome mixer tap dripping from the spout, with white limescale around its base.", "...with one dated line on the client's clock (" + JSON.stringify(pLines("ct1")) + ")");
assert(/You can edit it/.test(note("ct1")[0]?.body || ""), "...and says the owner can edit it");
assert(c1 && c1.params?.photo_url === G + "tap.jpg", "The card keeps the photo's link for its small picture");
assert(tg.slice(t0).some((x) => /The photo they sent<\/b> shows: A chrome mixer tap/.test(x)), "The Telegram card says what the photo showed (" + JSON.stringify(tg.slice(t0).join(" | ").slice(0, 200)) + ")");

// 2. The small picture: the server fetches it and hands it to the app as data
let f0 = fetched.length;
r = await call(acad, env, "/photo/" + encodeURIComponent(c1.id));
assert(r.s === 200 && r.j?.ok && r.j.type === "image/jpeg" && r.j.data === Buffer.from(JPG).toString("base64") && /chrome mixer tap/.test(r.j.seen || ""), "GET /team/photo/<card> gives the picture itself as data, with the line (" + r.s + " " + JSON.stringify(r.j).slice(0, 100) + ")");
assert(fetched.length - f0 === 1 && fetched[fetched.length - 1] === G + "tap.jpg", "...fetched from the message file host");
r = await call(acad, env, "/photo/nope-not-a-card");
assert(r.s === 404 && r.j?.ok === false, "An id that isn't a card: refused (" + r.s + ")");
r = await call(acad, env, "/photo/" + encodeURIComponent("../actions"));
assert(r.s === 400 || r.s === 404, "A made-up path: refused (" + r.s + ")");
DB.team_actions.push({ id: "tamper1", type: "ghl_reply", status: "pending", params: { contact_id: "ct99", photo: "A tap.", photo_url: "https://evil.example.com/a.jpg" } });
f0 = fetched.length;
r = await call(acad, env, "/photo/tamper1");
assert(r.s === 400 && fetched.length === f0, "A card whose link isn't a message file host: refused and never fetched (" + r.s + ")");
DB.team_actions.push({ id: "gone1", type: "ghl_reply", status: "pending", params: { contact_id: "ct98", photo: "A tap.", photo_url: G + "gone.jpg" } });
r = await call(acad, env, "/photo/gone1");
assert(r.s === 502 && r.j?.ok === false, "A photo that's gone: no picture, a plain error (" + r.s + ")");
DB.team_actions.push({ id: "other1", type: "ghl_email", status: "pending", params: { contact_id: "ct97", photo_url: G + "tap.jpg" } });
r = await call(acad, env, "/photo/other1");
assert(r.s === 404, "Only a reply card's photo is shown (" + r.s + ")");

// 3. A second photo: a second line in the SAME note
SEE = "A cracked white tile next to a shower drain.";
say("ct1", "And this one in the bathroom?", [G + "tile.jpg"]);
await hook(acad, env, "ct1");
assert(note("ct1").length === 1 && (NOTES.ct1 || []).length === 1, "Mia's second photo goes in the same note, never a second one");
assert(pLines("ct1").length === 2 && pLines("ct1")[1] === "Photo " + today + ": A cracked white tile next to a shower drain.", "...as a second line, the newest last (" + JSON.stringify(pLines("ct1")) + ")");
// the same line again (the same photo resent) isn't added twice
say("ct1", "Sorry, sent it again", [G + "tile.jpg"]);
await hook(acad, env, "ct1");
assert(pLines("ct1").length === 2, "The same line isn't added twice (" + pLines("ct1").length + ")");
// at most 6 lines, oldest drop off; the owner's own other notes are left alone
NOTES.ct20 = [{ id: "own1", body: "Owner note: gate code is round the back", dateAdded: "2026-01-01T00:00:00Z" }, { id: "cp1", body: "Command photos\nWhat the photos this customer sent showed, as Command saw them. You can edit it.\n- Photo 1 Dec: One.\n- Photo 2 Dec: Two.\n- Photo 3 Dec: Three.\n- Photo 4 Dec: Four.\n- Photo 5 Dec: Five.\n- Photo 6 Dec: Six.", dateAdded: "2026-12-06T00:00:00Z" }];
SEE = "A leaking pipe under a kitchen sink.";
say("ct20", "Can you fix this leak?", [G + "tap.jpg"]);
await hook(acad, env, "ct20");
assert(NOTES.ct20.length === 2 && NOTES.ct20[0].body === "Owner note: gate code is round the back", "The owner's own notes are left alone, no new note");
assert(pLines("ct20").length === 6 && pLines("ct20")[0] === "Photo 2 Dec: Two." && /A leaking pipe under a kitchen sink\.$/.test(pLines("ct20")[5]), "At most 6 lines: the oldest drops off (" + JSON.stringify(pLines("ct20")) + ")");

// 4. GoHighLevel can't list the notes: nothing written, the card is still made
NOTES_FAIL.add("ct21");
let w0 = noteCalls.filter(([m]) => m !== "GET").length;
say("ct21", "Can you fix this?", [G + "tap.jpg"]);
await hook(acad, env, "ct21");
assert(cards("ct21").length === 1 && /leaking pipe/.test(cards("ct21")[0].params?.photo || ""), "When the notes can't be read, the card is still made");
assert(noteCalls.filter(([m]) => m !== "GET").length === w0 && !note("ct21").length, "...and nothing is written to the contact");
NOTES_FAIL.delete("ct21");

// 5. No note: a photo the AI couldn't make out, a shared reel, no photo at all
SEE = "UNCLEAR";
say("ct22", "Can you fix this?", [G + "tap.jpg"]);
await hook(acad, env, "ct22");
assert(cards("ct22").length === 1 && !note("ct22").length && !cards("ct22")[0].params?.photo_url, "A photo the AI couldn't make out: no note, no picture link");
SEE = "A chrome mixer tap dripping from the spout.";
LEAD = () => ({ lead: false, needs_ty: false, why: "shared a reel" });
say("ct23", "https://www.instagram.com/reel/Cxyz123/", [G + "tap.jpg"]);
await hook(acad, env, "ct23");
LEAD = null;
assert(!note("ct23").length && !cards("ct23").length, "A shared reel: no note");
say("ct24", "Do you do Saturdays?", []);
await hook(acad, env, "ct24");
assert(cards("ct24").length === 1 && !note("ct24").length && !cards("ct24")[0].params?.photo_url, "A message with no photo: no note, no picture link");

// 6. The Today screen asks for the picture and shows the line
const js = await (await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/app/app.js"), env, ctx)).text();
assert(js.includes("'/photo/' + encodeURIComponent(a.id)") && js.includes("PHOTO THEY SENT") && js.includes("'data:' + d.type + ';base64,'"), "The Today screen shows the line and the small picture, as data from this Command");
try { new Function(js); assert(true, "The app script still parses"); } catch (e) { assert(false, "The app script still parses: " + e.message); }

// 7. Studio's own Command: no photo note, no /team/photo
const studio = (await import(W + "?photos10b-studio")).default;
const envS = { ...env, SUPABASE_URL: "https://sb-studio.test", STUDIO_TEST_KEY: "studio-key", PUBLIC_ORIGIN: "https://studioflowandsystems.app" }; delete envS.FLEET_TOKEN;
say("ct30", "Can you fix this?", [G + "tap.jpg"]);
await hook(studio, envS, "ct30");
assert(!note("ct30").length, "Studio's own inbox writes no photo note");
r = await call(studio, envS, "/photo/" + encodeURIComponent(c1.id));
assert(r.s === 404, "...and /team/photo isn't part of it (" + r.s + ")");

// 8. The client build carries it; no Studio words
const cli = fs.readFileSync(WC, "utf8");
assert(/function photoNoteSave/.test(cli) && /function photoRoute/.test(cli), "The client build carries the photo note and picture");
const mod = fs.readFileSync(new URL("../src/091-photos.mjs", import.meta.url), "utf8").split("\n").filter((x) => !/^\s*\/\//.test(x)).join("\n");
assert(!/Studio|\bTy\b|Brazel/.test(mod), "No Studio words in the photo module");

console.log(n + " passed, " + bad + " failed");
if (bad) { ce("errors seen:", errs.slice(-8).join("\n")); process.exit(1); }
