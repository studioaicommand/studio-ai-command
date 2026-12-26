// v514 NICE 125 (found 26 Dec): a website visitor who closed the page while the AI was still answering took everything
// with them. Cloudflare stops a request there and then once its visitor has gone, except for what it was already asked
// to wait for, and the chat only asked once the AI had answered. So the AI call was paid for but not in the month's AI
// spend, the chat wasn't in Conversations, and a name and number typed in just before leaving never reached the owner.
// The client build (and Studio's own, for its demo chats) runs here by Cloudflare's rule: when the visitor leaves, the
// request goes on only while something it asked to wait for is still going; otherwise its network is cut off there and
// then (the AI has still been paid). Everything is mocked: no real AI, GoHighLevel, Telegram, database or Cloudflare.
import path from "node:path"; import { fileURLToPath } from "node:url"; import { AsyncLocalStorage } from "node:async_hooks"; import { spawnSync } from "node:child_process";
import { setPlan } from "./lib/plan.mjs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUDIO = process.argv[2] === "studio", WORKER = path.join(ROOT, STUDIO ? "worker.mjs" : "worker-client.mjs");
const fails = []; const ok = (c, m) => { if (!c) { fails.push(m); console.log("FAIL:", m); } else console.log("✓", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(WORKER, 20000 + Math.floor(Math.random() * 20000));
const w = (await import(WORKER + "?ui")).default;
Object.assign(S.env, { METER_SETTLE_MS: "1500" });

// --- one visitor's request, the way Cloudflare runs it. GRACE stands for Cloudflare's 30 seconds after a visitor leaves.
const als = new AsyncLocalStorage(); const never = () => new Promise(() => {}); const GRACE = 4000;
const visit = async (app, env, url, { body, leaveAt = null, method = "POST", headers = {} } = {}) => {
  const rq = { leaveAt, left: false, ended: false, cut: 0, open: new Set(), held: 0 };
  let go; rq.gone = new Promise((r) => { go = r; }); rq.leave = () => { if (!rq.left) { rq.left = true; if (!rq.open.size) rq.ended = true; go(); } };
  await als.run(rq, async () => {
    const ctx = { waitUntil(p) { rq.held++; const q = Promise.resolve(p).catch(() => {}).then(() => rq.open.delete(q)); rq.open.add(q); }, passThroughOnException() {} };
    const work = (async () => { const r = await app.fetch(new Request(url, { method, headers: { "content-type": "application/json", origin: new URL(url).origin, "CF-Connecting-IP": "198.51.100." + (++ip % 250 + 1), ...headers }, body: body === undefined ? undefined : JSON.stringify(body) }), env, ctx); return { status: r.status, text: await r.text() }; })();
    work.catch(() => {});
    rq.answer = await Promise.race([work, rq.gone]);
    const stop = Date.now() + GRACE;
    while (rq.open.size && Date.now() < stop) await Promise.race([Promise.all(rq.open), sleep(50)]);
    rq.slow = rq.open.size > 0; rq.ended = true;
  });
  return rq;
};
let ip = 0, paid = 0, answers = () => null; const alerts = [], tg = [];
const say = (text) => ({ content: [{ type: "text", text }], stop_reason: "end_turn" });
L.hooks.before = async (u, m, init) => {
  const rq = als.getStore(); const off = () => { if (rq && rq.ended) { rq.cut++; return true; } return false; };
  if (off()) return never();
  if (rq && rq.leaveAt && rq.leaveAt(u, m)) setTimeout(rq.leave, 5);
  if (u.includes("api.anthropic.com")) {
    paid++; await sleep(80); if (off()) return never();
    return Response.json({ model: "claude-sonnet-4-test", usage: { input_tokens: 1000000, output_tokens: 100 }, ...(answers(JSON.parse(init.body)) || say("Our beginners course starts in January.")) });
  }
  if (u.includes("api.telegram.org")) { await sleep(10); if (off()) return never(); if (/sendMessage/.test(u)) { try { tg.push(JSON.parse(init.body).text || ""); } catch {} } }
  if (u.includes("leadconnectorhq.com") && m === "POST") {
    await sleep(10); if (off()) return never();
    let b = {}; try { b = JSON.parse(init.body); } catch {}
    if (/\/contacts\/upsert/.test(u)) return Response.json({ contact: { id: "owner1" } });
    if (/\/conversations\/messages/.test(u)) { alerts.push({ type: b.type, to: b.contactId, text: String(b.message || b.html || b.subject || "") }); return Response.json({ messageId: "m" + alerts.length }); }
  }
  if (u.includes("/rest/v1/") && m !== "GET") { await sleep(10); if (off()) return never(); }
  return null;
};
const midAnswer = (u) => u.includes("api.anthropic.com");
const month = new Date(Date.now() + 10 * 36e5).toISOString().slice(0, 7);
const fresh = (spend = 10) => {
  paid = 0; alerts.length = 0; tg.length = 0; answers = () => null; globalThis.__sfHardStop = undefined;
  S.DB.team_usage = []; S.DB.client_conversations = [];
  S.DB.team_settings = S.DB.team_settings.filter((r) => r.key !== "fair_use_status" && !/^(aires|walert|wchat):/.test(r.key));
  S.DB.team_settings.push({ key: "fair_use_status", value: { month, spend_aud: spend, cap_aud: 100, hard_aud: 155, hard: false, at: new Date(Date.now() - 1000).toISOString(), counted_to: new Date(Date.now() - 1000).toISOString() } });
};
const costs = () => (S.DB.team_usage || []).filter((r) => /^meter:/.test(String(r.source)) && +r.cost_aud > 3).length;
const convs = () => S.DB.client_conversations || [];
const held = () => S.DB.team_settings.filter((r) => /^aires:/.test(String(r.key))).length;
const hard = () => !!(S.DB.team_settings.find((r) => r.key === "fair_use_status") || {}).value?.hard;
const sess = (n) => "visitor" + String(n).padStart(9, "0");
try {
  if (STUDIO) {
    S.DB.team_settings = []; fresh();
    answers = () => say("We're open from 7am.");
    const env2 = { STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "fake", ANTHROPIC_API_KEY: "a", METER_SETTLE_MS: "1500" };
    const demo = await visit(w, env2, "https://studioflowandsystems.app/demo/karinya/chat", { body: { messages: [{ role: "user", content: "What time do you open?" }] }, leaveAt: midAnswer }); await sleep(200);
    ok(demo.left && paid === 1 && costs() === 1, "A prospect who leaves a demo chat on Studio's own Command mid-answer: its AI cost is counted (" + costs() + " of " + paid + ")");
    ok(/open from 7am/.test(JSON.stringify(S.DB)), "...and what they asked is kept");
    process.exit(fails.length ? 1 : 0);
  }
  await setPlan(w, S.env, S.origin, "growth");
  const wk = (await S.call("/api/v1/team/site-widget"))?.key;
  const row = (S.DB.agent_clients || []).find((c) => JSON.stringify(c).includes(wk));
  row.status ||= "live"; Object.assign(row, { alert_email: "tess@academy.test", alert_phone: "0400111222", alert_name: "Tess", ghl_contact_id: "owner1" });
  await sleep(100);
  const chat = (n, text, o = {}) => visit(w, S.env, S.origin + "/api/v1/w/" + wk + "/chat", { body: { session: sess(n), page: "https://academy.test/courses", messages: [{ role: "user", content: text }] }, ...o });

  // 1) a question, and gone while the AI answers
  fresh();
  const one = await chat(1, "When does the beginners course start?", { leaveAt: midAnswer }); await sleep(100);
  ok(one.left && paid === 1 && !one.answer, "A visitor asks a question and closes the page while the AI is answering (" + paid + " AI call paid for)");
  ok(costs() === 1, "That AI call is in the month's AI spend (" + costs() + " of 1)");
  ok(convs().length === 1 && /beginners course start\?/.test(JSON.stringify(convs())) && /starts in January/.test(JSON.stringify(convs())), "The chat is in Conversations, question and answer (" + convs().length + ")");
  ok(+(S.DB.agent_clients.find((c) => c.id === row.id).day_count || 0) >= 1, "It counts in the day's chats");
  ok(held() === 0, "No reservation of the month's AI money is left behind (" + held() + ")");
  ok(one.cut === 0 && !one.slow, "Nothing was cut off, and nothing is kept open once it's done (" + one.cut + ")");

  // 2) a name and number, and gone: the owner still hears about it, once
  fresh();
  answers = (b) => (JSON.stringify(b.messages).includes("tool_result") ? say("Thanks Gus, the team will call you.") : { content: [{ type: "tool_use", id: "t1", name: "pass_to_team", input: { name: "Gus Lane", phone: "0400 555 666", reason: "Beginners course" } }], stop_reason: "tool_use" });
  const two = await chat(2, "I'm Gus Lane, 0400 555 666, please call me about the beginners course", { leaveAt: midAnswer }); await sleep(100);
  ok(two.left && paid === 2 && costs() === 2, "A visitor leaves a name and number and closes the page: both AI calls are counted (" + costs() + " of 2)");
  const lead = convs()[0]?.lead;
  ok(lead && lead.name === "Gus Lane" && /555 666/.test(lead.phone), "The enquiry is saved on the chat");
  const sms = alerts.filter((a) => a.type === "SMS" && /Gus Lane/.test(a.text)), mail = alerts.filter((a) => a.type === "Email" && /Gus Lane/.test(a.text));
  ok(sms.length === 1 && mail.length === 1, "The owner gets the enquiry once by text and once by email (" + sms.length + ", " + mail.length + ")");

  // 3) the visitor who stays: the same answer, everything once
  fresh();
  const stay = await chat(3, "When does the beginners course start?"); await sleep(100);
  ok(stay.answer?.status === 200 && /starts in January/.test(stay.answer.text), "A visitor who stays gets the answer");
  ok(paid === 1 && costs() === 1 && convs().length === 1 && convs()[0].messages.length === 2, "...and it's counted and saved once (" + costs() + ", " + convs().length + ")");

  // 4) twenty at once, all gone mid-answer
  fresh();
  const many = await Promise.all(Array.from({ length: 20 }, (_, i) => chat(100 + i, "When does the course start?", { leaveAt: midAnswer }))); await sleep(200);
  ok(many.every((v) => v.left) && paid === 20 && costs() === 20 && convs().length === 20, "20 visitors leave at once: every AI call is counted, every chat saved (" + costs() + " and " + convs().length + " of " + paid + ")");

  // 5) the visitor who left took the month past its limit: it goes on, and the owner is told once
  fresh(153);
  await chat(5, "When does the course start?", { leaveAt: midAnswer }); await sleep(300);
  const told = tg.filter((t) => /reached this month's AI limit/.test(t)).length;
  ok(costs() === 1 && hard() && told === 1, "A chat left mid-answer that reaches the month's AI limit switches the limit on and tells the owner once (on: " + hard() + ", told: " + told + ")");

  // 6) a voice caller's details, and the page closed while they're being passed on
  fresh();
  const v = await visit(w, S.env, S.origin + "/api/v1/w/" + wk + "/voice-lead", { body: { session: "v" + sess(6), args: { name: "Mia Hart", phone: "0400 777 888", reason: "Trial class" } }, leaveAt: (u, m) => m === "GET" && u.includes("client_conversations") }); await sleep(100);
  ok(v.left && alerts.some((a) => a.type === "SMS" && /Mia Hart/.test(a.text)) && convs().some((c) => c.lead?.name === "Mia Hart"), "A voice caller who closes the page as their details are passed on: the owner is told and the enquiry saved");

  // 7) only looking at the chat isn't kept open
  fresh();
  const look = await visit(w, S.env, S.origin + "/w/" + wk, { method: "GET" });
  ok(look.answer?.status === 200 && look.held === 0, "Opening the chat isn't kept open (" + look.held + ")");

  // 8) Studio's own prospect demo chat, in a run of its own (one Command to a process, as on Cloudflare)
  const st = spawnSync(process.execPath, [...process.execArgv, fileURLToPath(import.meta.url), "studio"], { encoding: "utf8", timeout: 120000 });
  for (const l of String(st.stdout).split("\n")) if (/^(✓|FAIL:)/.test(l)) ok(l[0] === "✓", l.replace(/^(✓|FAIL:) /, ""));
  ok(st.status === 0 || /FAIL:/.test(st.stdout), "The Studio run finished" + (st.status === 0 ? "" : ": " + String(st.stderr).slice(0, 300)));
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { console.log(fails.length + " failed"); process.exit(1); }
console.log("visitor leaves 125: all passed");
process.exit(0);
