// v412 (PREMIUM 1c) The make-it-right card on Overview, and rescued reviews in the value report. Test Academy (a real
// client build, worker-client.mjs, Sydney time) gets a 2-star review from Jo Park (a customer asked for a review), so a
// private make-it-right email is waiting. GET /reviews lists it with the review it belongs to; Tess's Overview shows it
// inside Jo's review, with the public reply, Send private message (asks first) and Not now. A waiting message shows even
// when the review has no public draft. Once Tess sends it, it leaves Overview and the month's value counts one rescued
// review (its own line, in the monthly report too). A message she turns down isn't counted. Everything mocked in memory.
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

const acad = (await import(WC + "?rev412")).default, studio = (await import(W + "?rev412s")).default;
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
await call(acad, envA, "/value/settings", { plan_aud: 297 });

// 1. 2pm Sydney: Jo's 2-star review arrives, the make-it-right email is drafted and waits
REV.acad = [{ authorAttribution: { displayName: "Jo Park" }, rating: 2, text: { text: "The wait was long and nobody said sorry." }, publishTime: "2026-12-15T02:10:00Z", googleMapsUri: "https://www.google.com/maps/reviews/data=!4m8!1sJO" }];
await hour(acad, envA, "2026-12-15T03:00:00Z");
let rs = rescues();
assert(rs.length === 1 && rs[0].status === "pending", "A make-it-right email to Jo is waiting for Tess (" + rs.length + ")");

// 2. GET /reviews lists the waiting message with the review it belongs to
r = await call(acad, envA, "/reviews");
const R = r.j || {};
const w = (R.rescues || [])[0];
const joR = (R.replies || []).find((x) => x.author === "Jo Park");
assert(Array.isArray(R.rescues) && R.rescues.length === 1, "GET /reviews lists one waiting make-it-right message (" + JSON.stringify(R.rescues) + ")");
assert(w && rs[0] && w.action_id === rs[0].id && w.to === "Jo Park" && w.channel === "email" && w.message === rs[0].params.message && w.subject === rs[0].params.subject, "...naming the card, who it goes to, the subject and the exact words");
assert(w && joR && joR.key && w.key === joR.key && w.stars === 2 && /The wait was long/.test(w.text) && w.reply === joR.reply && /^https:\/\//.test(w.link), "...tied to Jo's review: the same key as its public reply, the stars, what Jo wrote and the review link");
assert(!JSON.stringify(R).match(/Studio Flow|\bTy\b/), "No Studio words or Ty in what Tess's Command returns");

// 3. Tess's Overview shows the waiting message next to Jo's review
const js = await (await acad.fetch(new Request("https://test-academy.test/app/app.js"), envA, ctx)).text();
const a = js.indexOf("// v410 review replies start"), b = js.indexOf("// v410 review replies end");
assert(a > 0 && b > a, "A client's app ships the reviews card");
const posts = []; let modalOk = true, modals = [];
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (x) => "&#" + x.charCodeAt(0) + ";");
const mk = () => { const kids = []; const e = { dataset: {}, style: {}, className: "", innerHTML: "", isConnected: true, children: kids, parentNode: null, querySelector: () => null,
  qs: {}, querySelectorAll: (sel) => { if (e.qs[sel]) return e.qs[sel]; const at = (sel.match(/^\[data-([a-z0-9-]+)\]$/) || [])[1]; if (!at) return []; const cam = at.replace(/-([a-z0-9])/g, (_, c) => c.toUpperCase()); const found = [...e.innerHTML.matchAll(new RegExp('data-' + at + '="(\\d+)"', "g"))].map((mm) => ({ dataset: { [cam]: mm[1] }, disabled: false })); return (e.qs[sel] = found); },
  prepend: (x) => { kids.unshift(x); x.parentNode = e; }, after: () => {}, removeChild: (x) => { kids.splice(kids.indexOf(x), 1); x.parentNode = null; } }; return e; };
