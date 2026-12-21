// v423 (PREMIUM 4a) Urgent words that reach the owner straight away. The owner lists words that mean "now" for their
// business in Settings › Brand & features › Urgent words (POST /api/v1/team/settings { urgent_words: { words } });
// an SMS, DM, email or website chat the inbox handles that has one of them sends ONE urgent Telegram to the owner (the
// Command's own linked chat), with who, what they wrote and their number, once per conversation, and the inbox still
// drafts its reply as normal. Client build (worker-client.mjs, Test Academy, everything mocked).
// Fails on v422: POST /settings ignores urgent_words and no message ever alerts.
import fs from "node:fs";
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, ] };
let seq = 0, oppPosts = 0;
const OPPS = [], LAST = {}, TG = [], GHL_POSTS = []; let TG_DOWN = false;
const PIPES = [
  { id: "pipe-other", name: "Partnerships (sales)", stages: [{ id: "po-1", name: "Intro", position: 0 }, { id: "po-2", name: "Contacted", position: 1 }] },
  { id: "pipe-main", name: "Course enquiries", stages: [{ id: "st-new", name: "New Lead", position: 0 }, { id: "st-contacted", name: "Contacted", position: 1 }, { id: "st-booked", name: "Booked", position: 2 }] }
];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|neq)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  return m[1] === "eq" ? val === m[2] : m[1] === "neq" ? val !== m[2] : val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const say = (cid, text, type = "TYPE_SMS") => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: type, body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    const prefer = String((init.headers && (init.headers.Prefer || init.headers.prefer || (init.headers.get && init.headers.get("Prefer")))) || "");
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = [];
      for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) { if (/ignore-duplicates/.test(prefer)) continue; t[i] = r; } else t.push(r); } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const path = u.split("services.leadconnectorhq.com")[1], [where, qs = ""] = path.split("?"), sp = new URLSearchParams(qs);
    if (m === "POST") GHL_POSTS.push({ where, body });
    if (where === "/contacts/upsert") return Response.json({ contact: { id: "alerts1" } });
    if (where === "/opportunities/pipelines") return Response.json({ pipelines: PIPES });
    if (where === "/opportunities/search") return Response.json({ opportunities: OPPS.filter((o) => (!sp.get("contact_id") || o.contactId === sp.get("contact_id"))) });
    if (where === "/opportunities/" && m === "POST") { oppPosts++; const o = { id: "opp" + oppPosts, ...body }; OPPS.push(o); return Response.json({ opportunity: o }); }
    const om = where.match(/^\/opportunities\/([A-Za-z0-9_-]+)$/);
    if (om) { const o = OPPS.find((x) => x.id === om[1]); if (o && m === "PUT") Object.assign(o, body); return o ? Response.json({ opportunity: o }) : new Response("{}", { status: 404 }); }
    if (where.startsWith("/conversations/search")) { const cid = sp.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = where.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/);
    if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    const cm = where.match(/^\/contacts\/([a-z0-9]+)$/);
    if (cm && m === "GET") return Response.json({ contact: { id: cm[1], firstName: cm[1] === "ct1" ? "Mia" : "Noah", lastName: cm[1] === "ct1" ? "Lane" : "Reid", phone: "+61412345678", tags: [] } });
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 });
  }
  if (u.includes("api.telegram.org")) { if (TG_DOWN) return new Response(JSON.stringify({ ok: false, description: "Bad Gateway" }), { status: 502 }); TG.push(body); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks for getting in touch! The January course starts on the 12th.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const w = (await import(ROOT + "worker-client.mjs?urgent4a")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", GHL_CALENDAR_ID: "cal-1", PUBLIC_ORIGIN: "https://academy.test", GHL_TIMEOUT_MS: "500", PHONE_NO_RETRY: "1", BRAIN_QA: "off" };
const settle = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); };
const go = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await settle(); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j: j || {}, t }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:academy-key")))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), env, ctx); await settle(); return r.status; };
const deals = (cid) => OPPS.filter((o) => o.contactId === cid);
const stored = () => (DB.team_settings.find((r) => r.key === "deals") || {}).value || {};

const r0 = await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, brief: "We run a 6-week Beginners Meditation course for $390.", modules: {} });
assert(r0.s === 200, "Test Academy client copy is set up");
const urgentTg = () => TG.filter((t) => t && /Urgent:/.test(String(t.text || "")));
const cards = (cid) => (DB.team_actions || []).filter((x) => x.type === "ghl_reply" && x.params?.contact_id === cid);

// No words yet: a flooded message is drafted as normal and nobody is pinged
say("ct1", "Help, my studio is flooded!");
await hook({ type: "InboundMessage", contactId: "ct1", messageType: "SMS", body: LAST.ct1.body });
assert(!urgentTg().length && cards("ct1").length === 1, "with no urgent words set, nothing alerts and the reply is drafted");

// The owner saves their urgent words (cleaned: trimmed, lower case, no duplicates, links and symbols taken out)
let p = await go("/api/v1/team/settings", { urgent_words: { words: ["  Flooded ", "flooded", "burst pipe", "", "<b>no power</b>"] } });
let st = await go("/api/v1/team/settings");
const saved = (st.j.settings.urgent_words || {}).words || [];
assert(p.s === 200 && JSON.stringify(saved) === JSON.stringify(["flooded", "burst pipe", "no power"]), "urgent words saved cleaned (" + JSON.stringify(saved) + ")");
assert(saved.length <= 3 && !saved.some((w) => /[<>]/.test(w)), "no markup kept in a saved word");
await go("/api/v1/team/settings", { urgent_words: { words: ["flooded", "burst pipe", "no power", "locked out"] } });

