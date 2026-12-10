// v190 Test Academy: the client's own website receptionist. One line of code from Settings, tinted to the client's
// brand colour, answering from the client's brief and offers, even though Studio's "Sell AI receptionists" is off.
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
const BRIEF = "We run a 6-week Beginners Meditation course for $390, a Vedic meditation retreat in Bali each May, and corporate workshops.";
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: BRIEF, colours: { primary: "#0f766e" }, booking_link: "https://academy.test/book", modules: {} });
const w = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/site-widget");
assert(w.s === 200 && /^[a-f0-9]{24}$/.test(w.j.key) && w.j.snippet.includes("/w/" + w.j.key + ".js"), "Settings gives one line of code for the client's website receptionist");
const w2 = await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/site-widget");
assert(w2.j.key === w.j.key, "It's the same receptionist every time (no duplicates)");
const loader = await client.fetch(new Request("https://academy.test/w/" + w.j.key + ".js"), envC, ctx);
const ltxt = await loader.text();
assert(loader.status === 200 && /#0f766e/i.test(ltxt), "The website widget loads and its orb uses the client's brand colour");
const other = await client.fetch(new Request("https://academy.test/api/v1/w/" + "ab".repeat(12) + "/chat", { method: "POST", body: "{}" }), envC, ctx);
assert(other.status === 404, "Other receptionist keys stay switched off (Studio's receptionist product)");
systems.length = 0;
const r = await client.fetch(new Request("https://academy.test/api/v1/w/" + w.j.key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: "https://academy.test" }, body: JSON.stringify({ session: "sess123456789abc", messages: [{ role: "user", content: "How much is the beginners course?" }] }) }), envC, ctx);
const rj = await r.json();
assert(r.status === 200 && rj.ok !== false && rj.reply, "A visitor's question gets an answer");
const sys = systems.join(" ");
assert(sys.includes("Beginners Meditation course for $390") && /Test Academy/.test(sys), "The answer is written from Test Academy's own brief and offers");
assert(!/Studio Flow/.test(sys), "No Studio wording in the website receptionist");
console.log("academy website receptionist: all passed");
