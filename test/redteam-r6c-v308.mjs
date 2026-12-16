// v308 Red team R6c (12 Dec): the hard monthly AI limit was only recalculated in the hourly run (fair_use_status), so
// for up to an hour a client's AI kept answering after the money was spent. Now the meter adds every usage row made
// since the hourly figure and flips the hard stop as soon as the month total reaches the limit. On the client build
// (Test Academy, everything mocked): website chats that cost A$4.65 each with A$150 of A$155 used -> the second chat
// crosses the limit, the status is saved hard, the third chat makes no AI call, and the owner is told once. A failed
// usage read flips nothing; last month's status flips nothing; an hourly figure already past the limit keeps hard on.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
S.env.METER_LIVE_CHECK_MS = "0";
let ai = 0, usageDown = false; const tg = [];
// One chat answer costs 1,000,000 input tokens on a US$3/M model = US$3 = A$4.65 at the meter's default rate.
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com")) { ai++; return Response.json({ model: "claude-sonnet-4-test", content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1000000, output_tokens: 0 } }); }
  if (u.includes("api.telegram.org") && /sendMessage/.test(u)) { try { tg.push(JSON.parse(init.body).text || ""); } catch {} }
  if (usageDown && u.includes("/rest/v1/team_usage") && m === "GET") return new Response("down", { status: 503 });
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const chat = async (key, sess) => { const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin }, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx); const d = await r.json().catch(() => ({})); await Promise.all(waits.splice(0)); await new Promise((r) => setTimeout(r, 20)); await Promise.all(waits.splice(0)); return d.reply || ""; };
const month = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 7);
const fus = () => (S.DB.team_settings.find((r) => r.key === "fair_use_status") || {}).value || {};
const setFus = (v) => { S.DB.team_settings = S.DB.team_settings.filter((r) => r.key !== "fair_use_status"); S.DB.team_settings.push({ key: "fair_use_status", value: v }); globalThis.__sfHardStop = null; };
const hourly = (extra = {}) => ({ month, cap_aud: 124, spend_aud: 150, pct: 121, paused: true, hard_aud: 155, hard_usd: 100, hard: false, at: new Date(Date.now() - 60e3).toISOString(), counted_to: new Date(Date.now() - 61e3).toISOString(), ...extra });
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });
  S.DB.team_usage = [];
  // 1) Last month's status never flips this month's limit.
  setFus(hourly({ month: "2000-01" }));
  ai = 0; await chat(wk, "sesslastmonth001"); await chat(wk, "sesslastmonth002");
  ok(ai === 2 && !fus().hard, "A status from another month never turns the limit on (" + ai + " AI calls)");
  // 2) The usage rows can't be read: nothing flips (never a guess), the AI keeps answering.
  S.DB.team_usage = []; setFus(hourly()); usageDown = true;
  ai = 0; await chat(wk, "sessusagedown001"); await chat(wk, "sessusagedown002");
  ok(ai === 2 && !fus().hard, "When the usage rows can't be read nothing flips (" + ai + " AI calls)");
  usageDown = false;
  // 3) A$150 of A$155 used at the hourly check: the 2nd chat crosses the limit, the 3rd makes no AI call.
  // The A$150 the hourly check counted is a real usage row from before its count.
  S.DB.team_usage = [{ id: "u-old", source: "meter:replies", cost_aud: 150, cost_usd: 96.77, created_at: new Date(Date.now() - 5 * 60e3).toISOString() }]; setFus(hourly()); tg.length = 0;
  ai = 0;
  const r1 = await chat(wk, "sesslive00000001");
  ok(ai === 1 && /beginners course/i.test(r1) && !fus().hard, "First chat (A$154.65 of A$155) is answered and the limit stays off");
  const r2 = await chat(wk, "sesslive00000002");
  ok(ai === 2 && /beginners course/i.test(r2), "Second chat is answered (it was already on its way)");
  ok(fus().hard === true, "The hard limit is saved on as soon as the month total passes it (status " + JSON.stringify({ hard: fus().hard, spend: fus().spend_aud }) + ")");
  ok(Math.abs((+fus().spend_aud || 0) - 159.3) < 0.05, "The saved month total is the hourly figure plus what was spent since (" + fus().spend_aud + ")");
  const r3 = await chat(wk, "sesslive00000003");
  ok(ai === 2, "The next chat makes no AI call (" + ai + " AI calls in all)");
  ok(r3 && !/beginners course/i.test(r3), "The visitor still gets an answer, without AI (" + JSON.stringify(String(r3).slice(0, 80)) + ")");
  const notes = tg.filter((t) => /reached this month's AI limit/.test(t));
  ok(notes.length === 1, "The owner is told once (" + notes.length + ")");
  ok(notes.length && !/Studio Flow & Systems|\bTy\b/.test(notes[0].replace("Studio Flow has been told", "")), "The note doesn't name Studio's business or Ty");
  await chat(wk, "sesslive00000004");
  ok(tg.filter((t) => /reached this month's AI limit/.test(t)).length === 1 && ai === 2, "Later chats send no second note and make no AI call");
  // 4) Another isolate's cache: a fresh hard-stop read sees the saved status.
  globalThis.__sfHardStop = null;
  await chat(wk, "sesslive00000005");
  ok(ai === 2, "A fresh read of the saved status keeps the AI off");
  // 5) The hourly check keeps it on (the month total still past the limit) and doesn't tell the owner again.
  const runHourly = await w.scheduled?.({ cron: "0 * * * *", scheduledTime: Date.now() }, S.env, ctx);
  await Promise.all(waits.splice(0));
  ok(fus().hard !== false, "After the hourly run the limit is still on (" + fus().hard + ")");
  ok(tg.filter((t) => /reached this month's AI limit/.test(t)).length === 1, "The hourly run doesn't tell the owner a second time");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r6c: all passed");
