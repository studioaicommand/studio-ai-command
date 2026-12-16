// v313 (red team R27) turning on "Let Claude draft" at the same moment as Turn off or Make a new link must never bring the
// old link back. The switch used to write a stale copy of the whole link record over the new one. Now it lives in its own
// record tagged with the link's hash, so: the old link stays 404, a new link works with drafting off, and the switch says
// it didn't apply. Client build (worker-client.mjs, Test Academy), everything mocked in memory.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
// hold the answer to the switch's first read of the link record for 400 ms, so Turn off / Make a new link lands in between
let holdNext = false;
hooks.before = async (u, m) => {
  if (holdNext && m === "GET" && u.includes("sb-academy.test") && /team_settings\?key=eq\.claude_link&/.test(u)) {
    // read the record now, answer with that copy 400 ms later (a slow database)
    holdNext = false; const snap = structuredClone((S.DB.team_settings || []).filter((r) => r.key === "claude_link").map((r) => ({ key: r.key, value: r.value })));
    await new Promise((r) => setTimeout(r, 400)); return Response.json(snap);
  }
  return null;
};
const rpc = (mp, method, params, id = 1) => raw("POST", mp, { jsonrpc: "2.0", id, method, ...(params ? { params } : {}) });
const names = async (mp) => ((await rpc(mp, "tools/list")).j?.result?.tools || []).map((t) => t.name);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
try {
  // 1) switch on racing Turn off
  const made = await S.call("/api/v1/team/claude-link", {}); const mp = new URL(made.url).pathname;
  ok((await rpc(mp, "tools/list")).s === 200, "The link works before the race");
  holdNext = true;
  const sw = raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true);
  await sleep(100);
  const off = await raw("DELETE", "/api/v1/team/claude-link", null, true);
  ok(off.s === 200 && off.j?.on === false, "Turn off answers off");
  const swr = await sw;
  ok(!(swr.s === 200 && swr.j?.ok && swr.j?.actions === true), "The switch doesn't claim drafting is on for a link that was turned off (" + swr.s + ")");
  let st = await S.call("/api/v1/team/claude-link");
  ok(st.on === false && st.actions === false, "Settings still shows the link off and drafting off");
  const oldR = await rpc(mp, "tools/list");
  ok(oldR.s === 404, "The old link is still turned off (" + oldR.s + ")");

  // 2) switch on racing Make a new link
  const made2 = await S.call("/api/v1/team/claude-link", {}); const mp2 = new URL(made2.url).pathname;
  holdNext = true;
  const sw2 = raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true);
  await sleep(100);
  const made3 = await S.call("/api/v1/team/claude-link", {}); const mp3 = new URL(made3.url).pathname;
  const sw2r = await sw2;
  ok(!(sw2r.s === 200 && sw2r.j?.actions === true), "The switch doesn't claim drafting is on for the replaced link (" + sw2r.s + ")");
  ok((await rpc(mp2, "tools/list")).s === 404, "The replaced link stays dead");
  const newNames = await names(mp3);
  ok(newNames.includes("command_today") && !newNames.includes("draft_reply"), "The new link works, with drafting off");
  st = await S.call("/api/v1/team/claude-link");
  ok(st.on === true && st.actions === false, "Settings shows the new link on and drafting off");

  // 3) no race: the switch still works for the current link, and turning off still turns it off
  const on = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, true);
  ok(on.s === 200 && on.j?.actions === true && (await names(mp3)).includes("draft_reply"), "Without a race the switch turns drafting on");
  const made4 = await S.call("/api/v1/team/claude-link", {}); const mp4 = new URL(made4.url).pathname;
  ok(!(await names(mp4)).includes("draft_reply") && (await S.call("/api/v1/team/claude-link")).actions === false, "A newer link starts with drafting off again");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("redteam R27: all passed");
