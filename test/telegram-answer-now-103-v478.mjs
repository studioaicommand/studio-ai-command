// v478 (SHOULD 103) An owner's Telegram message to their own Command is answered when they send it. The setup kit makes a
// client's Command with no Cloudflare job queue; before this it only said "Your message is saved as job <code>. The
// immediate AI runner is not connected yet..." and the answer came with the next hourly run, two messages an hour.
//  - client build, no queue: the answer goes out inside the same webhook call, once, with no job code or runner words
//  - Telegram sending the same message again (it does when an answer is slow) never answers or runs it twice
//  - three messages in a row are all answered straight away; the hourly run then has nothing left and says nothing
//  - a long answer: Telegram is let go with "Still working on that one." and the answer still arrives
//  - a message cut off half way: the hourly run tells the owner once, in plain words, and never runs it again
//  - the database refusing the claim: the owner is told it's saved, and the hourly run answers it
//  - Studio's own Command has a queue: the message still goes to the queue and nothing runs in the webhook call
// Everything is mocked: no real Telegram, AI, database or Cloudflare.
import path from "node:path"; import { fileURLToPath } from "node:url"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.log("FAIL:", m); } else console.log("✓", m); };

const DBS = { "sb-t103c.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-t103s.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0, asks = 0, gate = null, claimDown = 0; const tgs = [];
const cmp = { eq: (a, b) => a === b, neq: (a, b) => a !== b, lt: (a, b) => a < b, lte: (a, b) => a <= b, gt: (a, b) => a > b, gte: (a, b) => a >= b };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|neq|lt|lte|gt|gte|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  return m[1] === "in" ? m[2].replace(/^\(|\)$/g, "").split(",").includes(val) : cmp[m[1]](val, m[2]); });
const ai = (t) => Response.json({ content: [{ type: "text", text: t }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "PATCH" && p === "studio_command_jobs" && body?.status === "running" && claimDown > 0) { claimDown--; return new Response("Service Unavailable", { status: 503 }); }
    if (m === "GET" || m === "HEAD") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const out = []; for (const b of [].concat(body || [])) { const r = { id: "id" + (++seq), created_at: new Date().toISOString(), ...b }; const key = p === "team_settings" ? "key" : "id"; const i = t.findIndex((x) => x[key] === r[key]);
        if (i >= 0) { if (/ignore-duplicates/.test(JSON.stringify(Object.fromEntries(new Headers(init.headers || {}))))) continue; t[i] = { ...t[i], ...r }; } else t.push(r); out.push(r); } return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("api.telegram.org")) { if (/sendMessage$/.test(u)) tgs.push({ chat: body.chat_id, text: String(body.text || "") }); return Response.json({ ok: true, result: { message_id: 1000 + seq++ } }); }
  if (u.includes("api.anthropic.com")) {
    const said = JSON.stringify(body?.messages?.at(-1) || ""), q = (said.match(/QUESTION-(\w+)/) || [])[1];
    if (q && (body?.tools || []).length) { asks++; if (gate) await gate; return ai("ANSWER-" + q); }
    return ai(JSON.stringify({ learn: [], forget: [] }));
  }
  return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] }); };
globalThis.caches = undefined;

// the 45-second hold runs in 60 milliseconds here
const realTimeout = globalThis.setTimeout; let fastHold = false;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, fastHold && ms === 45e3 ? 60 : ms, ...a);

const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", SUPABASE_SERVICE_ROLE_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc" };
const envC = { ...base, STUDIO_TEST_KEY: "kc", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-t103c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", PUBLIC_ORIGIN: "https://test-academy.test" };
const box = [];
const envS = { ...base, STUDIO_TEST_KEY: "ks", SUPABASE_URL: "https://sb-t103s.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", PUBLIC_ORIGIN: "https://studioflowandsystems.app", COMMAND_QUEUE: { send: async (b) => { box.push(b); } } };
const client = (await import(path.join(ROOT, "worker-client.mjs") + "?t103c")).default;
const studio = (await import(path.join(ROOT, "worker.mjs") + "?t103s")).default;
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
const settle = async () => { while (waits.length) await waits.shift(); };
const hook = async (w, env, key, chat, id, text) => {
  const secret = crypto.createHash("sha256").update(key + "|telegram").digest("hex").slice(0, 48);
  return w.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify({ update_id: id, message: { message_id: id, date: Math.floor(Date.now() / 1000), chat: { id: chat }, from: { id: chat, username: "tess" }, text } }) }), env, ctx);
};
const call = async (p, b) => { const r = await client.fetch(new Request(envC.PUBLIC_ORIGIN + p, { method: "POST", headers: { Authorization: "Bearer kc", "Content-Type": "application/json" }, body: JSON.stringify(b) }), envC, ctx); await settle(); return r.status; };
const hourly = async () => { await client.scheduled({ cron: "0 * * * *", scheduledTime: Date.now() }, envC, ctx); await settle(); };
const jobs = () => DBS["sb-t103c.test"].studio_command_jobs || [];
const got = (t) => tgs.filter((x) => x.text.includes(t)).length;
const jargon = () => tgs.filter((x) => /saved as job|AI runner|recovery run|[0-9a-f]{8}-[0-9a-f]{4}-/.test(x.text));

