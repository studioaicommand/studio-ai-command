// v377 (SHOULD 61) Plan gates away from the app screens. v267's plans were only tested on screens and /api/v1/team
// routes, and red team R9 found Growth features open on Core through the hourly run and the AI. On the client build
// (worker-client.mjs, Test Academy, everything mocked) a Core client gets nothing from a Growth feature through:
// the hourly run (the Team Leader's daily review and its experiments), the GoHighLevel inbox webhook (a "call" event
// syncing the phone receptionist's calls, a missed call becoming a follow-up card), Command's AI tools (phone_calls,
// propose_business_update) or approving a business-update card left from an earlier plan. With the same mocked data,
// Growth gets every one of them, so the zeros on Core come from the plan and not from a dead mock. Last, the test runs
// itself against a copy of the build whose plan check always says yes and expects that copy to fail.
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
const W = process.argv[2] || fileURLToPath(new URL("../worker-client.mjs", import.meta.url));
const MUTANT = process.env.PLAN61_MUTANT === "1";
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] };
const tg = [], sent = []; let seq = 0, voiceReads = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
let clock = Date.parse("2026-12-14T21:05:00Z"); // Tue 15 Dec 7:05am Brisbane: the Team Leader's morning
const RD = Date; globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } };
const CALLS = [1, 2].map((n) => ({ id: "vcall" + n, contactId: "cc" + n, fromNumber: "+6140000000" + n, createdAt: new Date(clock - n * 6e5).toISOString(), duration: 60, summary: "Caller " + n + " asked about the January course", transcript: "When does it start?", actions: [] }));
let last = null; // the newest message of the caller's conversation, as GoHighLevel shows it
const ring = (id) => { last = { id, direction: "inbound", messageType: "TYPE_CALL", body: "", meta: { call: { status: "no-answer" } }, dateAdded: new Date(clock - 6e4).toISOString() }; };
const REVIEW = { summary: "Sales replied fast this week; marketing was quiet.", leaderboard: [{ department: "head_of_sales", grade: "B", why: "Answered every enquiry the same day." }], experiments: [{ department: "head_of_sales", task: "Text the three students who asked about January and offer a starting date." }] };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/voice-ai/")) { voiceReads++; return Response.json({ callLogs: CALLS }); }
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    if (u.includes("/conversations/search")) return Response.json({ conversations: last ? [{ id: "cv1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageType: "TYPE_CALL", lastMessageDate: Date.parse(last.dateAdded) }] : [] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: last ? [last] : [] } });
    const cm = u.split("?")[0].match(/\/contacts\/([a-z0-9]+)$/);
    if (cm && m === "GET") return Response.json({ contact: { id: cm[1], firstName: cm[1] === "ct1" ? "Sam" : "Caller", phone: "+61412345678", tags: [] } });
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 });
  }
  if (u.includes("api.telegram.org")) { tg.push(String(body?.text || "")); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 1, output_tokens: 1 };
    if ((body?.tools || []).some((t) => t && t.name === "save_team_review")) return Response.json({ content: [{ type: "tool_use", id: "tu1", name: "save_team_review", input: REVIEW }], stop_reason: "tool_use", usage });
    if (/QA reviewer/.test(JSON.stringify(body?.system || ""))) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi Sam, sorry we missed your call. When suits for a call back?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "cd".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-academy-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test", GHL_TIMEOUT_MS: "500", PHONE_NO_RETRY: "1" };
const go = async (path, b, key = "academy-key") => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j: j || {}, t }; };
const hookKey = [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:academy-key")))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (b) => { waits.length = 0; const r = await w.fetch(new Request("https://academy.test/api/v1/inbox/ghl/" + hookKey, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), env, ctx); await Promise.all(waits); for (let i = 0; i < 20 && waits.length; i++) { const p = waits.splice(0); await Promise.all(p); } return r.status; };
const hour = async () => { clock += 36e5; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: clock }, env, ctx); await Promise.all(waits); };
const setting = (k) => (DB.team_settings.find((r) => r.key === k) || {}).value;
const acts = (re) => (DB.team_actions || []).filter((a) => re.test(a.type) || re.test(a.title || ""));
const callCards = () => (DB.team_actions || []).filter((a) => a.type === "ghl_reply" && String(a.params?.message_id || "").startsWith("call:"));
const leaderJobs = () => (DB.studio_command_jobs || []).filter((j) => j.source === "team_leader");
const coachTg = () => tg.filter((t) => /Team Leader/.test(t));
const bizCards = () => (DB.team_actions || []).filter((a) => a.type === "business_update");
const bizSaved = async () => ((await go("/api/v1/team/biz-updates")).j.items || []).length;
const { setPlan } = await import("./lib/plan.mjs");

const r0 = await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, brief: "We run a 6-week Beginners Meditation course for $390.", modules: {} });
assert(r0.s === 200, "Test Academy client copy is set up with no plan (Core)");
assert((await go("/api/v1/team/instance")).j.plan?.plan === "core", "...and it reads as Core");

