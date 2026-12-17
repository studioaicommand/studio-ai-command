// v349 (58b8b9) Studio's own charter ("STUDIO AI CHARTER (owner: Ty Brazel, Studio Flow & Systems...)": Studio's mission,
// prices, how it wins clients and what Command may do on Ty's behalf) is left out of a client's build: it lives in
// 035a-studio-charter, which the client build replaces with an empty stub. On a client copy DEFAULT_CHARTER is a placeholder
// that every AI prompt and Settings › Charter swap for the client's own charter, so Command chat and the department heads
// get the business's own charter and never Studio's or the placeholder, even when no charter was ever saved.
// Studio's own Command keeps its full charter. Client build (worker-client.mjs, fake client "Test Academy"), then Studio
// build; everything mocked.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
// lines only Studio's own charter has
const MARKS = ["STUDIO AI CHARTER (owner: Ty Brazel", "Build Studio Flow & Systems into a multimillion-dollar business", "First milestone: $20,000 a month in revenue", "Ty gives up to 4 hours a day to calls", "WHAT STUDIO AI COMMAND MAY DO ON TY'S BEHALF"];

// 1. the client build carries none of Studio's charter; Studio's build carries all of it
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has its whole charter");
ok(C.includes("// 035a-studio-charter: Studio Flow's own module, not part of a client's Command."), "035a-studio-charter is a stub in the client build");

const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const raw = (srv, method, p, body, headers = { authorization: "Bearer academy-key" }) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
// the mocked AI: Command chat's first request asks one department head, every other request answers in words
const systems = []; let PLAN = [];
const sysText = (b) => typeof b.system === "string" ? b.system : Array.isArray(b.system) ? b.system.map((x) => x?.text || "").join("\n") : "";
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (!u.includes("api.anthropic.com")) return null;
  const body = JSON.parse(init.body); const s = sysText(body); systems.push(s);
  const names = (body.tools || []).map((t) => t.name);
  const last = body.messages[body.messages.length - 1];
  const back = Array.isArray(last?.content) && last.content.some((x) => x.type === "tool_result");
  if (names.includes("command_status") && !back && PLAN.length) return Response.json({ content: PLAN.map((p, i) => ({ type: "tool_use", id: "c349_" + i, name: p.name, input: p.input })), stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } });
  return Response.json({ content: [{ type: "text", text: "All good." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 2 } });
};
const STUDIO_BITS = /STUDIO AI CHARTER \(owner: Ty|multimillion-dollar business|\$20,000 a month|4 hours a day to calls|ON TY'S BEHALF/;
const SLOT = /\[\[CHARTER/;
const OWN = /Test Academy Command CHARTER|CHARTER \(owner: Tess Tester, Test Academy/;

// 2. client copy, with and without a charter of its own saved: chat, the department head and Settings › Charter all get the
//    client's own charter, never Studio's or the placeholder
for (const saved of [true, false]) {
  const tag = saved ? " (charter saved)" : " (no charter saved)";
  try {
    systems.length = 0;
    const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
    const rows = S.DB.team_settings;
    if (!saved) { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].key === "charter") rows.splice(i, 1); }
    else { for (let i = rows.length - 1; i >= 0; i--) if (rows[i].key === "charter") rows.splice(i, 1); rows.push({ key: "charter", value: "Test Academy Command CHARTER (owner: Tess Tester, Test Academy, Sydney NSW)\n\nMISSION\nHelp more people learn to meditate with us. " + "Answer every student kindly and quickly. ".repeat(10) }); }
    PLAN = [{ name: "ask_department", input: { department: "head_of_marketing", request: "Draft one Instagram post idea." } }];
    const r = await raw(S, "POST", "/api/v1/operator/chat", { message: "what should we post this week?" });
    ok(r.s === 200, "The client's Command chat answers" + tag + " (" + r.s + ")");
    const chat = systems.find((s) => /BUSINESS BRIEF:/.test(s)) || "";
    ok(chat && OWN.test(chat), "Command chat's prompt carries the client's own charter" + tag);
    const head = systems.find((s) => /=== COMPANY BRIEF ===/.test(s)) || "";
    ok(head && OWN.test(head), "The department head's prompt carries the client's own charter" + tag);
    ok(systems.length >= 2 && systems.every((s) => !SLOT.test(s)), "No AI prompt on the client copy shows the charter placeholder" + tag);
    ok(systems.every((s) => !STUDIO_BITS.test(s)), "No AI prompt on the client copy has Studio's charter" + tag);
    const g = await raw(S, "GET", "/api/v1/team/charter");
    ok(g.s === 200 && OWN.test(g.j?.charter || "") && !SLOT.test(g.t) && !STUDIO_BITS.test(g.t), "Settings › Charter shows the client's own charter" + tag);
    if (!saved) ok(g.j?.is_default === true, "...marked as the default charter drafted for them");
    await S.close();
  } catch (e) { fails.push("client part crashed" + tag + ": " + (e && e.stack || e)); }
}

// 3. Studio's own Command: its chat and Settings › Charter still get Studio's full charter
try {
  systems.length = 0; PLAN = [];
  const T = await startClient(SPATH, 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  const rows = T.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { is_studio: true, modules: cur.modules } });
  for (let i = rows.length - 1; i >= 0; i--) if (rows[i].key === "charter") rows.splice(i, 1);
  await raw(T, "POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
  const r = await raw(T, "POST", "/api/v1/operator/chat", { message: "what's going on" });
  const chat = systems.find((s) => /BUSINESS BRIEF:/.test(s)) || "";
  ok(r.s === 200 && /STUDIO AI CHARTER \(owner: Ty Brazel/.test(chat) && /multimillion-dollar business/.test(chat), "Studio's own Command chat still gets Studio's charter");
  ok(!SLOT.test(chat), "Studio's own Command never shows the placeholder");
  const g = await raw(T, "GET", "/api/v1/team/charter");
  ok(g.s === 200 && /STUDIO AI CHARTER \(owner: Ty Brazel/.test(g.j?.charter || "") && g.j?.is_default === true, "Studio's Settings › Charter still shows its default charter");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\n- ")); process.exit(1); }
console.log("\nwhitelabel charter v349: all passed");
