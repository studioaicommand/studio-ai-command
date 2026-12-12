// v219 Test Academy: a missed call or voicemail on the business's own phone line becomes a follow-up for the owner.
// (Harness from v199: the AI provider runs out of credit (Anthropic answers "credit balance is too low").
// The client owner is told once, calmly (never sent to console.anthropic.com, nothing about Ty), the customer's
// message is kept and drafted once credit is back, the website receptionist stays polite, and Studio's hourly
// client check tells Ty to top up. Studio's own Command keeps its Anthropic wording.
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const sent = [], tg = []; let seq = 0, ai = 0, credit = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const LAST = Date.now() - 10 * 6e4;
let convo = [{ id: "vm1", direction: "inbound", messageType: "TYPE_CALL", body: "", meta: { call: { status: "voicemail", transcription: "Hi it's Sam, I wanted to ask about the January beginners course, can someone call me back?" } }, dateAdded: new Date().toISOString() }];
const CREDIT_ERR = { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API. Please go to Plans & Billing to upgrade or purchase credits." } };
let client, studio, envC, envS;
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (host === "academy.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "cv1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageType: "TYPE_CALL", lastMessageDate: LAST }] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out1" }); }
    if (u.includes("/contacts/ct1")) return Response.json({ contact: { id: "ct1", firstName: "Sam", phone: "+61412345678", tags: [] } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) { ai++;
    if (credit) return Response.json(CREDIT_ERR, { status: 400 });
    const s = JSON.stringify(body?.system || ""); if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, yes, our beginners course starts in January.\n\nWould you like the dates?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
client = (await import(W + "?c")).default; studio = (await import(W + "?s")).default;
const FT = "ab".repeat(24);
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: FT, SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, origin, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const C = (p, b) => go(client, envC, "https://academy.test", "academy-key", p, b), S = (p, b) => go(studio, envS, "https://studioflowandsystems.app", "studio-key", p, b);
const DB = DBS["sb-academy.test"];
const drafts = () => (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && a.status === "pending" && a.params?.message);
const owner = () => tg.filter((t) => /^7:/.test(t)), ty = () => tg.filter((t) => /^9:/.test(t));

await C("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "We run a 6-week Beginners Meditation course for $390.", booking_link: "https://academy.test/book", modules: {} });
await setPlan(client, envC, "https://academy.test", "growth");
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://academy.test", t: FT, b: "Test Academy" })).toString("base64url");
assert((await S("/api/v1/team/fleet/add", { code })).j.ok, "Studio is connected to Test Academy's Command");

await C("/api/v1/team/inbox-sweep", { force: true });
const d = (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && a.status === "pending");
assert(d.length === 1, "The voicemail became one follow-up waiting for the owner (" + JSON.stringify((DB.team_actions || []).map((a) => a.title)) + ")");
assert(/Sam/.test(d[0].title) && /nobody answered/.test(d[0].reason), "It says who rang and that nobody answered: " + d[0].title + " / " + d[0].reason.slice(0, 80));
assert(/January beginners course/.test(d[0].params.inbound || ""), "The voicemail transcript is on the card");
assert(!sent.length, "Nothing was sent to the caller without the owner's OK");
await C("/api/v1/team/inbox-sweep", { force: true });
assert((DB.team_actions || []).filter((a) => a.type === "ghl_reply").length === 1, "The same voicemail never makes a second card");
console.log("v219 missed calls and voicemails: all passed");
