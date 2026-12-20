// v413 (PREMIUM 2a) "Do AI assistants recommend you?" monthly check. Test Academy (a real client build,
// worker-client.mjs, Sydney time, location Paddington) has three offers. Once a month from 6am its own time the hourly
// run asks an AI assistant with web search three questions a local would ask about those offers in Paddington, and
// keeps for each whether Test Academy was named, where it came in the list and who was named instead. The AI is never
// told whose Command is asking (no client banner, no business name), each question is metered as ai_visibility with its
// web searches, nothing is sent to anyone, and it runs once a month. A question that fails is asked again next hour
// (only that one), a check stops at its money cap, and with the AI limit reached or no AI key nothing is asked.
// GET /value/ai-seen returns the result for the screens (2b). Everything mocked in memory.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso);
const DBS = { "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 77 } }, { key: "client_offers", value: { items: [{ name: "Beginner pottery course", price: "$240" }, { name: "Wheel throwing class - 6 weeks", price: "$320" }, { name: "Kids clay club (Saturdays)" }] } }], team_actions: [], team_usage: [] } };
let seq = 0;
const val = (r, kk) => kk.includes("->>") ? ((r[kk.split("->>")[0]] || {})[kk.split("->>")[1]]) : r[kk];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([kk]) => !["select", "limit", "order", "offset", "on_conflict"].includes(kk)).every(([kk, v]) => { const m = v.match(/^(eq|gte|lte|neq|in|is|like)\.(.*)$/); if (!m) return true; const x = String(val(r, kk) ?? ""); if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(x); if (m[1] === "is") return m[2] === "null" ? val(r, kk) == null : true; return true; });
const tgs = [], ais = [], posted = []; let failQ = null, aiCredit = true;
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
const errs = []; console.error = ((ce) => (...a) => { errs.push(a.join(" ")); if (/^FAIL:/.test(String(a[0]))) ce(...a); })(console.error);
const ANSWERS = [
  [/beginner pottery course/i, "1. Clay Corner: friendly small classes.\n2. Test Academy: great beginner course, lovely teachers.\n3. Mud Studio: evening sessions.\nNAMED: [\"Clay Corner\", \"Test Academy\", \"Mud Studio\"]"],
  [/wheel throwing class/i, "Clay Corner and Paddington Pottery both run wheel classes.\nNAMED: [\"Clay Corner\", \"Paddington Pottery\", \"Clay Corner\"]"],
  [/kids clay club/i, "Test Academy Paddington runs a Saturday kids club with great reviews.\nNAMED: [\"Test Academy Paddington\"]"]
];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) { if (m !== "GET" && !u.includes("/search")) posted.push(u); return Response.json({ contacts: [], conversations: [], messages: [], calendars: [], events: [], pipelines: [] }); }
  if (u.includes("api.telegram.org")) { if (/sendMessage/.test(u)) tgs.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: tgs.length } }); }
  if (u.includes("api.anthropic.com")) {
    const sys = typeof body.system === "string" ? body.system : JSON.stringify(body.system || ""); const msg = JSON.stringify(body.messages || []);
    if (!/like ChatGPT or Google's AI answers/.test(sys + msg)) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
    const q = (body.messages && body.messages[0] && body.messages[0].content) || "";
    ais.push({ sys, q: String(q), tools: body.tools || [], at: NOW });
    if (!aiCredit) return new Response(JSON.stringify({ type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API" } }), { status: 400 });
    if (failQ && failQ.test(q)) return new Response(JSON.stringify({ type: "error", error: { type: "api_error", message: "Internal server error" } }), { status: 500 });
    const a = ANSWERS.find(([re]) => re.test(q));
    return Response.json({ model: "claude-haiku-5-5", content: [{ type: "server_tool_use", id: "s1", name: "web_search", input: { query: q } }, { type: "web_search_tool_result", tool_use_id: "s1", content: [] }, { type: "text", text: a ? a[1] : "NAMED: []" }], stop_reason: "end_turn", usage: { input_tokens: 4000, output_tokens: 300, server_tool_use: { web_search_requests: 3 } } }); }
  return Response.json({}); };
globalThis.caches = undefined;

const acad = (await import(WC + "?seen413")).default;
const envA = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "ghl", SEAL_KEY: "a".repeat(64), STUDIO_TEST_KEY: "acad-key", SETUP_TOKEN: "setup-acad", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", PUBLIC_ORIGIN: "https://test-academy.test", TELEGRAM_BOT_TOKEN: "tg-acad", GHL_LOCATION_ID: "loc-acad" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (env, p, b) => { waits.length = 0; const r = await acad.fetch(new Request(env.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hour = async (env, iso) => { NOW = Z(iso); waits.length = 0; await acad.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await drain(); };
const seen = () => (DBS["sb-acad.test"].team_settings.find((x) => x.key === "ai_seen") || {}).value || {};
const month = (k) => (seen().months || {})[k] || {};
const health = () => ((DBS["sb-acad.test"].team_settings.find((x) => x.key === "cron_health") || {}).value || {}).steps || {};

NOW = Z("2026-12-10T01:00:00Z");
let r = await call(envA, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, location: "Paddington", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (Sydney time, Paddington)");

// 1. 5am Sydney (18:00 UTC, daylight saving): too early, nothing asked
await hour(envA, "2026-12-14T18:00:00Z");
assert(ais.length === 0, "Before 6am its own time nothing is asked (" + ais.length + ")");

// 2. 7am Sydney: the month's check runs on the hourly run
await hour(envA, "2026-12-14T20:00:00Z");
assert(ais.length === 3, "The hourly run asks the AI three questions once the day starts (" + ais.length + ")");
const qs = ais.map((a) => a.q);
assert(/beginner pottery course/.test(qs[0]) && /wheel throwing class/.test(qs.join(" ")) && /kids clay club/.test(qs.join(" ")), "The questions come from Test Academy's own offers, without prices (" + qs.join(" | ") + ")");
assert(qs.every((q) => /Paddington/.test(q)) && !qs.some((q) => /\$|240|Saturdays\)/.test(q)), "Every question is asked about Paddington, its own place, the way a local would ask");
assert(ais.every((a) => !/Test Academy|Tess|THIS COMMAND BELONGS/.test(a.sys + a.q)), "The AI is never told whose Command is asking (no business name, no client banner), so it isn't steered");
assert(ais.every((a) => a.tools.length === 1 && a.tools[0].type === "web_search_20250305" && a.tools[0].max_uses <= 3 && /Sydney/.test(a.tools[0].user_location?.timezone || "")), "Each question uses web search (up to 3 searches) from Test Academy's own place");
const m1 = month("2026-12");
assert(m1.done && m1.asked === 3 && m1.named === 2, "December is saved: named in 2 of 3 answers (" + m1.named + " of " + m1.asked + ")");
const [a1, a2, a3] = m1.questions || [];
assert(a1 && a1.named === true && a1.rank === 2 && JSON.stringify(a1.competitors) === JSON.stringify(["Clay Corner", "Mud Studio"]), "Question 1: named second, with who was named instead (" + JSON.stringify(a1) + ")");
assert(a2 && a2.named === false && a2.rank === null && JSON.stringify(a2.competitors) === JSON.stringify(["Clay Corner", "Paddington Pottery"]), "Question 2: not named, and the businesses named instead are kept once each");
assert(a3 && a3.named === true && a3.rank === 1 && !a3.competitors.length, "Question 3: named first (as \"Test Academy Paddington\")");
assert(m1.questions.every((x) => x.excerpt && !/NAMED:/.test(x.excerpt) && x.excerpt.length <= 600), "A short excerpt of each answer is kept, without the list line");
const use = (DBS["sb-acad.test"].team_usage || []).filter((x) => x.source === "meter:ai_visibility");
assert(use.length === 3 && use.every((x) => x.web_searches === 3 && x.cost_usd >= 0.03), "Each question is metered as ai_visibility on Test Academy, web searches included (" + use.length + " rows)");
assert(Math.abs(m1.cost_usd - use.reduce((s, x) => s + x.cost_usd, 0)) < 0.001, "The check keeps what it cost (US$" + m1.cost_usd + ")");
assert(!tgs.some((t) => /recommend|Clay Corner|AI assistant/i.test(t)) && !posted.length && !(DBS["sb-acad.test"].team_actions || []).length, "Nothing is sent to anyone, posted or queued for approval");
assert(health()["AI assistant check"] && health()["AI assistant check"].s === "ok", "The hourly job health shows the AI assistant check ran fine");

// 3. Later the same month: nothing asked again
await hour(envA, "2026-12-15T02:00:00Z");
await hour(envA, "2026-12-28T02:00:00Z");
assert(ais.length === 3, "It runs once a month: later hours and days ask nothing (" + ais.length + ")");

// 4. The result for the screens (owner only, like the rest of Value)
r = await call(envA, "/value/ai-seen");
assert(r.s === 200 && r.j.ok && r.j.latest && r.j.latest.month === "2026-12" && r.j.latest.named === 2 && r.j.latest.asked === 3 && r.j.latest.questions.length === 3, "GET /value/ai-seen returns December's result: named in 2 of 3");
assert(r.j.latest.questions[0].competitors.includes("Clay Corner") && r.j.history.length === 1, "...with who was named instead, and the month history");

// 5. January: one question fails; the answered ones are kept and only the failed one is asked next hour
failQ = /wheel throwing class/i;
const nJan = ais.length;
await hour(envA, "2026-12-31T20:00:00Z"); // 7am 1 Jan Sydney
const j1 = month("2027-01");
assert(ais.length - nJan === 3 && j1.asked === 2 && !j1.done && /500/.test(j1.error || ""), "January: a question the AI fails on leaves the month open with the 2 answers kept (" + j1.asked + ")");
assert(health()["AI assistant check"] && health()["AI assistant check"].s === "fail", "...and the job health shows it didn't finish");
failQ = null;
await hour(envA, "2026-12-31T21:00:00Z");
const j2 = month("2027-01");
assert(ais.length - nJan === 4 && /wheel throwing class/.test(ais[ais.length - 1].q), "Next hour only the failed question is asked again (" + (ais.length - nJan) + " calls in January)");
assert(j2.done && j2.asked === 3 && j2.named === 2 && !j2.error, "January is then complete: named in 2 of 3");
r = await call(envA, "/value/ai-seen");
assert(r.j.latest.month === "2027-01" && r.j.history.length === 2 && month("2026-12").named === 2, "December's result is kept beside January's");

// 6. February with a tiny money cap: one question, then it stops and keeps what it has
const envCap = { ...envA, AI_SEEN_MAX_USD: "0.02" };
const nFeb = ais.length;
await hour(envCap, "2027-01-31T20:00:00Z");
const f1 = month("2027-02");
assert(ais.length - nFeb === 1 && f1.done && f1.capped && f1.asked === 1, "Over its money cap the check stops after the first question and keeps it (" + (ais.length - nFeb) + " calls)");
await hour(envCap, "2027-01-31T21:00:00Z");
assert(ais.length - nFeb === 1, "...and doesn't try again that month");

// 7. March: the AI out of credit: nothing kept as a result, no try counted, it waits
aiCredit = false;
const nMar = ais.length;
await hour(envA, "2027-02-28T20:00:00Z");
assert(!(month("2027-03").asked > 0) && !month("2027-03").done && !((seen().tries || {})["2027-03"] > 0), "With the AI out of credit nothing is saved as an answer and no try is counted");
aiCredit = true;
await hour(envA, "2027-02-28T21:00:00Z");
assert(month("2027-03").done && month("2027-03").asked === 3, "Once the AI has credit again the check runs that month");

// 8. April: this month's AI limit reached: Check now asks nothing and says so
NOW = Z("2027-04-02T02:00:00Z");
DBS["sb-acad.test"].team_settings = DBS["sb-acad.test"].team_settings.filter((x) => x.key !== "fair_use_status").concat([{ key: "fair_use_status", value: { hard: true, month: "2027-04", spend_aud: 200, hard_aud: 155 } }]);
const nApr = ais.length;
r = await call(envA, "/value/ai-seen/check", {});
assert(r.s === 200 && r.j.ok === false && r.j.skipped === "ai_limit" && ais.length === nApr, "With the monthly AI limit reached, Check now asks nothing and says why (" + JSON.stringify(r.j).slice(0, 160) + ")");
DBS["sb-acad.test"].team_settings = DBS["sb-acad.test"].team_settings.filter((x) => x.key !== "fair_use_status");

// 9. No AI key: nothing asked, plain answer
NOW = Z("2027-04-02T04:00:00Z");
const envNo = { ...envA }; delete envNo.ANTHROPIC_API_KEY;
r = await call(envNo, "/value/ai-seen/check", {});
assert(r.j && r.j.ok === false && /ANTHROPIC_API_KEY|AI key/.test(r.j.error || "") && ais.length === nApr, "With no AI key, Check now asks nothing and says so (" + r.s + " " + JSON.stringify(r.j).slice(0, 200) + ")");
await hour(envNo, "2027-04-02T05:00:00Z");
assert(ais.length === nApr && !month("2027-04").asked, "...and the hourly run skips it cleanly");

// 10. Check now with the AI back: April is checked on demand
r = await call(envA, "/value/ai-seen/check", {});
assert(r.s === 200 && r.j.ok && r.j.result && r.j.result.asked === 3 && ais.length - nApr === 3, "Check now runs the month's check on demand (" + (ais.length - nApr) + " calls)");
r = await call(envA, "/value/ai-seen/check", {});
assert(r.j.ok && r.j.recent && ais.length - nApr === 3, "Pressing it again within minutes doesn't ask again");

console.log(`\n${n} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
