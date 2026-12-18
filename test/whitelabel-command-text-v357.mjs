// v357 (58b8b12) White-label: Studio's own rules inside Command's AI instructions never ship to a client.
// Before v357 every client's Command chat and voice was told it was "Ty Brazel's chief AI", that no-shows, referrals and
// review requests run through Studio's own GoHighLevel workflows ("SF | Sales | No-Show Recovery", "SF | Client | ..."),
// about Studio's cold outreach, prospect hunts and brand radar on www.studioflowandsystems.com, demo ty_ links, Studio's
// billing desk, the offers page, Ty's Mac and the cloud browser, and tools a client copy is never offered (R31). That text
// now lives in the Studio-only module 043f-studio-command-text, left out of a client's build.
// - The client build holds none of that text, and its module is a stub.
// - A client's Command chat (client build) gets plain wording: its own name and place, the owner's first name, the shared
//   rules (approvals, CRM hands, control with approval) and nothing about Studio's sales machine or Studio-only tools.
// - Studio's own Command (Studio build) still gets every one of Studio's rules, word for word.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const CLIENT = path.join(ROOT, "worker-client.mjs"), STUDIO = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CLIENT, "utf8");

// 1. The client build holds none of Studio's Command rules
const GONE = ["Ty Brazel's chief AI", "bookings are chased by the GHL workflow", "SF | Client | Referral Request", "SF | Client | Google Review Request", "missed Free Call and Audit bookings", "give the ty_ link (ty_site", "the billing desk (weekdays 9am) drafts", "cold outreach runs through Ty's GHL campaign", "or our own www.studioflowandsystems.com", "NICHE: there is NO main niche", "A receptionist accepting a demo is awaiting decision-maker", "use offers_catalog to read approved receptionist prices", "Command Chrome window on his Mac"];
for (const s of GONE) assert(!C.includes(s), "The client build doesn't contain \"" + s + "\"");
assert(C.includes("// 043f-studio-command-text: Studio Flow's own module, not part of a client's Command."), "Studio's Command rules module is a stub in the client build");

// 2. A client's Command chat and Studio's own, each on its own build
const HOSTS = ["syd", "studio"];
const DBS = Object.fromEntries(HOSTS.map((h) => ["sb-" + h + ".test", { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }]));
const asks = Object.fromEntries(HOSTS.map((h) => [h, []])); let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { const k = String(init.headers?.["x-api-key"] || ""); const h = HOSTS.find((x) => k.endsWith("-" + x)); if (h && body) asks[h].push(body); return Response.json({ content: [{ type: "text", text: "All quiet. Nothing waiting." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 5 } }); }
  if (u.includes("api.openai.com")) return Response.json({});
  return Response.json({}); };
globalThis.caches = undefined;

const W_ = { syd: (await import(CLIENT + "?cmdtext-syd")).default, studio: (await import(STUDIO + "?cmdtext-studio")).default }, ENV = {};
for (const h of HOSTS) ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
const call = async (h, p, b) => { waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const chat = async (h) => { asks[h].length = 0; const r = await call(h, "/api/v1/operator/chat", { message: "Anything waiting for me?" }); const b = asks[h].find((x) => Array.isArray(x.tools) && x.tools.length); return { r, b, sys: b ? (Array.isArray(b.system) ? b.system.map((x) => x.text || "").join("\n") : String(b.system || "")) : "" }; };

assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).s === 200, "Test Academy (client build) is set up");
const cl = await chat("syd");
assert(cl.r.s === 200 && cl.b && cl.sys.length > 2000, "Test Academy's Command chat answers and asks the AI with its instructions");
assert(/You are Test Academy Command: Tess's chief AI and the head of the AI executive team at Test Academy \(Sydney\)/.test(cl.sys), "Its identity line is Test Academy's own: Tess's chief AI at Test Academy (Sydney)");
for (const s of ["Ty Brazel", "Studio Flow", "studioflowandsystems", "SF | ", "No-Show Recovery", "Referral Request", "Google Review Request", "Free Call", "ty_ link", "ty_site", "billing desk", "Pay invoice", "cold outreach", "campaign_enrol", "health clinics", "prospect_hunt", "analyse_website", "query_prospects", "campaign_status", "call_list", "offers_catalog", "update_offers_page", "browser_task", "update_client", "update_offer", "open_in_chrome", "Command Link", "NICHE:", "lean_mode", "DEMO LINKS", "CALL OUTCOMES", "decision-maker"])
  assert(!cl.sys.includes(s), "Test Academy's AI instructions never mention \"" + s + "\"");
for (const s of ["APPROVALS: use command_status", "NO-SHOWS: Command only proposes rebooking messages for cancellations", "INBOX: Command sees every GHL conversation", "MONEY: never change prices, plans, refunds or charges yourself.", "YOUR SCREEN AND HANDS: you can put things on Tess's screen with show_on_screen", "CONTROL WITH APPROVAL", "CRM HANDS", "HONESTY:"])
  assert(cl.sys.includes(s), "Test Academy's AI still has the shared rule \"" + s.slice(0, 60) + "\"");
assert(!/\n\n\n\n/.test(cl.sys), "No empty gaps where Studio's rules were");

const st = await chat("studio");
assert(st.r.s === 200 && st.b, "Studio's own Command chat answers");
for (const s of ["You are Studio AI Command: Ty Brazel's chief AI and the head of his AI executive team at Studio Flow & Systems (Brisbane)", "NO-SHOWS: missed Free Call and Audit bookings are chased by the GHL workflow \"SF | Sales | No-Show Recovery\"", "NICHE: there is NO main niche", "AI COSTS: until money is coming in", "INBOX: Command sees every GHL conversation. The 'Customer replied' webhook hands each message over instantly, and an hourly sweep of the GHL inbox catches anything it missed, on Studio Flow and on every client Command.", "DEMO LINKS: whenever you give Ty a demo link", "BILLING: when a client's subscription payment fails", "REFERRALS: when a client leaves a Google review", "REVIEWS: Google review requests are sent by the GHL workflow", "OUTREACH: cold outreach runs through Ty's GHL campaign", "GROWTH: you can scan any business website yourself with analyse_website", "OFFERS: use offers_catalog", "YOUR SCREEN AND HANDS: you can put things on Ty's holo screen", "use browser_task: it works step by step in the Command Chrome window on his Mac", "CALL OUTCOMES: A receptionist accepting a demo"])
  assert(st.sys.includes(s), "Studio's own Command keeps \"" + s.slice(0, 70) + "\"");
assert(!/Test Academy|Tess/.test(st.sys), "Studio's prompt never carries the client's name");
console.log("whitelabel-command-text-v357: all passed");
