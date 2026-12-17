// v329 (red team R31) A client's own Command AI (app chat, Telegram, voice, /operator/tool) is never offered and never runs
// Studio's own sales tools and shifts: growth_pack, outreach_plan, fix_demo_photos, clients_overview, update_client,
// update_offer, offers_catalog, update_offers_page, browser_task(_status) and Studio's prospecting tools are left out of every
// AI request on a client copy and answer "That isn't part of this Command." if called anyway; run_team_shift and the shift
// route refuse every shift a client copy doesn't run (anything outside v276's INST_SHIFTS_ON: prospect hunts,
// market_research, evolve_research, import_review, back_office) so no hunt, job, report or AI call happens; team_control lists only the business's own
// shifts; send_telegram_to_ty is headed with the client's own product name, never Studio's. Studio's own Command keeps them.
// Client build (worker-client.mjs, fake client "Test Academy"), then Studio build (worker.mjs); everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const CPATH = path.join(ROOT, "worker-client.mjs");
const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
const W = (await import(CPATH + "?ui")).default;
const raw = (srv, method, p, body, headers = { authorization: "Bearer academy-key" }) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const sec = async (k) => { const d = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(k + "|telegram")); return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 48); };
const box = []; S.env.COMMAND_QUEUE = { send: async (b) => { box.push(b); } };
const qctx = { waitUntil(p) { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} };
const drain = async () => { for (const b of box.splice(0)) await W.queue({ messages: [{ body: b, ack() {}, retry() {} }] }, S.env, qctx); };
let upd = 7000;
const say = async (text) => raw(S, "POST", "/api/v1/telegram/hook", { update_id: ++upd, message: { message_id: upd, date: Math.floor(Date.now() / 1000), chat: { id: 7 }, from: { id: 7, username: "owner" }, text } }, { "X-Telegram-Bot-Api-Secret-Token": await sec("academy-key") });

