// v187 Test Academy: a hard monthly AI limit. When a client's AI spend passes the hard limit (125% of the fair-use cap,
// capped at US$100 a month for now), every AI call stops (here: an inbox draft), the owner is told once, and nothing is lost.
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const sent = [], tg = []; let seq = 0, ai = 0;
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
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { ai++; const s = JSON.stringify(body?.system || ""); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, yes, our beginners course starts in January.\n\nWould you like the dates?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(W + "?c")).default, studio = (await import(W + "?s")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", modules: {} });
const DB = DBS["sb-academy.test"];
DB.team_usage = [{ id: "u1", created_at: new Date().toISOString(), cost_aud: 180 }, { id: "u2", created_at: new Date().toISOString(), cost_aud: 95 }];
waits.length = 0; await client.scheduled({ scheduledTime: Date.parse("2026-12-09T01:00:00Z") }, envC, ctx); await Promise.all(waits);
const fu = (DB.team_settings.find((r) => r.key === "fair_use_status") || {}).value || {};
assert(fu.hard === true && fu.hard_aud === 155 && fu.hard_usd === 100, "Over US$100 (A$155) this month: the hard limit is reached (" + JSON.stringify(fu).slice(0, 160) + ")");
assert(tg.filter((t) => /reached this month.s AI limit/.test(t)).length === 1, "The owner is told once, in plain words");
DB.team_actions = []; const cv0 = DB.team_settings.find((r) => r.key === "inbox_sweep"); if (cv0) cv0.value.seen = {};
ai = 0;
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/inbox-sweep", { force: true });
assert(ai === 0, "No AI call goes out once the hard limit is reached (" + ai + " calls)");
assert(!(DB.team_actions || []).some((a) => a.type === "ghl_reply" && a.status === "pending" && a.params?.message), "No AI draft is written");
assert(!sent.length, "Nothing is sent to the customer");
waits.length = 0; await client.scheduled({ scheduledTime: Date.parse("2026-12-09T02:00:00Z") }, envC, ctx); await Promise.all(waits);
assert(tg.filter((t) => /reached this month.s AI limit/.test(t)).length === 1, "...and not told again every hour");
// Under the limit again (new month's spend): AI works
DB.team_actions = [];
DB.team_usage = [{ id: "u3", created_at: new Date().toISOString(), cost_aud: 5 }];
waits.length = 0; await client.scheduled({ scheduledTime: Date.parse("2026-12-09T03:00:00Z") }, envC, ctx); await Promise.all(waits);
globalThis.__sfHardStop = null;
ai = 0;
const conv = DB.team_settings.find((r) => r.key === "inbox_sweep"); if (conv) conv.value.seen = {};
await go(client, envC, "https://academy.test", "academy-key", "/api/v1/team/inbox-sweep", { force: true });
assert(ai > 0, "Below the limit, AI replies work again");
console.log("academy AI limit: all passed");
