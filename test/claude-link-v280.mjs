// v280 Claude link: a client's (or Studio's) Command can be read by Claude through a read-only MCP connector at
// /mcp/<secret>. Proves: owner creates a link once; Claude can initialize, list tools and call them; no tool can write;
// a client copy doesn't offer Studio's tools; a wrong secret or a turned-off link gets nothing.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: "Bearer academy-key" } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => (d += c)); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
try {
  let st = await S.call("/api/v1/team/claude-link"); ok(st && st.ok && st.on === false, "Starts off");
  const made = await S.call("/api/v1/team/claude-link", {}); ok(made?.ok && /\/mcp\/[0-9a-f]{48}$/.test(made.url || ""), "Owner creates a link");
  const mp = new URL(made.url).pathname;
  const init = await raw("POST", mp, { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } } });
  ok(init.s === 200 && init.j?.result?.capabilities?.tools && /Command/.test(init.j.result.serverInfo?.name || ""), "Claude can initialize");
  const note = await raw("POST", mp, { jsonrpc: "2.0", method: "notifications/initialized" }); ok(note.s === 202, "Notifications get 202");
  const list = await raw("POST", mp, { jsonrpc: "2.0", id: 2, method: "tools/list" });
  const names = (list.j?.result?.tools || []).map((t) => t.name);
  ok(names.includes("command_today") && names.includes("system_health") && names.includes("waiting_for_approval"), "Tools listed (" + names.join(", ") + ")");
  ok(!names.includes("client_commands") && !names.includes("todays_calls"), "A client copy doesn't offer Studio's tools");
  ok(!names.some((n) => /send|approve|delete|update|create|write|set_|reply_to/.test(n)), "No tool can write");
  for (const n of ["command_today", "system_health", "waiting_for_approval", "recent_replies", "recent_reports", "value_this_month", "ai_costs"]) {
    const r = await raw("POST", mp, { jsonrpc: "2.0", id: 3, method: "tools/call", params: { name: n, arguments: {} } });
    const txt = r.j?.result?.content?.[0]?.text || ""; let parsed = null; try { parsed = JSON.parse(txt.replace(/^\[Data from Command[^\n]*\n/, "")); } catch {}
    ok(r.s === 200 && parsed && typeof parsed === "object", "tools/call " + n + " answers");
  }
  const st2 = await raw("POST", mp, { jsonrpc: "2.0", id: 9, method: "tools/call", params: { name: "client_commands", arguments: {} } }); ok(st2.j?.error, "Studio-only tool refused on a client copy");
  const bad = await raw("POST", "/mcp/" + "0".repeat(48), { jsonrpc: "2.0", id: 1, method: "tools/list" }); ok(bad.s === 404, "Wrong secret gets nothing");
  st = await S.call("/api/v1/team/claude-link"); ok(st.on === true && st.calls > 0, "Shows on, and counts use");
  const off = await raw("DELETE", "/api/v1/team/claude-link", null, true); ok(off.s === 200 && off.j?.on === false, "Owner turns it off");
  const after = await raw("POST", mp, { jsonrpc: "2.0", id: 1, method: "tools/list" }); ok(after.s === 404, "Turned-off link gets nothing");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link: all passed");
