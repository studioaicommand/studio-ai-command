// v411 (PREMIUM 1b) Bad review rescue. Test Academy (a real client build, worker-client.mjs, Sydney time) has had its
// 9am review check for the day. At 2pm a new 2-star review from Jo Park (one of the customers asked for a review) and a
// 5-star one from Mia show up on Google. Within the hour Tess gets one urgent card for Jo's review with a calm public
// reply ready to paste (Copy, Reply on Google), Jo is tagged review-left, and a private make-it-right message to Jo is
// drafted as an approval card after it; nothing is sent to Jo and nothing is posted. Mia's review waits for the next
// morning's summary. Command looks again only every 2 hours, not at night, and never twice for one review. A bad review
// from someone who isn't a known customer gets the card with no private message. An alert held back by quiet hours goes
// on the next look. On Studio's own Command a make-it-right card is never sent by autopilot and never in an Approve all.
// Everything mocked in memory.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const ago = (h) => new RD(NOW - h * 36e5).toISOString();
const OLD = "2026-12-01T00:00:00.000Z";
const DBS = {
  "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 77 } }, { key: "inbox", value: { review_link: "https://g.page/r/test-academy/review" } }, { key: "review_desk", value: { asked: { ct1: { name: "Jo Park", first_seen: OLD } }, seen: {}, last_run: "2026-12-15", place_id: "PLACE_ACAD" } }], team_actions: [], team_usage: [] },
  "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 88 } }, { key: "autopilot", value: { on: true, batch: true, list_hours: [12], streak_to_auto: 10, delay_min: 120, kinds: { "ghl_followup:review_rescue": { level: "auto", streak: 12 }, "ghl_followup:review_chase": { level: "ask", streak: 1 } } } }], team_actions: [], team_usage: [] }
};
let seq = 0;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|neq|in|is)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const REV = { acad: [], studio: [] };
const tgs = [], ais = [], sent = [], tagged = [], posted = []; const reads = { acad: 0 };
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const errs = []; console.error = ((ce) => (...a) => { errs.push(a.join(" ")); if (/^FAIL:/.test(String(a[0]))) ce(...a); })(console.error);
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  const who = JSON.stringify(init.headers || {}).includes("gk-studio") || u.includes("loc-studio") || JSON.stringify(body || {}).includes("loc-studio") ? "studio" : "acad";
  if (u.includes("places.googleapis.com")) {
    if (m === "POST" && !u.includes(":searchText")) posted.push(u);
    if (u.includes(":searchText")) return Response.json({ places: [{ id: "PLACE_ACAD", displayName: { text: "Test Academy" } }] });
    if (u.includes("/places/PLACE_ACAD")) reads.acad++;
    return Response.json({ rating: 4.4, userRatingCount: 22, reviews: REV[who] }); }
  if (u.includes("leadconnectorhq.com")) {
    if (u.includes("/contacts/search")) return Response.json(who === "acad" ? { contacts: [{ id: "ct1", firstName: "Jo", lastName: "Park", email: "jo@x.test", tags: ["ask-for-review"] }], total: 1 } : { contacts: [], total: 0 });
    if (/\/contacts\/ct\d+\/tags/.test(u) && m === "POST") { tagged.push({ u, body }); return Response.json({ tags: body?.tags || [] }); }
    if (/\/contacts\/ct1$/.test(u.split("?")[0])) return Response.json({ contact: { id: "ct1", firstName: "Jo", lastName: "Park", email: "jo@x.test", tags: ["ask-for-review"] } });
    if (/\/contacts\/ct9$/.test(u.split("?")[0])) return Response.json({ contact: { id: "ct9", firstName: "Lee", lastName: "Ng", phone: "+61400000009", tags: [] } });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "m" + sent.length }); }
    if (m !== "GET") posted.push(u);
    return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [] }); }
  if (u.includes("mybusiness") || u.includes("businessprofile")) { posted.push(u); return Response.json({}); }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tgs.push({ who: u.includes("tg-studio") ? "studio" : "acad", text: body?.text || "", kb: body?.reply_markup?.inline_keyboard || null, at: NOW }); return Response.json({ ok: true, result: { message_id: tgs.length } }); }
  if (u.includes("api.anthropic.com")) {
    const sys = typeof body.system === "string" ? body.system : JSON.stringify(body.system || ""); const msg = JSON.stringify(body.messages || []);
    if (/public reply from/.test(sys)) { ais.push({ kind: "public", sys, msg });
      const reply = /Jo Park/.test(msg) ? "Sorry your visit wasn't what you hoped, Jo. Please get in touch with us directly so we can make it right." : /Rae Quinn/.test(msg) ? "Sorry to hear this, Rae. Please contact us directly so we can help." : /Kim Ray/.test(msg) ? "Thanks Kim, sorry it fell short. Please get in touch so we can help." : /Mia Lane/.test(msg) ? "Thanks so much Mia, we're glad you enjoyed it!" : "Thank you for the review!";
      return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply }) }], stop_reason: "end_turn", usage: { input_tokens: 300, output_tokens: 40 } }); }
    if (/private message/.test(sys)) { ais.push({ kind: "private", sys, msg });
      return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Subject: I'm sorry about your visit\n\nHi Jo,\n\nI'm so sorry your visit wasn't what you hoped, and thank you for telling us. Would you be open to a quick chat so we can make it right?\n\nTess", handoff: false }) }], stop_reason: "end_turn", usage: { input_tokens: 300, output_tokens: 60 } }); }
    return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;

const acad = (await import(WC + "?rev411")).default, studio = (await import(W + "?rev411s")).default;
const bse = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "ghl", SEAL_KEY: "a".repeat(64) };
const envA = { ...bse, STUDIO_TEST_KEY: "acad-key", SETUP_TOKEN: "setup-acad", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", PUBLIC_ORIGIN: "https://test-academy.test", TELEGRAM_BOT_TOKEN: "tg-acad", GHL_LOCATION_ID: "loc-acad", GOOGLE_PLACES_KEY: "gk-acad" };
const envS = { ...bse, STUDIO_TEST_KEY: "studio-key", SUPABASE_URL: "https://sb-studio.test", PUBLIC_ORIGIN: "https://studioflowandsystems.app", TELEGRAM_BOT_TOKEN: "tg-studio", GHL_LOCATION_ID: "loc-studio" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, env, p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await drain(); };
const desk = (h) => (DBS[h].team_settings.find((x) => x.key === "review_desk") || {}).value || {};
const rescues = () => (DBS["sb-acad.test"].team_actions || []).filter((a) => a.params && a.params.kind === "review_rescue");
const btn = (c, txt) => (c && c.kb || []).flat().find((b) => b.text === txt);
const tA = () => tgs.filter((t) => t.who === "acad");

NOW = Z("2026-12-15T01:00:00Z");
let r = await call(acad, envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time)");

// 1. 2pm Sydney (03:00 UTC, daylight saving): the 9am check already ran today; a bad review and a good one arrive
REV.acad = [
  { authorAttribution: { displayName: "Jo Park" }, rating: 2, text: { text: "The wait was long and nobody said sorry." }, publishTime: "2026-12-15T02:10:00Z" },
  { authorAttribution: { displayName: "Mia Lane" }, rating: 5, text: { text: "Lovely teachers." }, publishTime: "2026-12-15T02:20:00Z", googleMapsUri: "https://www.google.com/maps/reviews/data=!4m8!1sMIA" }
];
let t0 = tgs.length;
await hour(acad, envA, "2026-12-15T03:00:00Z");
assert(reads.acad === 1, "At 2pm Command takes one quick look at Test Academy's Google reviews (" + reads.acad + " reads)");
const jo = desk("sb-acad.test").replies && Object.values(desk("sb-acad.test").replies).find((x) => x.author === "Jo Park");
const alert = tA().slice(t0).find((t) => /2-star Google review from Jo Park/.test(t.text));
assert(!!alert, "Tess gets an urgent card for Jo's 2-star review straight away, not at tomorrow's 9am check");
assert(jo && alert && alert.text.includes(jo.reply) && /The wait was long/.test(alert.text), "...showing what Jo wrote and a calm public reply ready to paste");
assert(alert && btn(alert, "📋 Copy reply") && btn(alert, "📋 Copy reply").copy_text.text === jo.reply && btn(alert, "Reply on Google") && /^https:\/\//.test(btn(alert, "Reply on Google").url), "...with a Copy reply button and a Reply on Google link");
assert(alert && /Nothing is posted/.test(alert.text) && /nothing is sent until you approve/.test(alert.text), "...and says nothing is posted and the private message waits for her approval");
assert(alert && !/Studio Flow|\bTy\b/.test(alert.text), "No Studio words or Ty on Tess's card");
assert(!tA().slice(t0).some((t) => /Mia Lane/.test(t.text)) && !Object.keys(desk("sb-acad.test").seen || {}).some((k) => /^mia lane/.test(k)), "Mia's 5-star review isn't announced yet: it waits for the morning summary");
assert(tagged.some((x) => /\/contacts\/ct1\/tags/.test(x.u) && (x.body?.tags || []).includes("review-left")), "Jo is tagged review-left, so the review reminder won't go to Jo");
let rs = rescues();
assert(rs.length === 1 && rs[0].status === "pending" && rs[0].params.contact_id === "ct1" && rs[0].params.channel === "email" && /make it right/i.test(rs[0].params.message), "A private make-it-right email to Jo is drafted as one approval card, waiting (" + rs.length + ")");
const apIdx = tA().findIndex((t) => (t.kb || []).flat().some((b) => b.callback_data === "ap:" + (rs[0] && rs[0].id)));
assert(apIdx >= 0 && apIdx > tA().indexOf(alert), "The make-it-right card comes to Tess's Telegram with Approve and Reject, after the review card");
assert(!sent.length && !posted.length, "Nothing is sent to Jo and nothing is posted to Google or GoHighLevel (" + sent.length + " sent, " + posted.join(", ") + ")");
const priv = ais.filter((a) => a.kind === "private");
assert(priv.length === 1 && /Tess/.test(priv[0].sys) && !/Studio Flow|\bTy\b/.test(priv[0].sys.replace(/TY \(THE OWNER\)/g, "")), "The private message is written as Tess, with no Studio words or Ty");
assert(priv.length === 1 && /never offer a refund, discount/i.test(priv[0].sys) && /Never ask them to change or remove the review/.test(priv[0].sys), "...and never offers a refund or asks Jo to change the review");

// 2. Command looks every 2 hours, never twice for one review
await hour(acad, envA, "2026-12-15T04:00:00Z");
assert(reads.acad === 1, "At 3pm Command doesn't look again (every 2 hours)");
t0 = tgs.length;
await hour(acad, envA, "2026-12-15T05:00:00Z");
assert(reads.acad === 2, "At 4pm it looks again");
assert(!tA().slice(t0).some((t) => /Jo Park/.test(t.text)) && rescues().length === 1 && ais.filter((a) => a.kind === "private").length === 1, "...and Jo's review gets no second card, draft or message");
const r10 = reads.acad;
await hour(acad, envA, "2026-12-15T10:00:00Z"); await hour(acad, envA, "2026-12-15T11:00:00Z"); await hour(acad, envA, "2026-12-15T15:00:00Z");
assert(reads.acad === r10, "No quick looks at night (9pm to 7am Sydney)");

// 3. 9am next day: the normal check reports Mia, not Jo again
t0 = tgs.length;
await hour(acad, envA, "2026-12-15T22:00:00Z");
assert(desk("sb-acad.test").last_run === "2026-12-16", "The 9am check runs as usual");
const sum = tA().slice(t0).find((t) => /New Google review/.test(t.text));
assert(sum && /Mia Lane/.test(sum.text) && !/Jo Park/.test(sum.text), "The morning summary has Mia's review and doesn't repeat Jo's");
assert(tA().slice(t0).some((t) => /Reply ready for Mia Lane/.test(t.text)) && !tA().slice(t0).some((t) => /Jo Park/.test(t.text)) && rescues().length === 1, "Mia gets her reply card; nothing more about Jo");

// 4. A bad review from someone who isn't a known customer: the card, no private message
REV.acad = [{ authorAttribution: { displayName: "Rae Quinn" }, rating: 1, text: { text: "Not for me." }, publishTime: "2026-12-16T02:30:00Z" }, ...REV.acad];
t0 = tgs.length;
await hour(acad, envA, "2026-12-16T03:00:00Z");
const rae = tA().slice(t0).find((t) => /1-star Google review from Rae Quinn/.test(t.text));
assert(rae && /Sorry to hear this, Rae/.test(rae.text) && !/one of your customers/.test(rae.text), "Rae's 1-star review gets the card with a public reply and no customer line");
assert(rescues().length === 1, "No private message is drafted for someone Command can't match to a customer");

// 5. An alert held back by quiet hours goes on the next look
REV.acad = [{ authorAttribution: { displayName: "Kim Ray" }, rating: 3, text: { text: "It was ok, a bit rushed." }, publishTime: "2026-12-16T19:30:00Z" }, ...REV.acad];
t0 = tgs.length;
await hour(acad, envA, "2026-12-16T20:00:00Z"); // 7am Sydney is 6am in Brisbane, where Telegram's quiet hours are kept
assert(!tA().slice(t0).some((t) => /Kim Ray/.test(t.text)), "At 7am Sydney the card for Kim's 3-star review is held by quiet hours");
await hour(acad, envA, "2026-12-16T22:00:00Z");
assert(tA().slice(t0).filter((t) => /3-star Google review from Kim Ray/.test(t.text)).length === 1, "...and it reaches Tess once, on the next look");
assert(!sent.length && !posted.length, "Still nothing sent to any customer or posted anywhere");

// 6. Studio's own Command: never on autopilot, never in an Approve all
DBS["sb-studio.test"].team_actions.push(
  { id: "rsA", type: "ghl_followup", status: "pending", title: "Make it right with Lee Ng (2★ review)", params: { kind: "review_rescue", contact_id: "ct9", contact_name: "Lee Ng", channel: "sms", send_type: "SMS", message: "Sorry Lee, can we make it right?" }, result: { auto_at: "2026-12-15T00:00:00.000Z" }, created_at: "2026-12-15T00:00:00.000Z" },
  { id: "rsB", type: "ghl_followup", status: "pending", title: "Make it right with Lee Ng (2★ review)", params: { kind: "review_rescue", contact_id: "ct9", contact_name: "Lee Ng", channel: "sms", send_type: "SMS", message: "Sorry Lee, could we talk?" }, created_at: "2026-12-15T00:01:00.000Z" },
  { id: "chA", type: "ghl_followup", status: "pending", title: "Review nudge to Sam (one only)", params: { kind: "review_chase", contact_id: "ct8", contact_name: "Sam", channel: "sms", send_type: "SMS", message: "Hi Sam" }, created_at: "2026-12-15T00:02:00.000Z" },
  { id: "chB", type: "ghl_followup", status: "pending", title: "Review nudge to Ann (one only)", params: { kind: "review_chase", contact_id: "ct7", contact_name: "Ann", channel: "sms", send_type: "SMS", message: "Hi Ann" }, created_at: "2026-12-15T00:03:00.000Z" }
);
const nSent = sent.length;
await hour(studio, envS, "2026-12-16T02:00:00Z"); // 12pm Brisbane: autopilot's tick and the decision list
const rsA = DBS["sb-studio.test"].team_actions.find((a) => a.id === "rsA");
assert(rsA.status === "pending" && !sent.slice(nSent).some((x) => x && x.contactId === "ct9"), "On Studio's own Command a make-it-right message is never sent by autopilot, even with that kind set to automatic");
const apl = (DBS["sb-studio.test"].team_settings.find((x) => x.key === "ap_list") || {}).value || {};
assert(Array.isArray(apl.ids) && apl.ids.includes("chA") && !apl.ids.includes("rsB"), "...and it's never in a one-tap Approve all (" + JSON.stringify(apl.ids) + ")");

console.log(n + " passed, " + bad + " failed");
if (bad) process.exit(1);
console.log("review-rescue-1b-v411 OK");
