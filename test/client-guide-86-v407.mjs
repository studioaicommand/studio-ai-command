// v407 (SHOULD 86, QA 20 Dec): the client guide matches what a client can hit, and the owner can switch deals off.
// (a) v390 makes and moves deals in the client's own GoHighLevel pipeline; the guide now says so and names the
//     owner's switch, Settings › Brand & features › Deals in your pipeline (Turn off deals / Turn on deals), which the
//     shipped app draws and POST /api/v1/team/settings { deals: { on } } saves, keeping the pipeline Command uses;
//     with it off a real reply makes no deal, and on again it makes one. (b) Settings › Upgrades and (c) the Gmail
//     watch (with "Not heard from Gmail since" and how to start it again) are in the guide, in the app's own words.
// Client build (worker-client.mjs, Test Academy, everything mocked). Fails on v406: the guide has none of it, and
// POST /settings ignores deals, so a reply still makes a deal after "off".
import fs from "node:fs";
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const guide = fs.readFileSync(ROOT + "kit/CLIENT GUIDE - your Command.md", "utf8");
let DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "deals", value: { pipeline_id: "pipe-main" } }] };
let seq = 0, oppPosts = 0;
const OPPS = [], LAST = {};
const PIPES = [
  { id: "pipe-other", name: "Partnerships (sales)", stages: [{ id: "po-1", name: "Intro", position: 0 }, { id: "po-2", name: "Contacted", position: 1 }] },
  { id: "pipe-main", name: "Course enquiries", stages: [{ id: "st-new", name: "New Lead", position: 0 }, { id: "st-contacted", name: "Contacted", position: 1 }, { id: "st-booked", name: "Booked", position: 2 }] }
];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|neq)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  return m[1] === "eq" ? val === m[2] : m[1] === "neq" ? val !== m[2] : val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++seq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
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
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Thanks for getting in touch! The January course starts on the 12th.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const w = (await import(ROOT + "worker-client.mjs?guide86")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", GHL_CALENDAR_ID: "cal-1", PUBLIC_ORIGIN: "https://academy.test", GHL_TIMEOUT_MS: "500", PHONE_NO_RETRY: "1", BRAIN_QA: "off" };
const settle = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); };
const go = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await settle(); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j: j || {}, t }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:academy-key")))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), env, ctx); await settle(); return r.status; };
const deals = (cid) => OPPS.filter((o) => o.contactId === cid);
const stored = () => (DB.team_settings.find((r) => r.key === "deals") || {}).value || {};

const r0 = await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, brief: "We run a 6-week Beginners Meditation course for $390.", modules: {} });
assert(r0.s === 200, "Test Academy client copy is set up");
const js = (await go("/app/app.js")).t;