ok(await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", brief: "A meditation school.", modules: {} }) === 200, "Test Academy's Command is set up with no job queue, as the kit makes it");

// 1. answered in the same webhook call
tgs.length = 0;
let r = await hook(client, envC, "kc", 7, 501, "QUESTION-one who should I call first?");
ok(r.status === 200 && got("ANSWER-one") === 1 && tgs.every((x) => x.chat === 7), "The owner's message is answered before the webhook call ends (sent: " + JSON.stringify(tgs.map((x) => x.text.slice(0, 80))) + ")");
await settle();
ok(!jargon().length, "No job code and no \"AI runner\" words reach the owner");
ok(jobs().length === 1 && jobs()[0].status === "completed", "Its record is saved as completed (" + jobs().map((j) => j.status) + ")");

// 2. Telegram sends the same message again
r = await hook(client, envC, "kc", 7, 501, "QUESTION-one who should I call first?"); await settle();
ok(r.status === 200 && got("ANSWER-one") === 1 && asks === 1, "The same message delivered twice is answered once (" + asks + " AI runs)");

// 3. several in a row, more than the hourly run's two
tgs.length = 0;
await Promise.all(["a", "b", "c"].map((x, i) => hook(client, envC, "kc", 7, 510 + i, "QUESTION-" + x + " please"))); await settle();
ok(["a", "b", "c"].every((x) => got("ANSWER-" + x) === 1), "Three messages in a row each get their answer straight away");
tgs.length = 0; const before = asks; await hourly();
ok(asks === before && !got("ANSWER-") && !got("didn't finish"), "The hourly run has none of them left to answer and says nothing about them");

// 4. a long answer
tgs.length = 0; fastHold = true; let open; gate = new Promise((k) => { open = k; });
r = await Promise.race([hook(client, envC, "kc", 7, 520, "QUESTION-long do a big job"), new Promise((k) => realTimeout(() => k(null), 5000))]);
ok(r && r.status === 200 && got("Still working on that one.") === 1 && !got("ANSWER-long"), "A long answer lets Telegram go and tells the owner it's still working");
r = await hook(client, envC, "kc", 7, 520, "QUESTION-long do a big job");
ok(r.status === 200 && got("Still working") === 1, "Telegram asking again meanwhile starts nothing new");
open(); gate = null; await settle(); fastHold = false;
ok(got("ANSWER-long") === 1, "The long answer still arrives, once");

// 5. cut off half way: Cloudflare stopped the call, the record still says running
tgs.length = 0;
const id = crypto.randomUUID(), old = new Date(Date.now() - 40 * 6e4).toISOString();
jobs().push({ id, kind: "telegram", department: "chief_of_staff", title: "x", request: "QUESTION-cut", status: "running", source: "telegram", params: { update: { update_id: 530, message: { chat: { id: 7 }, text: "QUESTION-cut write to everyone" } } }, created_at: old, updated_at: old, started_at: old });
const b5 = asks; await hourly();
ok(got("I didn't finish answering this:") === 1 && got("QUESTION-cut write to everyone") === 1, "A message that was cut off is owned up to, with the owner's own words");
ok(asks === b5 && jobs().find((j) => j.id === id).status === "needs_review", "It is never run again by itself");
await hourly();
ok(got("I didn't finish answering") === 1, "The owner is told once, not every hour");
ok(!jargon().length, "Still no job codes or runner words");

// 6. the database won't take the claim
tgs.length = 0; claimDown = 99;
r = await hook(client, envC, "kc", 7, 540, "QUESTION-later any news?"); await settle();
ok(r.status === 200 && got("I'll answer it within the hour") === 1 && !got("ANSWER-later"), "If it can't start, the owner is told it's saved");
claimDown = 0; await hourly();
ok(got("ANSWER-later") === 1, "...and the hourly run answers it");

// 7. Studio's own Command keeps its queue
tgs.length = 0; const b7 = asks;
r = await hook(studio, envS, "ks", 9, 601, "QUESTION-studio hello"); await settle();
ok(r.status === 200 && box.length === 1 && asks === b7 && !got("ANSWER-studio"), "With a queue the message goes to the queue as before");
await studio.queue({ messages: [{ body: box[0], ack() {}, retry() {} }] }, envS, ctx); await settle();
ok(got("ANSWER-studio") === 1, "...and the queue answers it once");

if (fails.length) { console.error("\n" + fails.length + " failed"); process.exit(1); }
console.log("telegram-answer-now-103: all passed"); process.exit(0);
