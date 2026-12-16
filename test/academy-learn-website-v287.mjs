// v287 (SHOULD 64) Test Academy on the client build: Get set up "Website: Command reads it to learn their services and
// FAQs". The owner's site is read once; what it says lands in the client's own knowledge and reaches the inbox, phone
// and website receptionist. A site that can't be read shows an error and keeps the knowledge Command already had.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker-client.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [] } };
const SITE = "<html><head><title>Test Academy</title></head><body><h1>Test Academy meditation school</h1><nav><a href='/courses'>Courses</a><a href='/faq'>FAQ</a></nav><p>" + "We teach meditation in Sydney. ".repeat(60) + "</p><h2>Courses</h2><p>Mindful Foundations, 8 weeks, $450.</p><h2>FAQ</h2><p>Do I need experience? No.</p></body></html>";
const KB = { clinic_name: "Test Academy", services: [{ name: "Mindful Foundations", price: "$450", description: "8 weeks" }], faqs: [{ q: "Do I need experience?", a: "No, beginners welcome." }], hours: "Mon-Fri 9-5" };
let siteDown = false, learnCalls = 0;
const sent = [], systems = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const convo = [{ id: "em1", direction: "inbound", messageType: "TYPE_EMAIL", body: "Hi, do you have a beginners meditation course starting in January? What does it cost?", meta: { email: { subject: "Beginners course" } }, dateAdded: new Date().toISOString() }];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "cv1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageType: "TYPE_EMAIL", lastMessageDate: Date.now() - 10 * 6e4 }] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out1" }); }
    if (u.includes("/contacts/ct1")) return Response.json({ contact: { id: "ct1", firstName: "Sam" } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.startsWith("https://academy-site.test")) { if (siteDown) return new Response("oops", { status: 500 }); return new Response(SITE, { headers: { "content-type": "text/html" } }); }
  if (u.includes("api.anthropic.com") && JSON.stringify(body?.tools || "").includes("save_front_desk")) { learnCalls++; return Response.json({ content: [{ type: "tool_use", id: "t1", name: "save_front_desk", input: KB }], stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 10 } }); }
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || ""); systems.push(s); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, yes, our beginners course starts in January.\n\nWould you like the dates?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?c")).default, studio = (await import(W + "?s")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "A meditation school.", modules: {} });
await setPlan(client, envC, "https://academy.test", "growth");
const learn = async () => go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { website: "https://academy-site.test", learn_website: true });
let r = await learn();
assert(r.s === 200 && r.j.learned && r.j.learned.services === 1 && r.j.learned.faqs === 1 && !r.j.learn_error, "Command reads the website and learns 1 service and 1 FAQ (" + JSON.stringify(r.j.learned || r.j.learn_error) + ")");
const kb = (DBS["sb-academy.test"].team_settings.find((x) => x.key === "instance_kb") || {}).value || {};
assert(JSON.stringify(kb).includes("Mindful Foundations"), "It's saved in the client's own knowledge");
const ph = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/phone/script", {});
assert(/Mindful Foundations/.test(ph.j.knowledge_base || ""), "The phone receptionist knows it");
systems.length = 0;
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/inbox-sweep", { force: true });
assert(systems.some((x) => /Mindful Foundations/.test(x)), "Inbox replies are written with it");
const wd = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/site-widget");
systems.length = 0;
await client.fetch(new Request("https://academy.test/api/v1/w/" + wd.j.key + "/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session: "sess123456789abc", messages: [{ role: "user", content: "What courses do you run?" }] }) }), envC, ctx);
assert(systems.join(" ").includes("Mindful Foundations"), "The website receptionist knows it too");
siteDown = true;
r = await learn();
const kb2 = (DBS["sb-academy.test"].team_settings.find((x) => x.key === "instance_kb") || {}).value || {};
assert(r.s === 200 && r.j.learn_error && !r.j.learned, "A site that won't load shows an error (" + r.j.learn_error + ")");
assert(JSON.stringify(kb2).includes("Mindful Foundations"), "…and keeps what Command already knew");
const studioRows = (DBS["sb-academy.test"].agent_demos || []).length;
assert(studioRows === 0, "Learning the client's own site doesn't create a Studio demo record on their Command");
console.log("learn website: all passed");
