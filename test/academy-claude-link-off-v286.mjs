// v286 Test Academy: turning off the Claude link (or making a new one) sticks, and says so truthfully when it can't.
// Q1 (QA 14 Dec): a call on the link while the owner turns it off used to write the old link back, so it kept working.
// R19 (red team 16 Dec): when the database refused the save, Turn off and Make a new link still said "done" (and the new
// link never worked) while the old one kept reading the Command.
// Client build (worker-client.mjs, fake client "Test Academy"), everything mocked in memory.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => (d += c)); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// Hook the in-memory mocks: slow tool reads (so calls are in flight) and a database that refuses the link's save.
let slow = false, refuseLinkSave = false;
hooks.before = async (s, m, init) => {
  if (slow && s.includes("sb-academy.test") && s.includes("/team_actions") && m === "GET") await sleep(300);
  if (refuseLinkSave && s.includes("sb-academy.test") && s.includes("/team_settings") && m === "POST" && /"key":"claude_link"/.test(String(init.body || ""))) return new Response("Service Unavailable", { status: 503 });
  return null;
};
const list = (mp) => raw("POST", mp, { jsonrpc: "2.0", id: 1, method: "tools/list" });
const busy = (mp, n = 10) => Promise.all(Array.from({ length: n }, (_, i) => raw("POST", mp, { jsonrpc: "2.0", id: i + 1, method: "tools/call", params: { name: "waiting_for_approval", arguments: {} } })));
try {
  // Q1: turn off while 10 calls are in flight
  const a = await S.call("/api/v1/team/claude-link", {}); const mpA = new URL(a.url).pathname;
  ok((await list(mpA)).s === 200, "Link A works");
  slow = true; const inflight = busy(mpA); await sleep(80);
  const off = await raw("DELETE", "/api/v1/team/claude-link", null, true); ok(off.s === 200 && off.j?.on === false, "Owner turns it off while Claude is using it");
  const done = await inflight; slow = false; await sleep(150);
  ok(done.every((r) => r.s === 200), "Calls already running finish");
  let st = await S.call("/api/v1/team/claude-link"); ok(st.on === false, "Still off after those calls finish (was back on)");
  ok((await list(mpA)).s === 404, "Turned-off link gets nothing after the in-flight calls (used to answer 200)");

  // Q1: make a new link while the old one is in use
  const b = await S.call("/api/v1/team/claude-link", {}); const mpB = new URL(b.url).pathname;
  slow = true; const inflight2 = busy(mpB); await sleep(80);
  const c = await raw("POST", "/api/v1/team/claude-link", {}, true); ok(c.s === 200 && /\/mcp\/[0-9a-f]{48}$/.test(c.j?.url || ""), "Owner makes a new link while the old one is in use");
  await inflight2; slow = false; await sleep(150);
  const mpC = new URL(c.j.url).pathname;
  ok((await list(mpB)).s === 404, "Replaced link gets nothing after its in-flight calls");
  ok((await list(mpC)).s === 200, "New link works");
  await sleep(100);
  st = await S.call("/api/v1/team/claude-link"); ok(st.on === true && st.calls >= 1, "Settings shows on and counts the new link's use (" + st.calls + ")");
  ok(st.calls < 10, "Old link's calls don't count for the new link");

  // R19: the database refuses the save
  refuseLinkSave = true;
  const off2 = await raw("DELETE", "/api/v1/team/claude-link", null, true);
  ok(off2.s === 503 && off2.j?.ok === false && off2.j?.on === true && /Couldn't save/.test(off2.j?.error || ""), "Turn off says it didn't work when the save fails (was 200 on:false)");
  const new2 = await raw("POST", "/api/v1/team/claude-link", {}, true);
  ok(new2.s === 503 && new2.j?.ok === false && !new2.j?.url, "Make a new link shows no link when the save fails (was a link that never works)");
  refuseLinkSave = false;
  st = await S.call("/api/v1/team/claude-link"); ok(st.on === true, "Settings still truthfully shows it on");
  ok((await list(mpC)).s === 200, "The link that is really on still works (matches what the screen says)");
  const off3 = await raw("DELETE", "/api/v1/team/claude-link", null, true); ok(off3.s === 200 && off3.j?.on === false, "Turn off works once the database is back");
  ok((await list(mpC)).s === 404, "And then the link is dead");

  // Data separation: the link's records stay in this Command's own settings and hold only a hash, never the secret
  const rows = S.DB.team_settings.filter((r) => /^claude_link/.test(r.key));
  const secrets = [mpA, mpB, mpC].map((p) => p.split("/")[2]);
  ok(rows.length >= 1 && !JSON.stringify(rows).match(new RegExp(secrets.join("|"))), "Only hashes are stored, never a link's secret");
} finally { hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("academy claude link off: all passed");
