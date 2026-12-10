// v156: Command learns how the team writes from messages they typed themselves, and every inbox draft follows it.
// A client's inbox shares the CLIENT's booking link, never Studio's. Telegram approvals show the words, in plain text.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const crypto = await import("crypto");
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }, { key: "inbox", value: { sms: "approve", email: "approve", chat: "approve" } }], team_actions: [] };
const tg = [], sys = [];
let seq = 0;
const now = Date.now();
const convo = [
  { id: "m1", direction: "outbound", userId: "u1", messageType: "TYPE_SMS", body: "Hi Jess! Lovely to hear from you. Thursday at 6pm works perfectly, see you then. Cheers, Tom 🙏", dateAdded: new Date(now - 9e8).toISOString() },
  { id: "m2", direction: "outbound", messageType: "TYPE_SMS", body: "Reminder: your appointment is tomorrow. Reply YES to confirm. (automated workflow message)", dateAdded: new Date(now - 8e8).toISOString() },
  { id: "m3", direction: "outbound", userId: "u1", messageType: "TYPE_SMS", body: "Hi Sam, thanks so much for coming along on the weekend. Hope the practice is settling in nicely. Cheers, Tom", dateAdded: new Date(now - 7e8).toISOString() },
  { id: "m4", direction: "outbound", userId: "u2", messageType: "TYPE_EMAIL", body: "<p>Hi Priya,</p><p>Absolutely, the teacher training starts in March. I've popped the details below. Any questions at all, just ask.</p><p>Warmly, Tom</p>", dateAdded: new Date(now - 6e8).toISOString() },
  { id: "m5", direction: "outbound", userId: "u1", messageType: "TYPE_SMS", body: "Hi Leo, no stress at all, we can move you to next month's weekend. Cheers, Tom", dateAdded: new Date(now - 5e8).toISOString() },
  { id: "m6", direction: "outbound", userId: "u1", messageType: "TYPE_SMS", body: "Hi Ana, so glad the retreat landed for you. See you at the next one! Cheers, Tom 🙏", dateAdded: new Date(now - 4e8).toISOString() },
  { id: "m7", direction: "inbound", messageType: "TYPE_SMS", body: "Hi, how do I book into the next meditation weekend?", dateAdded: new Date(now - 6e5).toISOString() }
];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|neq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : m[1] === "neq" ? String(r[k] ?? "") !== m[2] : String(r[k] ?? "") >= m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.telegram.org")) { tg.push(body); return Response.json({ ok: true, result: { message_id: 50 + tg.length } }); }
  if (u.includes("leadconnectorhq.com")) {
    if (u.includes("/conversations/search")) return Response.json({ conversations: [{ id: "c1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageDate: now - 6e5 }] });
    if (u.includes("/conversations/c1/messages")) return Response.json({ messages: { messages: convo } });
    if (u.match(/\/contacts\/ct1$/)) return Response.json({ contact: { id: "ct1", firstName: "Mia", phone: "+61400000000", tags: [] } });
    return Response.json({}); }
  if (u.includes("api.anthropic.com")) { const names = (body.tools || []).map((t) => t.name); sys.push(body);
    if (names.includes("save_voice")) return Response.json({ content: [{ type: "tool_use", id: "v1", name: "save_voice", input: { guide: "- Opens with Hi + first name\n- Warm and brief, two or three sentences\n- Signs off Cheers, Tom\n- Uses 🙏 now and then\n- Never formal phrases like 'Dear' or 'Kind regards'", greeting: "Hi", signoff: "Cheers, Tom" } }], stop_reason: "tool_use", usage: { input_tokens: 1, output_tokens: 1 } });
    if (/QA reviewer/.test(JSON.stringify(body.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Mia! Lovely to hear from you. You can book the next weekend here: https://zen.example/book Cheers, Tom 🙏", handoff: false }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", INBOX_DEBUG: "1", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc1", PUBLIC_ORIGIN: "https://client.test" };
const ctx = { waitUntil() {} };
const call = async (path, b) => { const r = await w.fetch(new Request("https://client.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
await call("/api/v1/team/instance", { business_name: "Zen Academy", owner_name: "Tom Cronin", template: "fitness_wellness", apply_template: true, modules: {}, booking_link: "https://zen.example/book" });

let x = await call("/api/v1/team/writing-voice");
assert(x.j.ok && !x.j.voice.guide, "No writing guide until Command has learned one");
x = await call("/api/v1/team/writing-voice/learn", {});
assert(x.j.ok && x.j.learned && x.j.samples === 5, "It learns only from messages people typed (5), never the automated reminder");
const fed = JSON.stringify(sys.at(-1).messages);
assert(/Cheers, Tom/.test(fed) && !/automated workflow message/.test(fed) && !/how do I book/.test(fed), "Customers' messages and automations are left out of what it studies");
x = await call("/api/v1/team/writing-voice");
assert(/Signs off Cheers, Tom/.test(x.j.voice.guide) && x.j.voice.samples === 5 && !x.j.voice.locked, "The owner can read the guide");

// An inbox reply on the client's copy.
const KEY = crypto.createHash("sha256").update("inbox:client-key").digest("hex").slice(0, 28);
const jobs = [];
const hr = await w.fetch(new Request("https://client.test/api/v1/inbox/ghl/" + KEY, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ contact_id: "ct1", message: { body: "Hi, how do I book into the next meditation weekend?", type: "SMS" } }) }), env, { waitUntil(p) { jobs.push(p); } });
await Promise.all(jobs);
const draftSys = sys.map((b) => JSON.stringify(b.system || "")).find((s) => /THIS CHANNEL OVERRIDES/.test(s)) || "";
assert(/HOW TOM AND THE TEAM WRITE/.test(draftSys) && /Signs off Cheers, Tom/.test(draftSys), "Every inbox draft follows how Tom and the team write");
assert(/zen\.example\/book/.test(draftSys) && !/links\.studioflowandsystems\.com|tfzrthnax3Ldpncejghq|free 30-minute call/.test(draftSys), "The client's inbox shares their own booking link, never Studio's calendar");

// The owner's own wording wins, and survives the weekly re-learn.
x = await call("/api/v1/team/writing-voice", { guide: "- Hi + first name\n- Always sign off Warmly, Tom" });
assert(x.j.ok, "The owner saves their own wording");
await call("/api/v1/team/writing-voice/learn", {});
x = await call("/api/v1/team/writing-voice");
assert(/Warmly, Tom/.test(x.j.voice.guide) && x.j.voice.locked && /Cheers, Tom/.test(x.j.voice.learned_guide), "Re-learning keeps the owner's wording (and remembers the learned one)");
x = await call("/api/v1/team/writing-voice", { reset: true });
x = await call("/api/v1/team/writing-voice");
assert(/Cheers, Tom/.test(x.j.voice.guide) && !x.j.voice.locked, "The owner can go back to the learned version");

const src = await (await import("fs")).promises.readFile(W, "utf8");
const tgPlain = new Function(src.match(/function tgPlain\(t\) \{[\s\S]*?\n\}/)[0] + "; return tgPlain;")();
assert(/words156\(a\.params\)/.test(src) && /replace\(\/\[\*_`\]\+\/g, ""\)/.test(src), "Telegram approval cards include the words that would be sent, without formatting marks");
assert(tgPlain("**Today** you have *3* calls\n# Plan\n* one") === "<b>Today</b> you have 3 calls\nPlan\n• one", "Telegram notifications turn markdown into clean text");
const app = await (await w.fetch(new Request("https://client.test/app/app.js"), env, ctx)).text();
assert(/HOW YOU WRITE/.test(app) && /v156VLearn/.test(app), "Brand & features has How you write");
new Function(app);
console.log("v156 writing voice: all passed");
process.exit(0);