const HIDDEN = ["growth_pack", "outreach_plan", "fix_demo_photos", "clients_overview", "update_client", "update_offer", "offers_catalog", "update_offers_page", "browser_task", "browser_task_status", "query_prospects", "start_clinic_hunt", "outreach_snapshot"];
const STUDIO_SHIFTS = ["prospect_hunt", "prospect_hunt_pm", "prospect_hunt_eve", "market_research", "evolve_research", "import_review", "back_office"];
const NOT_HERE = /isn't part of this Command/;
// the mocked AI: the first request of a turn calls every tool in PLAN; the next one (with the results) answers in words
let PLAN = []; const offered = []; const results = []; let aiCalls = 0; const tgs = [];
hooks.before = async (u, m, init) => {
  if (u.includes("api.telegram.org")) { try { tgs.push(JSON.parse(init.body).text || ""); } catch {} return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) {
    aiCalls++;
    const body = JSON.parse(init.body);
    const names = (body.tools || []).map((t) => t.name).filter(Boolean);
    if (!names.includes("command_status")) return null;
    offered.push({ names, tools: body.tools });
    const last = body.messages[body.messages.length - 1];
    const back = Array.isArray(last?.content) ? last.content.filter((x) => x.type === "tool_result") : [];
    if (back.length) { for (const r of back) results.push({ id: r.tool_use_id, text: typeof r.content === "string" ? r.content : JSON.stringify(r.content) }); return Response.json({ content: [{ type: "text", text: "Done." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 2 } }); }
    if (!PLAN.length) return Response.json({ content: [{ type: "text", text: "All good." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 2 } });
    return Response.json({ content: PLAN.map((p, i) => ({ type: "tool_use", id: "r31_" + i + "_" + p.name, name: p.name, input: p.input || {} })), stop_reason: "tool_use", usage: { input_tokens: 10, output_tokens: 5 } });
  }
  return null;
};
const res = (name) => results.filter((r) => r.id.endsWith("_" + name)).map((r) => r.text);
const shiftJobs = () => (S.DB.studio_command_jobs || []).filter((j) => STUDIO_SHIFTS.includes(j.params?.shift_id) || /hunt/i.test(j.request || "") || /hunt/i.test(j.title || ""));
const huntReports = () => (S.DB.team_reports || []).filter((r) => r.subkind === "prospect_hunt" || /hunt/i.test(r.title || ""));
const studioText = (t) => /Studio Flow|Studio AI|\bTy\b|Ty's|\$697|\$1,500|AI Front Desk/.test(t);

try {
  // 1. app chat: the AI request lists none of Studio's tools; calling them anyway runs nothing
  PLAN = [...HIDDEN.map((name) => ({ name, input: name === "browser_task" ? { goal: "Look up our leads in GoHighLevel" } : name === "growth_pack" ? { action: "run" } : name === "update_offer" || name === "update_offers_page" || name === "update_client" ? { client: "x", changes: { monthly: 1 } } : {} })),
    { name: "run_team_shift", input: { shift_id: "prospect_hunt" } }, { name: "run_team_shift", input: { shift_id: "market_research" } }];
  PLAN = PLAN.map((p, i) => ({ ...p })); // ids carry the tool name
  let r = await raw(S, "POST", "/api/v1/operator/chat", { message: "what's going on" });
  ok(r.s === 200 && offered.length >= 1, "The app chat runs on the client build (" + r.s + ")");
  const first = offered[0] || { names: [], tools: [] };
  ok(HIDDEN.every((n) => !first.names.includes(n)), "The client's AI request lists none of Studio's tools (" + HIDDEN.filter((n) => first.names.includes(n)).join(", ") + ")");
  ok(first.names.includes("run_team_shift") && first.names.includes("team_control") && first.names.includes("list_approvals"), "The business's own tools are still offered (run_team_shift, team_control, list_approvals)");
  const rts = first.tools.find((t) => t.name === "run_team_shift");
  ok(rts && !/prospect_hunt|brand_radar|market_research|our own website/.test(rts.description || ""), "run_team_shift on a client names none of Studio's shifts");
  for (const n of HIDDEN) ok(res(n).length && res(n).every((t) => (NOT_HERE.test(t) || /operator tool is not allowed/.test(t)) && !studioText(t)), n + " called anyway answers \"isn't part of this Command\" (" + (res(n)[0] || "no result").slice(0, 90) + ")");
  ok(res("run_team_shift").length === 2 && res("run_team_shift").every((t) => NOT_HERE.test(t)), "run_team_shift prospect_hunt / market_research are refused (" + (res("run_team_shift")[0] || "").slice(0, 90) + ")");
  ok(box.length === 0 && shiftJobs().length === 0 && huntReports().length === 0 && !(S.DB.team_hunts || []).length, "No hunt, job or report was made");
  ok(!(S.DB.team_settings || []).some((x) => x.key === "browser_task"), "No browser task was started");

  // 2. /operator/tool (what voice uses) refuses the same tools and shifts
  for (const n of ["offers_catalog", "outreach_plan", "growth_pack", "clients_overview", "browser_task", "query_prospects"]) {
    r = await raw(S, "POST", "/api/v1/operator/tool", { name: n, arguments: n === "growth_pack" ? { action: "status" } : n === "browser_task" ? { goal: "Look up our leads" } : {} });
    const t = JSON.stringify(r.j || r.t);
    ok(NOT_HERE.test(t) && !studioText(t), "/operator/tool " + n + " is refused (" + t.slice(0, 90) + ")");
  }
  r = await raw(S, "POST", "/api/v1/operator/tool", { name: "run_team_shift", arguments: { shift_id: "prospect_hunt_pm" } });
  ok(NOT_HERE.test(JSON.stringify(r.j)) && box.length === 0, "/operator/tool run_team_shift prospect_hunt_pm is refused");

  // 3. team_control shows only the business's own shifts and can't switch a Studio shift on
  r = await raw(S, "POST", "/api/v1/operator/tool", { name: "team_control", arguments: { action: "overview" } });
  const ov = r.j?.result || {};
  const ids = (ov.shifts || []).map((s) => s.id);
  ok(ids.length > 0 && ids.includes("morning_briefing") && STUDIO_SHIFTS.every((id) => !ids.includes(id)) && !(ov.departments || []).some((d) => d.shifts.some((s) => STUDIO_SHIFTS.includes(s))), "team_control overview lists the business's own shifts and none of Studio's (" + ids.filter((i) => STUDIO_SHIFTS.includes(i)).join(", ") + ")");
  const before = JSON.stringify((S.DB.team_settings.find((x) => x.key === "shifts") || {}).value || null);
  r = await raw(S, "POST", "/api/v1/operator/tool", { name: "team_control", arguments: { action: "shift_on", shift_id: "prospect_hunt" } });
  ok(r.j?.result?.ok === false && !/prospect_hunt/.test(r.j?.result?.error || "") && !r.j?.result?.confirm_code, "team_control can't switch Studio's prospect hunt on (and doesn't name it)");
  ok(JSON.stringify((S.DB.team_settings.find((x) => x.key === "shifts") || {}).value || null) === before, "The saved shifts are unchanged");

  // 4. the shift route (and a scheduled run) skips a Studio shift: no hunt, no AI call
  const a0 = aiCalls;
  r = await raw(S, "POST", "/api/v1/team/shifts/prospect_hunt/run", {});
  ok(r.s !== 500 && aiCalls === a0 && box.length === 0 && shiftJobs().length === 0 && huntReports().length === 0 && !(S.DB.team_hunts || []).length, "Running prospect_hunt through the shift route does nothing on a client (" + r.s + " " + (r.t || "").slice(0, 100) + ")");
  r = await raw(S, "POST", "/api/v1/team/shifts/evolve_research/run", {});
  ok(aiCalls === a0 && box.length === 0 && shiftJobs().length === 0, "evolve_research through the shift route queues nothing and makes no AI call");

  // 5. Telegram: the same question queues one job; the AI isn't offered Studio's tools, the hunt is refused, and the
  //    message to the owner carries the client's own name
  offered.length = 0; results.length = 0; tgs.length = 0;
  PLAN = [{ name: "run_team_shift", input: { shift_id: "prospect_hunt" } }, { name: "offers_catalog" }, { name: "send_telegram_to_ty", input: { text: "Your list for today" } }];
  r = await say("what's going on");
  ok(r.s === 200 && box.length === 1, "The owner's Telegram message is saved as an AI job (" + box.length + ")");
  await drain();
  ok(offered.length >= 1 && offered.every((o) => HIDDEN.every((n) => !o.names.includes(n))), "The Telegram AI request lists none of Studio's tools");
  ok(res("run_team_shift").every((t) => NOT_HERE.test(t)) && res("offers_catalog").every((t) => NOT_HERE.test(t)) && res("run_team_shift").length === 1, "On Telegram the hunt and Studio's price list are refused");
  ok(box.length === 0 && shiftJobs().length === 0 && huntReports().length === 0, "No hunt job or report from Telegram");
  const sent = tgs.find((t) => /Your list for today/.test(t)) || "";
  ok(sent && /Test Academy/.test(sent) && !/Studio/.test(sent), "send_telegram_to_ty is headed with the client's own name, never Studio's (" + sent.slice(0, 80) + ")");
  ok(res("send_telegram_to_ty").every((t) => !/\bTy\b|Ty's/.test(t)), "and its answer doesn't name Ty");
  ok(tgs.every((t) => !/Studio Flow|Studio AI/.test(t)), "Nothing on the owner's Telegram names Studio");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
await S.close();

// 6. Studio's own Command keeps every tool (Ty's existing behaviour)
try {
  const T = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  offered.length = 0; results.length = 0; PLAN = [{ name: "offers_catalog" }];
  const r = await raw(T, "POST", "/api/v1/operator/chat", { message: "what's going on" });
  const names = offered[0]?.names || [];
  ok(r.s === 200 && ["growth_pack", "outreach_plan", "offers_catalog", "clients_overview", "browser_task"].every((n) => names.includes(n)), "Studio's own Command still offers its sales tools");
  ok(res("offers_catalog").length === 1 && !NOT_HERE.test(res("offers_catalog")[0]), "and runs offers_catalog");
  const rts = (offered[0]?.tools || []).find((t) => t.name === "run_team_shift");
  ok(rts && /prospect_hunt/.test(rts.description || ""), "Studio's run_team_shift still lists prospect_hunt");
  const tc = await raw(T, "POST", "/api/v1/operator/tool", { name: "team_control", arguments: { action: "overview" } });
  ok((tc.j?.result?.shifts || []).some((s) => s.id === "prospect_hunt"), "Studio's team_control still lists the prospect hunt");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\n- ")); process.exit(1); }
console.log("\nredteam-r31-v329: all passed");
process.exit(0);
