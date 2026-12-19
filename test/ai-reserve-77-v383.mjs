// v383 SHOULD 77 (found v308): the live hard-limit check (R6c) only acts after an AI call has been paid for, so calls
// already on their way when the month's AI limit is crossed all went through: 50 website chats at once with A$10 left
// were all answered by the AI. Now, on a Command with a hard monthly AI limit, every AI call first saves a short-lived
// reservation of what it is likely to cost (its own request's worst case, or what the last call of the same job cost,
// whichever is more) and goes ahead only while the month total plus the reservations made before it is under the limit.
// On the client build (Test Academy, everything mocked): chats cost A$4.65 each, A$10 left -> at most 3 of 50 chats at
// once reach the AI, every visitor still gets an answer, the limit is then saved on and the owner told once, and no
// reservation is left behind. A Command with no hard limit writes no reservation; a failed AI call frees its place; a
// reservation older than the AI time limit counts for nothing; a fresh one from elsewhere (another Cloudflare copy) counts.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
S.env.METER_LIVE_CHECK_MS = "0";
let ai = 0, aiFail = 0, resWrites = 0; const tg = [];
// One chat answer costs 1,000,000 input tokens on a US$3/M model = US$3 = A$4.65 at the meter's default rate.
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com")) {
    ai++;
    await new Promise((r) => setTimeout(r, 30));
    if (aiFail > 0) { aiFail--; return new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "boom" } }), { status: 500, headers: { "content-type": "application/json" } }); }
    return Response.json({ model: "claude-sonnet-4-test", content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1000000, output_tokens: 0 } });
  }
  if (u.includes("api.telegram.org") && /sendMessage/.test(u)) { try { tg.push(JSON.parse(init.body).text || ""); } catch {} }
  if (u.includes("/rest/v1/team_settings") && m === "POST" && /aires:/.test(String(init && init.body))) resWrites++;
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const settle = async () => { for (let i = 0; i < 4; i++) { await Promise.all(waits.splice(0)); await new Promise((r) => setTimeout(r, 20)); } };
const chatRaw = async (key, sess, ip) => {
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin, "CF-Connecting-IP": ip }, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx);
  const d = await r.json().catch(() => ({})); return d.reply || d.error || "";
};
const chat = async (key, sess, ip) => { const r = await chatRaw(key, sess, ip); await settle(); return r; };
const month = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 7);
const fus = () => (S.DB.team_settings.find((r) => r.key === "fair_use_status") || {}).value || {};
const setFus = (v) => { S.DB.team_settings = S.DB.team_settings.filter((r) => r.key !== "fair_use_status"); S.DB.team_settings.push({ key: "fair_use_status", value: v }); globalThis.__sfHardStop = null; };
const reservations = () => S.DB.team_settings.filter((r) => /^aires:/.test(String(r.key)));
const resKey = (t, n) => "aires:" + String(t).padStart(15, "0") + ":000000:" + n;
const hourly = (extra = {}) => ({ month, cap_aud: 124, spend_aud: 140.35, pct: 113, paused: true, hard_aud: 155, hard_usd: 100, hard: false, at: new Date(Date.now() - 60e3).toISOString(), counted_to: new Date(Date.now() - 61e3).toISOString(), ...extra });
let ipN = 0; const ip = () => "198.51.100." + (++ipN % 250 + 1);
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });

  // 1) No hard limit this month (like Studio's own Command): chats at once are all answered, no reservation is written.
  S.DB.team_usage = []; setFus({ month, cap_aud: 0, spend_aud: 10, at: new Date().toISOString(), counted_to: new Date().toISOString() });
  ai = 0; resWrites = 0;
  const free = await Promise.all(Array.from({ length: 5 }, (_, i) => chatRaw(wk, "sessnolimit" + String(i).padStart(5, "0"), ip()))); await settle();
  ok(ai === 5 && free.every((r) => /beginners course/i.test(r)), "With no hard limit every chat is answered by the AI (" + ai + " AI calls)");
  ok(resWrites === 0 && !reservations().length, "With no hard limit no reservation is ever written (" + resWrites + ")");

  // 2) A$140.35 of A$155 counted by the hourly check; one chat (A$4.65) is answered first, so A$10 is left.
  S.DB.team_usage = []; setFus(hourly()); tg.length = 0;
  ai = 0;
  const warm = await chat(wk, "sesswarm00000001", ip());
  ok(ai === 1 && /beginners course/i.test(warm) && !fus().hard, "A chat with A$14.65 left is answered and the limit stays off");
  ok(!reservations().length, "Its reservation is gone once its cost is saved (" + reservations().length + " left)");

  // 3) 50 chats at once with A$10 left: at most 3 reach the AI (two fit, the third may cross), all get an answer.
  ai = 0;
  const flood = await Promise.all(Array.from({ length: 50 }, (_, i) => chatRaw(wk, "sessflood" + String(i).padStart(7, "0"), ip()))); await settle();
  ok(ai >= 2 && ai <= 3, "50 chats at once with A$10 left make at most 3 AI calls (" + ai + ")");
  ok(flood.every((r) => r && r.length > 3), "Every visitor still gets an answer (" + flood.filter((r) => !r || r.length <= 3).length + " without)");
  ok(flood.filter((r) => /beginners course/i.test(r)).length === ai, "Only the chats that reached the AI got its answer");
  ok(fus().hard === true, "The hard limit is then saved on (" + JSON.stringify({ hard: fus().hard, spend: fus().spend_aud }) + ")");
  const spent = Math.round((140.35 + S.DB.team_usage.reduce((a, r) => a + (+r.cost_aud || 0), 0)) * 100) / 100;
  ok(spent <= 155 + 4.66, "The month ends at most one chat past the limit (A$" + spent + " of A$155)");
  ok(tg.filter((t) => /reached this month's AI limit/.test(t)).length === 1, "The owner is told once (" + tg.filter((t) => /reached this month's AI limit/.test(t)).length + ")");
  ok(!reservations().length, "No reservation is left behind (" + reservations().length + ")");

  // 4) A failed AI call frees its reservation; a chat right after still gets the AI.
  S.DB.team_usage = []; setFus(hourly({ spend_aud: 100 })); aiFail = 99;
  ai = 0; await chat(wk, "sessfail00000001", ip()); aiFail = 0;
  ok(ai >= 1 && !reservations().length, "A failed AI call leaves no reservation (" + reservations().length + ")");
  ai = 0; const after = await chat(wk, "sessafterfail001", ip());
  ok(ai === 1 && /beginners course/i.test(after), "The next chat is answered by the AI");

  // 5) A reservation from another copy of this Command, made just before: A$12 reserved with A$10 left -> no AI call.
  S.DB.team_usage = []; setFus(hourly({ spend_aud: 145 }));
  S.DB.team_settings.push({ key: resKey(Date.now() - 2e3, "aaaaaaaaaaaa"), value: { at: Date.now() - 2e3, aud: 12 }, updated_at: new Date().toISOString() });
  ai = 0; const held = await chat(wk, "sessheld00000001", ip());
  ok(ai === 0 && held && !/beginners course/i.test(held), "A fresh reservation from elsewhere that uses up what's left stops the AI call (" + ai + " AI calls)");
  ok(!fus().hard, "That alone never saves the limit on (nothing is spent yet)");
  // 6) The same reservation 10 minutes old (its call long finished or crashed) counts for nothing.
  S.DB.team_settings = S.DB.team_settings.filter((r) => !/^aires:/.test(String(r.key)));
  S.DB.team_settings.push({ key: resKey(Date.now() - 10 * 60e3, "bbbbbbbbbbbb"), value: { at: Date.now() - 10 * 60e3, aud: 12 }, updated_at: new Date(Date.now() - 10 * 60e3).toISOString() });
  ai = 0; const stale = await chat(wk, "sessstale0000001", ip());
  ok(ai === 1 && /beginners course/i.test(stale), "A reservation older than the AI time limit counts for nothing (" + ai + " AI calls)");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("ai reserve 77: all passed");
