// v499 SHOULD 124 (found v497): when several AI calls finished at once, Command could end a request before an earlier
// call's cost was saved or the owner's "You've reached this month's AI limit" message went. Every finished call replaced
// the one remembered save with its own, and it was only waited for by the NEXT request, so even a single chat's cost
// could be cut off.
// The client build runs here the way Cloudflare runs it: each request has its own ctx, and once it has answered and
// everything it asked to wait for is done, anything it still has going (a database save, a Telegram message) is cut off.
// The database is slow to save a cost and Telegram is slow to answer, as on a bad day.
//  - one chat that reaches the limit: its cost is saved, the limit is on, the owner is told once
//  - 50 chats at once with A$10 left: every AI answer's cost is saved, the owner told once, no reservation left behind
//    (with Command's real setting: the limit is checked at most every 30 seconds, unless the money left is running out)
//  - an answer that goes on after the webhook call has ended (the owner's own Telegram message): its costs are saved too
//  - a visitor who closes the page halfway through a save holds up nobody else, and doesn't stop the next limit check
//  - a request with nothing to save isn't held open
// Everything is mocked: no real AI, Telegram, database or Cloudflare.
import path from "node:path"; import crypto from "node:crypto"; import { fileURLToPath } from "node:url"; import { AsyncLocalStorage } from "node:async_hooks";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.log("FAIL:", m); } else console.log("✓", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// the Telegram webhook's 45-second hold runs in 60 milliseconds here
const realTimeout = globalThis.setTimeout; let fastHold = false;
globalThis.setTimeout = (f, ms, ...a) => realTimeout(f, fastHold && ms === 45e3 ? 60 : ms, ...a);
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
Object.assign(S.env, { METER_SETTLE_MS: "1500" });

// --- Cloudflare's rule: a request that has ended has no more network
const als = new AsyncLocalStorage(); const never = () => new Promise(() => {});
let cutOff = 0;
const run = async (work, rq = { ended: false }) => als.run(rq, async () => {
  const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
  const out = await Promise.race([work(ctx), rq.killed || never()]);
  rq.held = waits.length;
  // Cloudflare waits at most 30 seconds after the answer: 5 here
  let timer; const limit = new Promise((r) => { timer = setTimeout(() => { rq.ended = true; r(); }, 5e3); });
  while (waits.length && !rq.ended) await Promise.race([waits.shift(), rq.killed || never(), limit]);
  clearTimeout(timer);
  rq.ended = true;
  return out;
});
let ai = 0, aiMs = 30, usageMs = 60, tgMs = 200, closeAt = null; const tg = [];
L.hooks.before = async (u, m, init) => {
  const rq = als.getStore();
  const gone = () => { if (rq && rq.ended) { cutOff++; return true; } return false; };
  if (gone()) return never();
  if (closeAt && rq && rq.closes && closeAt(u, m, rq)) { rq.ended = true; rq.close(); return never(); }
  if (u.includes("api.anthropic.com")) {
    await sleep(aiMs); if (gone()) return never(); ai++;
    return Response.json({ model: "claude-sonnet-4-test", content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1000000, output_tokens: 0 } });
  }
  if (u.includes("api.telegram.org")) { await sleep(tgMs); if (gone()) return never(); if (/sendMessage/.test(u)) { try { tg.push(JSON.parse(init.body).text || ""); } catch {} } }
  if (u.includes("/rest/v1/team_usage") && m === "POST") { await sleep(usageMs); if (gone()) return never(); if (rq) rq.saved = true; }
  return null;
};
const month = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 7);
const fus = () => (S.DB.team_settings.find((r) => r.key === "fair_use_status") || {}).value || {};
const setFus = (spend) => { S.DB.team_usage = []; tg.length = 0; ai = 0; cutOff = 0; S.DB.team_settings = S.DB.team_settings.filter((r) => r.key !== "fair_use_status" && !/^aires:/.test(r.key)); S.DB.team_settings.push({ key: "fair_use_status", value: { month, cap_aud: 124, spend_aud: spend, pct: 113, paused: true, hard_aud: 155, hard_usd: 100, hard: false, at: new Date(Date.now() - 60e3).toISOString(), counted_to: new Date(Date.now() - 61e3).toISOString() } }); globalThis.__sfHardStop = null; };
const costs = () => (S.DB.team_usage || []).filter((r) => /^meter:/.test(String(r.source)) && +r.cost_aud > 4).length;
const told = () => tg.filter((t) => /reached this month's AI limit/.test(t)).length;
const reservations = () => S.DB.team_settings.filter((r) => /^aires:/.test(String(r.key))).length;
let n = 0;
const chat = (rq) => run(async (ctx) => { n++; const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + wk + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin, "CF-Connecting-IP": "198.51.100." + (n % 250 + 1) }, body: JSON.stringify({ session: "sessmeter" + String(n).padStart(8, "0"), messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx); return (await r.json().catch(() => ({}))).reply || ""; }, rq);
let wk = "";
try {
  await setPlan(w, S.env, S.origin, "growth");
  wk = (await S.call("/api/v1/team/site-widget"))?.key;
  const row = (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk)); if (row) row.status ||= "live";
  await sleep(100);

  // 1) one chat (A$4.65) takes the month from A$151 past A$155
  setFus(151);
  const one = await chat(); await sleep(400);
  ok(ai === 1 && /beginners course/i.test(one), "A chat with A$4 left is answered by the AI (" + ai + ")");
  ok(costs() === 1, "Its cost is in the month's AI spend once the chat has ended (" + costs() + " of 1)");
  ok(fus().hard === true && told() === 1, "The limit is on and the owner has been told once (on: " + !!fus().hard + ", told: " + told() + ")");
  ok(cutOff === 0, "Nothing the chat still had going was cut off (" + cutOff + ")");

  // 2) 50 chats at once with A$10 left
  setFus(145);
  const flood = await Promise.all(Array.from({ length: 50 }, () => chat())); await sleep(400);
  ok(ai >= 2 && ai <= 3 && flood.every((r) => r.length > 3), "50 chats at once with A$10 left: at most 3 AI calls, everyone gets an answer (" + ai + ")");
  ok(costs() === ai, "Every AI answer's cost is saved (" + costs() + " of " + ai + ")");
  ok(fus().hard === true && told() === 1, "The limit is on and the owner has been told once (on: " + !!fus().hard + ", told: " + told() + ")");
  ok(reservations() === 0 && cutOff === 0, "No reservation is left behind and nothing was cut off (" + reservations() + ", " + cutOff + ")");

  // 3) 20 chats at once, nowhere near the limit: all 20 costs are saved, and the owner isn't told anything
  setFus(10);
  await Promise.all(Array.from({ length: 20 }, () => chat())); await sleep(400);
  ok(ai === 20 && costs() === 20 && !fus().hard && told() === 0, "20 chats at once far from the limit: 20 costs saved, no limit message (" + costs() + " of " + ai + ", told " + told() + ")");

  // 4) the owner's Telegram message takes longer than Telegram waits: the answer and its costs come after the call ended
  setFus(10); usageMs = 700; tgMs = 5; aiMs = 150; fastHold = true;
  const secret = crypto.createHash("sha256").update("academy-key|telegram").digest("hex").slice(0, 48);
  const st = await run(async (ctx) => (await w.fetch(new Request(S.origin + "/api/v1/telegram/hook", { method: "POST", headers: { "content-type": "application/json", "X-Telegram-Bot-Api-Secret-Token": secret }, body: JSON.stringify({ update_id: 9001, message: { message_id: 9001, date: Math.floor(Date.now() / 1000), chat: { id: 7 }, from: { id: 7, username: "tess" }, text: "Who should I call first today?" } }) }), S.env, ctx)).status);
  await sleep(900); fastHold = false; usageMs = 60; tgMs = 200; aiMs = 30;
  ok(st === 200 && ai >= 1 && tg.some((t) => /Still working on that one/.test(t)), "The owner's Telegram message is answered after the call has ended (" + ai + " AI calls)");
  ok(costs() === ai && cutOff === 0, "All its costs are saved (" + costs() + " of " + ai + ")");

  // 5) a visitor closes the page while the limit is being checked: that request is cut off there and then
  setFus(151);
  closeAt = (u, m, rq) => rq.saved && m === "GET" && u.includes("/rest/v1/team_usage");
  const shut = { ended: false, closes: true }; shut.killed = new Promise((r) => { shut.close = r; });
  await chat(shut); closeAt = null;
  ok(shut.saved === true && shut.ended, "A visitor closes the page halfway through Command's check of the limit");
  setFus(10); const t0 = performance.now(); const next = await chat(); const took = performance.now() - t0;
  ok(/beginners course/i.test(next) && costs() === 1 && took < 4000, "The next chat is answered, its cost saved, and it isn't held open for the one that's gone (" + Math.round(took) + " ms)");
  // a minute later the cut-off check no longer counts as "still checking"
  const was = Date.now; Date.now = () => was() + 61e3;
  try {
    setFus(151); const t1 = performance.now(); await chat(); const t = performance.now() - t1; await sleep(300);
    ok(fus().hard === true && told() === 1, "A minute later the limit is checked again: it goes on and the owner is told once (on: " + !!fus().hard + ", told: " + told() + ")");
    ok(t < 1400, "...and by then nobody waits for the request that's gone (" + Math.round(t) + " ms)");
  } finally { Date.now = was; }

  // 6) nothing to save, nothing held
  const quiet = { ended: false };
  await run(async (ctx) => (await w.fetch(new Request(S.origin + "/api/v1/w/" + wk + "/config", { headers: { origin: S.origin } }), S.env, ctx)).status, quiet);
  ok(quiet.held === 0, "A request that makes no AI call isn't held open (" + quiet.held + ")");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { console.log(fails.length + " failed"); process.exit(1); }
console.log("ai saves 124: all passed");
process.exit(0);