// ---- Core: nothing from Growth, whichever way in ----
// 1. The hourly run on the Team Leader's morning
await hour();
assert(!setting("coach")?.review && !coachTg().length && !leaderJobs().length, "Core, hourly run at 8am: no Team Leader review, no Telegram about it, no experiments queued (" + [!!setting("coach")?.review, coachTg().length, leaderJobs().length].join("/") + ")");
const pr = await go("/api/v1/team/performance/review", {});
assert(pr.s === 403 && !setting("coach")?.review, "Core: asking for the Team Leader's review now answers 403 and runs nothing (" + pr.s + ")");
// 2. The GoHighLevel inbox webhook
assert(await hook({ event: "call", contact_id: "cc1" }) === 200, "The webhook takes a \"call\" event");
assert(voiceReads === 0 && !setting("phone_status"), "Core: a call event doesn't read or file the phone receptionist's calls (" + voiceReads + " reads)");
ring("mc1");
await hook({ contact_id: "ct1", message: { type: "TYPE_CALL" } });
assert(!callCards().length && !tg.some((t) => /Call back: |Text back .* after their call|Ring back /.test(t)), "Core: a missed call on the webhook makes no call-back or text-back card and no Telegram");
// 3. Command's AI tools
const pc = await go("/api/v1/operator/tool", { name: "phone_calls", input: {} });
assert(/Growth plan/.test(pc.t) && !/Caller 1/.test(pc.t), "Core: the phone_calls tool says it's part of Growth and lists no calls");
const bu = await go("/api/v1/operator/tool", { name: "propose_business_update", input: { fact: "Closed from 24 December to 2 January.", kind: "closure", ends: "2027-01-02" } });
assert(/Growth plan/.test(bu.t) && !bizCards().length, "Core: proposing a business update says it's part of Growth and saves no card (" + bu.t.slice(0, 120) + ")");
// 4. A business-update card left waiting from an earlier plan
const [old] = await (async () => { const row = { id: "oldbiz", department: "head_of_operations", type: "business_update", status: "pending", title: "Business update: closed over Christmas", params: { fact: "Closed from 24 December to 2 January.", kind: "closure" }, created_at: new Date(clock - 864e5).toISOString() }; (DB.team_actions || (DB.team_actions = [])).push(row); return [row]; })();
const ap = await go("/api/v1/team/actions/" + old.id + "/approve", {});
assert(old.status !== "done" && (await bizSaved()) === 0, "Core: approving a business-update card left from an earlier plan saves nothing (" + ap.s + ", " + old.status + ")");
assert(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "Core: no code errors along the way" + (errs.filter((e) => /TypeError|ReferenceError/.test(e)).slice(0, 2).join(" | ") ? ": " + errs.filter((e) => /TypeError|ReferenceError/.test(e)).slice(0, 2).join(" | ") : ""));

// ---- Growth: the same data turns every one of them on ----
await setPlan(w, env, "https://academy.test", "growth");
assert((await go("/api/v1/team/instance")).j.plan?.plan === "growth", "Studio moves Test Academy to Growth");
await hour();
assert(setting("coach")?.review?.summary && coachTg().length === 1 && leaderJobs().length === 1, "Growth, the next hourly run: the Team Leader reviews the team, says so on Telegram and queues today's experiment (" + [!!setting("coach")?.review, coachTg().length, leaderJobs().length].join("/") + ")");
await hook({ event: "call", contact_id: "cc1" });
assert(voiceReads > 0 && setting("phone_status")?.ok === true, "Growth: a call event syncs the phone receptionist's calls (" + JSON.stringify(setting("phone_status") || {}).slice(0, 80) + ")");
const n0 = callCards().length;
ring("mc2");
await hook({ contact_id: "ct1", message: { type: "TYPE_CALL" } });
assert(callCards().length > n0 && callCards().some((a) => a.params.message_id === "call:mc2"), "Growth: a missed call on the webhook becomes a follow-up card in the owner's approvals");
const bu2 = await go("/api/v1/operator/tool", { name: "propose_business_update", input: { fact: "Open on Saturday mornings from January.", kind: "hours" } });
assert(bizCards().filter((a) => a.id !== "oldbiz").length === 1, "Growth: proposing a business update saves a card for the owner (" + bu2.t.slice(0, 100) + ")");
old.status = "pending";
await go("/api/v1/team/actions/" + old.id + "/approve", {});
assert((await bizSaved()) === 1, "Growth: approving the business-update card saves it for every AI to read");
assert(!sent.length, "Nothing was ever sent to a customer by itself");
console.error = ce;

// ---- The test catches a gate that says yes to everything ----
if (!MUTANT) {
  const src = readFileSync(W, "utf8"), anchor = "async function planHas(env, feature) { const need";
  assert(src.split(anchor).length === 2, "The build has one plan check to break");
  const dir = mkdtempSync(join(tmpdir(), "plan61-")), mut = join(dir, "worker-client.mjs");
  writeFileSync(mut, src.replace(anchor, "async function planHas(env, feature) { return true; const need"));
  const self = fileURLToPath(import.meta.url);
  const out = spawnSync(process.execPath, [...process.execArgv, self, mut], { env: { ...process.env, PLAN61_MUTANT: "1" }, encoding: "utf8", timeout: 240000 });
  rmSync(dir, { recursive: true, force: true });
  assert(out.status !== 0 && /FAIL: Core/.test(out.stderr || ""), "On a copy whose plan check says yes to everything this test fails on Core (" + String(out.stderr || "").split("\n").find((l) => l.startsWith("FAIL")) + ")");
}
console.log("v377 plan gates away from the screens (SHOULD 61): all passed");
