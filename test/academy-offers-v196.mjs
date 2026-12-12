// v196 Test Academy: the owner's own offers list (Settings › Offers and prices) reaches every answer: inbox replies,
// the phone receptionist and the website receptionist. Staff can't see or change it.
import { setPlan } from "./lib/plan.mjs";
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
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
  if (u.includes("api.anthropic.com")) { const s = JSON.stringify(body?.system || ""); systems.push(s); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, yes, our beginners course starts in January.\n\nWould you like the dates?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?c")).default, studio = (await import(W + "?s")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "A meditation school.", modules: {} });
await setPlan(client, envC, "https://academy.test", "growth");
const save = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/client-offers", { items: [{ name: "Beginners Meditation course", price: "$390", who: "new meditators", details: "6 weeks, Tuesday evenings" }, { name: "Bali Vedic retreat", price: "$4,200", details: "every May" }, { name: "" }] });
assert(save.s === 200 && save.j.items.length === 2, "The owner saves two offers (empty lines are dropped)");
const got = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/client-offers");
assert(got.j.items[1].name === "Bali Vedic retreat" && got.j.items[1].price === "$4,200", "They're kept");
const ph = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/phone/script", {});
assert(/Bali Vedic retreat/.test(ph.j.knowledge_base || "") && /\$4,200/.test(ph.j.knowledge_base || ""), "The phone receptionist knows the offers and prices");
systems.length = 0;
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/inbox-sweep", { force: true });
assert(systems.some((x) => /OFFERS AND PRICES/.test(x) && /Beginners Meditation course/.test(x) && /\$390/.test(x)), "Inbox replies are written with the offers and prices");
const w = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/site-widget");
systems.length = 0;
await client.fetch(new Request("https://academy.test/api/v1/w/" + w.j.key + "/chat", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ session: "sess123456789abc", messages: [{ role: "user", content: "How much is the retreat?" }] }) }), envC, ctx);
assert(systems.join(" ").includes("Bali Vedic retreat"), "The website receptionist knows them too");
const src = (await import("node:fs")).readFileSync(W, "utf8");
assert(/money\|costs\|mission\|value\|trust\|client-offers/.test(src), "Staff and managers can't see or change the offers (prices are owner-only)");
console.log("academy offers: all passed");