// (a) deals: the guide names them and the owner's switch, in the app's own words
assert(/keeps your pipeline up to date/.test(guide) && !/Command reads your conversations and contacts, and drafts replies for you to approve\./.test(guide), "the guide's GoHighLevel line says Command also keeps your pipeline up to date");
assert(/## Deals in your pipeline/.test(guide) && /Contacted stage/.test(guide) && /moves it to Booked/.test(guide), "the guide has a Deals in your pipeline section: a real reply makes a deal at Contacted, a booking moves it to Booked");
assert(guide.includes("**Settings › Brand & features › Deals in your pipeline**") && guide.includes("**Turn off deals**") && guide.includes("**Turn on deals**"), "...and says how the owner turns deals off and on again");
for (const t of ["DEALS IN YOUR PIPELINE", "Turn off deals", "Turn on deals", "v407 deals card start"]) assert(js.includes(t), "the client's app ships the deals card text the guide names: " + t);
const a = js.indexOf("\n", js.indexOf("v407 deals card start")), b = js.indexOf("v407 deals card end");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const { dealsCardHtml } = new Function("esc", js.slice(a, b) + "\nreturn { dealsCardHtml };")(esc);
assert(/On: Command keeps your pipeline up to date/.test(dealsCardHtml(true)) && /data-deals-set="off">Turn off deals</.test(dealsCardHtml(true)), "the card, when on, says so and offers Turn off deals");
assert(/Off: Command leaves your pipeline alone/.test(dealsCardHtml(false)) && /data-deals-set="on">Turn on deals</.test(dealsCardHtml(false)) && /deals already there stay as they are/.test(dealsCardHtml(false)), "...and when off, says deals already there stay and offers Turn on deals");
assert(/ME\.role !== 'owner'\) return;\s*let s; try \{ s = \(await team\('\/settings'\)\)/.test(js), "the card is drawn for the owner only");

// the switch works: off saves only "on", keeps the pipeline Command uses, and stops deals; on starts them again
let st = await go("/api/v1/team/settings");
assert(st.s === 200 && !(st.j.settings.deals && st.j.settings.deals.on === false), "deals start on (nothing switched off)");
let p = await go("/api/v1/team/settings", { deals: { on: false } });
assert(p.s === 200 && stored().on === false && stored().pipeline_id === "pipe-main", "Turn off deals saves deals off and keeps the pipeline Command uses (" + JSON.stringify(stored()) + ")");
st = await go("/api/v1/team/settings");
assert(st.j.settings.deals && st.j.settings.deals.on === false, "...and the settings the card reads say off");
say("ct1", "Hi, is there still room in the January course? I'd love to join.");
assert(await hook({ type: "InboundMessage", contactId: "ct1", messageType: "SMS", body: LAST.ct1.body }) === 200, "the inbox webhook takes Mia's text");
assert(!deals("ct1").length && oppPosts === 0, "with deals off, Mia's real reply makes no deal (" + oppPosts + ")");
assert((DB.team_actions || []).some((x) => x.type === "ghl_reply" && x.params?.contact_id === "ct1"), "...and her reply is still drafted for approval");
await go("/api/v1/team/settings", { deals: { on: "no" } });
assert(stored().on === false, "a switch that isn't true or false changes nothing");
p = await go("/api/v1/team/settings", { deals: { on: true } });
assert(p.s === 200 && stored().on === true && stored().pipeline_id === "pipe-main", "Turn on deals saves deals on, pipeline kept");
say("ct2", "How much is the course and when does it start?");
await hook({ type: "InboundMessage", contactId: "ct2", messageType: "SMS", body: LAST.ct2.body });
assert(deals("ct2").length === 1 && deals("ct2")[0].pipelineId === "pipe-main" && deals("ct2")[0].pipelineStageId === "st-contacted", "on again, Noah's real reply makes one deal at Contacted in the pipeline Command uses");

// (b) Upgrades and (c) the Gmail watch are in the guide, in the app's own words
assert(guide.includes("**Settings › Upgrades**") && guide.includes("**Ask Studio Flow to switch this on**") && /Nothing switches on or is charged until you have agreed it with them\./.test(guide), "the guide explains Settings › Upgrades and that nothing switches on or is charged until agreed");
assert(js.includes("Ask Studio Flow to switch this on") && js.includes("Nothing switches on or is charged until you have agreed it with them."), "...in the same words the client's app shows");
assert(guide.includes("**Settings › Security › Gmail**") && guide.includes("**Not heard from Gmail since**") && guide.includes("**startCommandWatch**") && /Command never holds your Google password/.test(guide), "the guide explains the Gmail watch, the Not heard from Gmail since warning and how to start it again");
for (const t of ["Get told about your Gmail", "Not heard from Gmail since", "startCommandWatch", "quiet for 3 hours"]) assert(js.includes(t), "...and the client's app has the same: " + t);
assert(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "no crashes" + (errs.length ? " (" + errs.find((e) => /TypeError|ReferenceError/.test(e)) + ")" : ""));
console.log("1 passed, 0 failed");
