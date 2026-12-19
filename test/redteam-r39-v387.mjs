// v387 red team R39 (19 Dec 2026 20:35): once the monthly AI limit was saved on, a copy of the worker that had read
// "limit not on" less than a minute before (meterHardStop keeps that for 60s) went on making AI calls with no check:
// v383's reservation returned "no limit to check" exactly when the status said hard. On the client build (Test Academy
// on Growth, everything mocked, chats cost A$4.65): one chat with plenty left (this copy now remembers "not on"),
// another copy saves fair_use_status hard: true at A$160 of A$155, then 20 chats arrive from 20 addresses. Now none of
// them reaches the AI, every visitor still gets an answer, no reservation is written, and this copy remembers the stop
// for the chats after. A status saved hard for an earlier month never stops this month's calls.
import path from "node:path"; import { fileURLToPath } from "node:url";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
S.env.METER_LIVE_CHECK_MS = "0";
let ai = 0, resWrites = 0;
L.hooks.before = async (u, m, init) => {
  if (u.includes("api.anthropic.com")) {
    ai++;
    await new Promise((r) => setTimeout(r, 30));
    return Response.json({ model: "claude-sonnet-4-test", content: [{ type: "text", text: JSON.stringify({ reply: "Our beginners course starts in January.", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1000000, output_tokens: 0 } });
  }
  if (u.includes("/rest/v1/team_settings") && m === "POST" && /aires:/.test(String(init && init.body))) resWrites++;
  return null;
};
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const settle = async () => { for (let i = 0; i < 4; i++) { await Promise.all(waits.splice(0)); await new Promise((r) => setTimeout(r, 20)); } };
const chatRaw = async (key, sess, ip) => {
  const r = await w.fetch(new Request(S.origin + "/api/v1/w/" + key + "/chat", { method: "POST", headers: { "content-type": "application/json", origin: S.origin, "CF-Connecting-IP": ip }, body: JSON.stringify({ session: sess, messages: [{ role: "user", content: "When does the beginners course start?" }] }) }), S.env, ctx);
  const d = await r.json().catch(() => ({})); return d.reply || d.error || "";
};
const month = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 7);
const lastMonth = (() => { const [y, mo] = month.split("-").map(Number); const d = new Date(Date.UTC(y, mo - 2, 15)); return d.toISOString().slice(0, 7); })();
const fus = () => (S.DB.team_settings.find((r) => r.key === "fair_use_status") || {}).value || {};
// saved straight into the database, as another copy of the worker would: this copy's memory is left as it was
const saveFus = (v) => { S.DB.team_settings = S.DB.team_settings.filter((r) => r.key !== "fair_use_status"); S.DB.team_settings.push({ key: "fair_use_status", value: v }); };
const reservations = () => S.DB.team_settings.filter((r) => /^aires:/.test(String(r.key)));
const status = (extra = {}) => ({ month, cap_aud: 124, spend_aud: 100, pct: 81, paused: false, hard_aud: 155, hard_usd: 100, hard: false, at: new Date(Date.now() - 60e3).toISOString(), counted_to: new Date(Date.now() - 61e3).toISOString(), ...extra });
let ipN = 0; const ip = () => "203.0.113." + (++ipN % 250 + 1);
try {
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  ok(/^[a-f0-9]{24}$/.test(wk || ""), "Test Academy has its own website receptionist");
  const row = () => (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  if (row()) Object.assign(row(), { status: row().status || "live" });

  // 1) Plenty left: one chat is answered, so this copy remembers "limit not on" for the next minute.
  S.DB.team_usage = []; saveFus(status()); globalThis.__sfHardStop = null;
  ai = 0; const warm = await chatRaw(wk, "sesswarmr3900001", ip()); await settle();
  ok(ai === 1 && /beginners course/i.test(warm), "With A$55 left a chat is answered by the AI");
  ok(globalThis.__sfHardStop && globalThis.__sfHardStop.v === false, "This copy now remembers the limit as not on");

  // 2) Another copy saves the limit on (A$160 of A$155); 20 chats arrive at once from 20 addresses.
  saveFus(status({ spend_aud: 160, pct: 129, paused: true, hard: true, live: true, at: new Date().toISOString(), counted_to: new Date(Date.now() - 1e3).toISOString() }));
  ai = 0; resWrites = 0;
  const flood = await Promise.all(Array.from({ length: 20 }, (_, i) => chatRaw(wk, "sessr39flood" + String(i).padStart(4, "0"), ip()))); await settle();
  ok(ai === 0, "Once the limit is saved on, 20 chats at once make no AI call (" + ai + ")");
  ok(flood.every((r) => r && r.length > 3 && !/beginners course/i.test(r)), "Every visitor still gets an answer, none from the AI (" + flood.filter((r) => !r || r.length <= 3).length + " without)");
  ok(resWrites === 0 && !reservations().length, "No reservation is written for a month already stopped (" + resWrites + ")");
  ok(globalThis.__sfHardStop && globalThis.__sfHardStop.v === true, "This copy now remembers the stop");
  ok(fus().hard === true && fus().spend_aud === 160, "The saved status is left as it was");
  ai = 0; const later = await chatRaw(wk, "sessr39later0001", ip()); await settle();
  ok(ai === 0 && later && !/beginners course/i.test(later), "A chat right after is held too (" + ai + " AI calls)");

  // 3) A status saved hard for last month never stops this month's calls.
  S.DB.team_usage = []; saveFus(status({ month: lastMonth, spend_aud: 160, hard: true })); globalThis.__sfHardStop = null;
  ai = 0; const fresh = await chatRaw(wk, "sessr39fresh0001", ip()); await settle();
  ok(ai === 1 && /beginners course/i.test(fresh), "Last month's saved stop doesn't hold this month's chats (" + ai + " AI calls)");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("redteam r39: all passed");