const doc = { createElement: () => mk() };
const run = async (view, { inst = { custom: true }, data } = {}) => {
  const VIEWS = { today: async () => {}, home: async () => {} };
  const team = async (p, o) => { if (p === "/reviews") return data || (await call(acad, envA, "/reviews")).j; posts.push({ p, o }); return (await call(acad, envA, p, (o && o.body) || {})).j; };
  const f = new Function("VIEWS", "INST", "still", "pfoCheck", "team", "esc", "toast", "document", "navigator", "modal", js.slice(a, b) + "\nreturn VIEWS;")(VIEWS, inst, () => true, async () => false, team, esc, () => {}, doc, { clipboard: { writeText: async () => {} } }, async (m) => { modals.push(m); return modalOk; });
  const el = mk(); await f[view](el);
  return { el, box: el.children[0] || null };
};
let o = await run("home");
const H = (o.box && o.box.innerHTML) || "";
const joArt = H.split("<article").slice(1).find((x) => /Jo Park/.test(x)) || "";
assert(o.box && /NEW GOOGLE REVIEWS/.test(H) && /A private message to Jo Park is waiting for you/.test(H), "Tess's Overview leads with the private message waiting for her");
assert(/Private email to Jo Park, waiting for your approval/.test(joArt) && joArt.includes(esc(rs[0].params.message)) && joArt.includes(esc(rs[0].params.subject)), "...shown inside Jo's review, with the subject and the exact words");
assert(joArt.includes(esc(joR.reply)) && /Copy reply/.test(joArt) && /Reply on Google/.test(joArt) && /Send private message/.test(joArt) && /Not now/.test(joArt), "...next to the public reply (Copy reply, Reply on Google), with Send private message and Not now");
assert(/A private message only goes when you press Send/.test(H) && /Nothing is posted/.test(H) && !/Studio Flow|\bTy\b/.test(H), "...it says nothing goes until she presses Send, nothing is posted, and has no Studio words");
// a waiting message with no public draft still shows
o = await run("home", { data: { replies: [], rescues: R.rescues.map((x) => ({ ...x, reply: "" })) } });
assert(o.box && /Private email to Jo Park/.test(o.box.innerHTML) && !/Copy reply/.test(o.box.innerHTML), "A waiting message shows even when its review has no public reply draft");
o = await run("home", { data: { replies: [], rescues: [] } });
assert(!o.box, "Nothing waiting and no drafts: no card");
// Not now asks nothing and sends nothing when Tess cancels Send
o = await run("home");
let sendBtn = o.box.querySelectorAll("[data-v412-send]")[0];
modalOk = false; posts.length = 0;
await sendBtn.onclick();
assert(modals.length === 1 && /Send this private message to Jo Park\?/.test(modals[0].title) && modals[0].text.includes(rs[0].params.message) && !posts.length && !sent.length, "Send private message asks first, showing the words; cancelling sends nothing");
// Send: Tess says yes
modalOk = true;
o = await run("home");
sendBtn = o.box.querySelectorAll("[data-v412-send]")[0];
await sendBtn.onclick();
rs = rescues();
assert(posts.some((x) => x.p === "/actions/" + rs[0].id + "/approve") && rs[0].status === "done" && sent.length === 1 && sent[0].contactId === "ct1" && sent[0].type === "Email", "On her yes the private email goes to Jo once (" + sent.length + " sent, card " + rs[0].status + ")");
r = await call(acad, envA, "/reviews");
assert(r.j && Array.isArray(r.j.rescues) && !r.j.rescues.length, "...and it no longer shows as waiting");
assert(!posted.length, "Nothing is posted to Google");

// 4. The value report counts the rescued review
r = await call(acad, envA, "/value");
const line = (r.j.lines || []).find((l) => l.key === "rescue");
assert(r.j.rescued_reviews === 1 && line && line.count === 1 && /Unhappy reviews followed up privately to make it right/.test(line.label), "This month's value shows 1 unhappy review followed up privately (" + r.j.rescued_reviews + ")");
assert(!(r.j.lines || []).some((l) => l.key === "followup"), "...counted as a rescued review, not as an ordinary follow-up");

// 5. A second bad review whose message Tess turns down isn't counted
DBS["sb-acad.test"].team_settings.find((x) => x.key === "review_desk").value.asked.ct2 = { name: "Lee Ng", first_seen: OLD };
REV.acad = [{ authorAttribution: { displayName: "Jo Park" }, rating: 1, text: { text: "Still unhappy." }, publishTime: "2026-12-16T02:10:00Z" }, ...REV.acad];
const before = rescues().length;
await hour(acad, envA, "2026-12-16T03:00:00Z");
r = await call(acad, envA, "/reviews");
const waiting = (r.j.rescues || []);
// Jo was already written to this month, so no second message: nothing new waits
assert(rescues().length === before && !waiting.length, "Jo already got a make-it-right message this month, so a second bad review from Jo drafts no new one");
DBS["sb-acad.test"].team_actions.push({ id: "rsX", type: "ghl_followup", status: "pending", title: "Make it right with Kim Ray (3★ review)", department: "head_of_sales", params: { kind: "review_rescue", contact_id: "ct1", contact_name: "Kim Ray", channel: "email", send_type: "Email", subject: "Sorry", message: "Sorry Kim." }, created_at: "2026-12-16T03:00:00.000Z" });
r = await call(acad, envA, "/actions/rsX/reject", {});
r = await call(acad, envA, "/value");
assert(r.j.rescued_reviews === 1, "A make-it-right message Tess turned down isn't counted as rescued (" + r.j.rescued_reviews + ")");

// 6. On the 1st, the monthly value report names the rescued review
const t0 = tgs.length;
NOW = Z("2027-01-01T00:00:00Z");
r = await call(acad, envA, "/value/report", {});
const rep = tA().slice(t0).find((t) => /What Command did for you in December 2026/.test(t.text));
assert(rep && /Unhappy reviews followed up privately to make it right: 1/.test(rep.text), "December's value report on the 1st lists 1 unhappy review followed up privately");
const saved = (DBS["sb-acad.test"].team_reports || []).find((x) => x.subkind === "value_report");
assert(saved && /Unhappy reviews followed up privately to make it right: 1/.test(saved.body), "...and the saved report says the same");

// 7. Studio's own Today shows a waiting message too
o = await run("today", { inst: { custom: false }, data: { replies: [], rescues: [{ key: "lee ng|x", author: "Lee Ng", stars: 2, text: "Meh", link: "", reply: "", action_id: "rsS", to: "Lee Ng", channel: "sms", subject: "", message: "Sorry Lee." }] } });
assert(o.box && /Private text to Lee Ng, waiting for your approval/.test(o.box.innerHTML), "Studio's own Today shows a waiting make-it-right text");

console.log(n + " passed, " + bad + " failed");
if (bad) process.exit(1);
console.log("review-rescue-1c-v412 OK");