// A new SMS with an urgent word: one urgent Telegram to the owner's own chat, and the reply is still drafted
say("ct2", "Our hall is FLOODED, water everywhere. Is class still on? see www.example.com", "TYPE_SMS");
TG.length = 0;
await hook({ type: "InboundMessage", contactId: "ct2", messageType: "SMS", body: LAST.ct2.body });
let u = urgentTg();
assert(u.length === 1, "an SMS with an urgent word sends one urgent alert (" + u.length + ")");
assert(String(u[0].chat_id) === "7", "...to this Command's own linked chat, the owner (not Studio)");
assert(/Urgent: Noah Reid on SMS/.test(u[0].text) && /FLOODED, water everywhere/.test(u[0].text) && /Urgent word: flooded/.test(u[0].text) && /Ring them: \+61412345678/.test(u[0].text), "it says who, the channel, what they wrote, the word and the number to ring");
assert(!/www\.example\.com/.test(u[0].text), "a link in their message is made harmless in the alert");
assert(!/Studio|Ty\b/.test(u[0].text), "no Studio words in the alert");
assert(cards("ct2").length === 1 && cards("ct2")[0].status === "pending", "the inbox still drafts its reply as normal, waiting for approval");

// A second message in the same conversation doesn't alert again
say("ct2", "Sorry, the hall is still flooded, please call me");
TG.length = 0;
await hook({ type: "InboundMessage", contactId: "ct2", messageType: "SMS", body: LAST.ct2.body });
assert(!urgentTg().length, "a second urgent message in the same conversation doesn't alert again");

// An ordinary message doesn't alert; a word inside another word doesn't count
say("ct3", "Hi, when does the January course start? We're unflooded and keen!", "TYPE_INSTAGRAM");
TG.length = 0;
await hook({ type: "InboundMessage", contactId: "ct3", messageType: "Instagram", body: LAST.ct3.body });
assert(!urgentTg().length && cards("ct3").length === 1, "an ordinary message doesn't alert (and 'unflooded' isn't 'flooded'); its reply is drafted");

// A phrase over a DM at night still alerts (urgent ignores quiet hours), once
say("ct4", "We're locked   out of the studio and the class starts in 10 mins", "TYPE_FACEBOOK");
TG.length = 0;
await hook({ type: "InboundMessage", contactId: "ct4", messageType: "Facebook", body: LAST.ct4.body });
u = urgentTg();
assert(u.length === 1 && /on Facebook/.test(u[0].text) && /Urgent word: locked out/.test(u[0].text), "a phrase with extra spaces in a Facebook DM alerts once");

// Telegram can't be reached: the alert goes to the alert email instead, and isn't marked as sent to Telegram
env.ALERT_EMAIL = "tess@academy.test";
say("ct5", "There's a burst pipe in the car park, the road is closed", "TYPE_SMS");
TG_DOWN = true; TG.length = 0; GHL_POSTS.length = 0;
await hook({ type: "InboundMessage", contactId: "ct5", messageType: "SMS", body: LAST.ct5.body });
TG_DOWN = false;
const mail = GHL_POSTS.find((x) => x.where === "/conversations/messages" && /email/i.test(String(x.body && x.body.type)));
assert(mail && /Urgent: Noah Reid on SMS/.test(String(mail.body.subject || "") + String(mail.body.html || "")) && /burst pipe/.test(String(mail.body.html || "")), "with Telegram down, the urgent alert is emailed to the alert address");
assert(cards("ct5").length === 1, "...and the reply is still drafted");

// The alert is remembered per conversation in this Command's own database
const al = (DB.team_settings.find((r) => r.key === "urgent_alerts") || {}).value || {};
assert(Object.keys(al.items || {}).length === 3, "three conversations remembered as alerted (" + Object.keys(al.items || {}).length + ")");

// The owner's card ships in the client's app
const js = (await go("/app/app.js")).t;
for (const t of ["URGENT WORDS", "Save urgent words", "v423 urgent words card start"]) assert(js.includes(t), "the client's app ships the urgent words card: " + t);
const a = js.indexOf("\n", js.indexOf("v423 urgent words card start")), b = js.indexOf("v423 urgent words card end");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const { urgentCardHtml } = new Function("esc", js.slice(a, b) + "\nreturn { urgentCardHtml };")(esc);
assert(/On: 2 urgent words/.test(urgentCardHtml(["flooded", "no power"])) && /flooded\nno power<\/textarea>/.test(urgentCardHtml(["flooded", "no power"])), "the card shows the saved words, one per line");
assert(/Off: no urgent words yet/.test(urgentCardHtml([])), "...and says off when there are none");
assert(/ME\.role !== 'owner'\) return;\s*let s; try \{ s = \(await team\('\/settings'\)\)\.settings; \} catch \(e\) \{ return; \}\s*if \(!still\('brand', host\)\) return;\s*const box = document\.createElement\('section'\); box\.className = 'wf-glass'; box\.id = 'v423urgent'/.test(js), "the card is drawn for the owner only");
let parses = true; try { new Function(js); } catch (e) { parses = e.message; }
assert(parses === true, "the app's script still parses (" + parses + ")");
assert(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "no crashes" + (errs.length ? " (" + errs.find((e) => /TypeError|ReferenceError/.test(e)) + ")" : ""));
const mod = fs.readFileSync(ROOT + "src/085-urgent-words.mjs", "utf8").split("\n").filter((x) => !/^\s*\/\//.test(x)).join("\n");
assert(!/Studio|Ty\b|Brazel/.test(mod), "no Studio words in the urgent words module");
const cli = fs.readFileSync(ROOT + "worker-client.mjs", "utf8");
assert(/function urgentInbox/.test(cli), "client build carries urgent words");
console.log("urgent words 4a OK");
