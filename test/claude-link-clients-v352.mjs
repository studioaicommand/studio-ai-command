// v352 Claude link client_commands: the saved client list only holds how to reach each client Command, so the tool
// showed every client with version, health, approvals and last seen all null (Test Academy looked like it had never
// reported). It now asks each client Command for its status live, the same way the Clients screen does, and reports
// counts only: version (and whether it's the newest), plan, health with plain reasons, failing hourly jobs, the last
// hourly run, approvals waiting, people and AI spend. A client that doesn't answer shows as down. Never customers or
// messages. A client copy still doesn't offer the tool. Studio build (worker.mjs), everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const setting = (k) => S.DB.team_settings.find((r) => r.key === k)?.value;
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
const become = async (studio) => {
  if (studio) delete S.env.FLEET_TOKEN; else S.env.FLEET_TOKEN = "ab".repeat(24);
  const cur = setting("instance") || {};
  put("instance", studio ? { is_studio: true, modules: cur.modules } : { ...cur, is_studio: false, business_name: "Test Academy" });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" }, true);
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const call = async (mp, name) => { const r = await rpc(mp, "tools/call", { name, arguments: {} }); let j = null; try { j = JSON.parse(String(r.j?.result?.content?.[0]?.text || "").replace(/^\[Data from Command[^\n]*\n/, "")); } catch {} return { r, j }; };
let myVersion = null;
const asked = [];
let downAsks = 0, slowAsks = 0;
hooks.before = async (u, m) => {
  if (u.startsWith("https://academy.client.test/api/v1/fleet/status")) {
    asked.push(u);
    return new Response(JSON.stringify({ ok: true, version: myVersion, tier: "growth", business: "Test Academy", custom: true, approvals_waiting: 3, last_activity_at: "2026-12-17T09:00:00.000Z", people: 2, ai_spend_month_aud: 12.5,
      health: { last_run_at: new Date(Date.now() - 20 * 60e3).toISOString(), failing: [], api_errors_24h: 0, ai_stopped: false, ai_credit_out: false },
      setup: { done: 4 } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://sick.client.test/api/v1/fleet/status")) {
    return new Response(JSON.stringify({ ok: true, version: "old123", tier: "core", business: "Sick Salon", approvals_waiting: 9, health: { last_run_at: new Date(Date.now() - 5 * 36e5).toISOString(), failing: ["Inbox sweep"], api_errors_24h: 4, ai_stopped: true } }), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://down.client.test/")) { downAsks++; return new Response("Bad gateway", { status: 502 }); }
  // v353 a client that is slow the first time answers on the calmer second try
  if (u.startsWith("https://slow.client.test/api/v1/fleet/status")) { slowAsks++; if (slowAsks === 1) throw new Error("The operation was aborted due to timeout"); return new Response(JSON.stringify({ ok: true, version: myVersion, tier: "core", business: "Slow Spa", approvals_waiting: 0, health: { last_run_at: new Date().toISOString(), failing: [] } }), { status: 200, headers: { "content-type": "application/json" } }); }
  return null;
};
try {
  await become(true);
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  const on0 = await call(mp, "outreach_numbers");
  ok(on0.r.s === 200 && on0.j && !on0.j.note, "This is Studio's own Command");
  // learn this build's version from the tool itself, then make Test Academy answer with it
  put("fleet", { items: [] });
  let d = await call(mp, "client_commands");
  ok(d.j && Array.isArray(d.j.clients) && d.j.clients.length === 0 && d.j.my_version, "No clients: an empty list and Studio's version");
  myVersion = d.j.my_version;
  put("fleet", { items: [
    { id: "c1", host: "https://academy.client.test", business: "Test Academy", tier: "growth", token: "x", added: "2026-12-10" },
    { id: "c2", host: "https://sick.client.test", business: "Sick Salon", tier: "core", token: "x", added: "2026-12-11" },
    { id: "c3", host: "https://down.client.test", business: "Down Dental", tier: "core", token: "x", added: "2026-12-12" },
    { id: "c4", host: "https://slow.client.test", business: "Slow Spa", tier: "core", token: "x", added: "2026-12-13" }
  ] });
  d = await call(mp, "client_commands");
  const [a, s, dn, sl] = d.j?.clients || [];
  ok(asked.length >= 1, "Each client Command is asked for its status live");
  ok(a && a.name === "Test Academy" && a.reachable === true && a.version === myVersion && a.up_to_date === true, "A healthy client shows its real version and up to date (was null)");
  ok(a && a.health === "ok" && a.problems.length === 0 && a.approvals_waiting === 3 && a.people === 2 && a.last_hourly_run && a.plan === "growth", "Healthy client: health ok, approvals, people, last hourly run and plan filled in");
  ok(s && s.health === "needs attention" && s.failing_jobs.includes("Inbox sweep") && s.up_to_date === false && s.problems.some((p) => /failing/.test(p)) && s.problems.some((p) => /2 hours/.test(p)) && s.problems.some((p) => /monthly limit/.test(p)) && s.problems.some((p) => /newest version/.test(p)), "A sick client says why in plain words (failing job, stale hourly run, AI stopped, old version)");
  ok(dn && dn.reachable === false && dn.health === "down" && dn.version === null && /not reachable/.test(dn.problems[0] || ""), "A client that doesn't answer shows as down, not as blank");
  ok(sl && sl.reachable === true && sl.health === "ok" && slowAsks === 2, "v353 a client slow to answer the first time is asked once more and shows healthy, not down");
  ok(downAsks === 2, "v353 a client that really is down is tried twice before it is called down");
  const txt = JSON.stringify(d.j);
  ok(!/setup|token|"x"|contacts|messages|conversation/i.test(txt.replace(/approvals_waiting|last_activity/g, "")), "Counts only: no setup details, tokens, customers or messages");
  // a client copy still doesn't offer or answer it
  await become(false);
  const made2 = await S.call("/api/v1/team/claude-link", {}); const mp2 = new URL(made2.url).pathname;
  const names = ((await rpc(mp2, "tools/list")).j?.result?.tools || []).map((t) => t.name);
  ok(!names.includes("client_commands"), "A client copy doesn't offer client_commands");
  const r2 = await rpc(mp2, "tools/call", { name: "client_commands", arguments: {} });
  ok(r2.j?.error, "A client copy refuses client_commands");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link clients v352: all passed");
