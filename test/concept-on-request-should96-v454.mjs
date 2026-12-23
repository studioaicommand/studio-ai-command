// v454 (SHOULD 96) Homepage concepts are built when a prospect asks for one, not before. On Studio's own build
// (worker.mjs, everything mocked, "build on interest" on as it ships): a hunted business that opened its Growth Pack
// but never replied gets no concept from the hourly run (the Growth Pack re-approach no longer designs one for a
// "warm" business); a reply that asks for the concept ("Yes please, send the concept through") is remembered on the
// business and the next hourly run queues exactly one build for it, while a reply that doesn't ask ("Not interested,
// thanks", "Can you call me tomorrow?") builds nothing; a no-website business that replies asking gets its concept built from its Google profile
// and Ty is told; and when Ty adds businesses himself he can tick "Build their homepage concepts now". Fails on v453.
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const STUDIO = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const tg = [], anth = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => {
  if (v === "not.is.null") return r[k] != null; if (v === "is.null") return r[k] == null;
  const m = v.match(/^(eq|gte|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").map((x) => decodeURIComponent(x.replace(/^"|"$/g, ""))).includes(val); return val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
let clock = Date.parse("2026-12-15T00:05:00Z"); // Tue 15 Dec, 10:05am Brisbane
const RD = Date; globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } };
const ago = (d) => new Date(clock - d * 864e5).toISOString();
const TA = "a".repeat(40), TB = "b".repeat(40), TD = "d".repeat(40);
const DB = {
  team_settings: [{ key: "studio_build_budget", value: { builder: "api", on_interest: true, monthly_aud: 50, spent: {} } }, { key: "telegram", value: { chat_id: "42" } }],
  agent_demos: [
    { token: TA, prospect_id: "pA", business_name: "Keen Physio", website: "https://keen.test", vertical: "allied", quality: "good", kb: { clinic_name: "Keen Physio" }, views: 2, chats: 0, created_at: ago(40) },
    { token: TB, prospect_id: "pB", business_name: "Callback Dental", website: "https://nope.test", vertical: "dental", quality: "good", kb: { clinic_name: "Callback Dental" }, views: 1, chats: 0, created_at: ago(40) },
    { token: TD, prospect_id: "pD", business_name: "Cold Plumbing", website: "https://cold.test", vertical: "trades", quality: "good", kb: { clinic_name: "Cold Plumbing" }, views: 3, chats: 1, created_at: ago(40) }
  ],
  agent_prospects: [
    { id: "pA", business_name: "Keen Physio", website: "https://keen.test", email: "hi@keen.test", email_source_url: "https://keen.test/contact", ghl_contact_id: "ca", status: "sent", demo_token: TA, vertical: "allied", leak_report: {}, enrolled_at: ago(30), updated_at: ago(30) },
    { id: "pB", business_name: "Callback Dental", website: "https://nope.test", email: "hi@nope.test", email_source_url: "https://nope.test/contact", ghl_contact_id: "cb", status: "sent", demo_token: TB, vertical: "dental", leak_report: {}, enrolled_at: ago(30), updated_at: ago(30) },
    { id: "pC", business_name: "Quiet Barber", website: null, source: "no_website", email: "quietbarber@gmail.test", ghl_contact_id: "cc", status: "sent", demo_token: null, vertical: "beauty", location: "Noosa", phone: "0400 111 222", leak_report: { nosite: { kind: "none", stage: "queued", profile: "Quiet Barber, Noosa. 4.9 stars from 80 Google reviews. Men's cuts and fades.", maps_url: "https://maps.google.com/?cid=1" } }, enrolled_at: ago(5), updated_at: ago(5) },
    { id: "pD", business_name: "Cold Plumbing", website: "https://cold.test", email: "hi@cold.test", email_source_url: "https://cold.test/contact", ghl_contact_id: "cd", status: "sent", demo_token: TD, vertical: "trades", score: 9, leak_report: {}, enrolled_at: ago(30), updated_at: ago(30) }
  ],
  team_actions: [], team_reports: [], team_usage: [], team_memory: [], audit_log: [], team_audit: []
};
// GoHighLevel: three businesses wrote back by email; Cold Plumbing never did
const msg = (body) => ({ id: "m" + (++seq), direction: "inbound", messageType: "TYPE_EMAIL", body, dateAdded: new Date(clock - 30 * 6e4).toISOString() });
const MSGS = { ca: [msg("Yes please, send the concept through.")], cb: [msg("Thanks for the email. Can you call me tomorrow afternoon?")], cc: [msg("Sure, I'd love to see a homepage design for us")] };
const siteHits = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = [];
      for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : path === "agent_demos" ? t.findIndex((x) => x.token === r.token) : -1; if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const path = u.split("services.leadconnectorhq.com")[1], [where, qs = ""] = path.split("?"), sp = new URLSearchParams(qs);
    if (where === "/conversations/search") {
      const cid = sp.get("contactId");
      if (cid) return Response.json({ conversations: MSGS[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] });
      return Response.json({ conversations: Object.entries(MSGS).map(([cid, l]) => ({ id: "cv-" + cid, contactId: cid, lastMessageDate: Date.parse(l[0].dateAdded), lastMessageDirection: "inbound", lastMessageType: "TYPE_EMAIL", lastMessageBody: l[0].body })) });
    }
    const cvm = where.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/);
    if (cvm) return Response.json({ messages: { messages: MSGS[cvm[1]] || [] } });
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 });
  }
  if (u.includes("api.telegram.org")) { tg.push(String(body?.text || "")); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("api.anthropic.com")) { anth.push(body); return Response.json({ content: [{ type: "text", text: "Drafted a short, friendly answer for Ty to approve." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  if (/\/\/(cold|keen|nope)\.test/.test(u)) { siteHits.push(u); return new Response("<html><title>Biz</title><body>Hi</body></html>", { headers: { "content-type": "text/html" } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };

const SRC = readFileSync(STUDIO, "utf8");
const w = (await import(STUDIO)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studio.test", GHL_TIMEOUT_MS: "500", PHONE_NO_RETRY: "1", BRAIN_QA: "off" };
const go = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://studio.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j: j || {} }; };
const hour = async () => { clock += 36e5; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: clock }, env, ctx); for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); };
const P = (id) => DB.agent_prospects.find((p) => p.id === id);
const st = (k) => DB.team_settings.find((s) => s.key === k)?.value;
const designs = () => anth.filter((b) => (b.tools || []).some((t) => t.name === "save_site_design"));

// 1. Which replies ask for the concept (the same check the reply watch uses)
const m1 = SRC.match(/var CONCEPT_NO_RE[\s\S]*?\nfunction conceptAsked\([\s\S]*?\n}\n/);
assert(m1, "The reply watch has a check for a reply that asks for the homepage concept");
const asked = new Function(m1[0] + "\nreturn conceptAsked;")();
for (const t of ["Yes please, send the concept through.", "Sure, I'd love to see a homepage design for us", "Can you send me the mockup?", "yes please!", "Go ahead", "We'd like to have a look at the new website you mentioned"]) assert(asked(t) === true, "Asks for it: \u201C" + t + "\u201D");
for (const t of ["Not interested, thanks. Please don't send anything else.", "Please remove me from your list", "Who is this?", "Can you call me tomorrow?", "How much does a new website cost?", "We're happy with our current website, no thanks", "", "Not right now, maybe next year. I'd like to see the concept later"]) assert(asked(t) === false, "Doesn't ask for it: \u201C" + t + "\u201D");

// 2. The reply watch remembers who asked
let x = await go("/api/v1/team/replies/check", {});
assert(x.s === 200 && x.j.ok, "The reply watch runs");
assert(P("pA").status === "replied" && P("pB").status === "replied" && P("pC").status === "replied", "All three are marked replied, as before");
assert(P("pA").leak_report?.concept_ask?.at && P("pC").leak_report?.concept_ask?.at, "Keen Physio and Quiet Barber asked for their concept, and it's remembered on the business");
assert(!P("pB").leak_report?.concept_ask, "Callback Dental only asked for a call: nothing is remembered as an ask");
assert(!st("packbuild:" + TA) && !designs().length, "Nothing is built inside the reply watch itself");

// 3. The next hourly run: one build for each business that asked, none for anyone else
anth.length = 0; siteHits.length = 0;
await hour();
const pa = st("packbuild:" + TA);
assert(pa && pa.status === "requested" && pa.why === "reply" && (st("pack_build_queue")?.tokens || []).filter((t) => t === TA).length === 1, "Keen Physio's concept is queued once, marked as asked for in a reply");
assert(!st("packbuild:" + TB) && !(st("pack_build_queue")?.tokens || []).includes(TB), "Callback Dental's reply (asking for a call, not the concept) starts no build");
assert(P("pC").leak_report?.concept_ask?.done, "Quiet Barber's ask is acted on and marked done");
assert(tg.some((t) => /Quiet Barber asked for their homepage concept/.test(t)), "Ty is told Quiet Barber asked for their concept");
// 4. A hunted business that opened its pack but never replied: no concept
assert(!st("wsd:" + TD) && !st("packbuild:" + TD) && !(st("pack_build_queue")?.tokens || []).includes(TD), "Cold Plumbing (opened its pack, never replied) gets no concept");
assert(!designs().some((b) => /Cold Plumbing|cold\.test/.test(JSON.stringify(b.messages))) && !siteHits.some((u) => /cold\.test/.test(u)), "No homepage design is even started for Cold Plumbing");
assert(!DB.team_usage.some((r) => /website_demo_build/.test(JSON.stringify(r)) && /Cold|cold\.test/.test(JSON.stringify(r))), "No website_demo_build cost for a business that never asked");

// 5. Another hour: nothing is built twice
const q0 = JSON.stringify(st("pack_build_queue")); const tg0 = tg.filter((t) => /Quiet Barber asked/.test(t)).length;
await hour();
assert(JSON.stringify(st("pack_build_queue")) === q0 || !(st("pack_build_queue")?.tokens || []).filter((t) => t !== TA).length, "The next hour queues nothing new");
assert(tg.filter((t) => /Quiet Barber asked/.test(t)).length === tg0, "Quiet Barber's ask is acted on once");

// 6. Ty adding businesses himself: a concept only when he ticks the box
x = await go("/api/v1/team/prospects/add", { businesses: [{ business_name: "Ticked Dental", website: "ticked.test" }], vertical: "dental", concept: true });
const hunts = () => { for (const t of Object.values(DB)) for (const r of t) if (r && r.key === "hunts") return r.value || []; return []; };
const jt = hunts().find((j) => (j.candidates || []).some((c) => c.business_name === "Ticked Dental"));
assert(jt && jt.manual && jt.concept === true, "Ty ticked \u201CBuild their homepage concepts now\u201D: the job remembers it");
x = await go("/api/v1/team/prospects/add", { businesses: [{ business_name: "Plain Dental", website: "plain.test" }], vertical: "dental" });
const jp = hunts().find((j) => (j.candidates || []).some((c) => c.business_name === "Plain Dental"));
assert(jp && jp.manual && jp.concept === false, "Without the tick, no concept is built up front");
assert(/addConcept/.test(SRC) && /Build their homepage concepts now/.test(SRC), "The Add businesses form has the tick box");
assert(/on_interest && !\(job\.manual && job\.concept === true\) \? 0/.test(SRC), "The hunt builds up front only for Ty's ticked adds (or with build on interest switched off)");
console.log("concept on request (SHOULD 96): all passed");
process.exit(0);
