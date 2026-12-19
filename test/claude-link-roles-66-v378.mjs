// v378 (SHOULD 66b and 67, QA test gaps on the Claude link). On a client's Command (the real client build,
// worker-client.mjs, "Test Academy", everything mocked):
// 66b: only the owner can see, make, turn off or change the Claude link. A manager's, a staff member's or a support
//      passkey session gets 403 on GET, POST and DELETE /api/v1/team/claude-link and on POST .../claude-link/actions,
//      also written with doubled slashes, and none of their tries changes the owner's link (it still works, still off
//      for drafting, nothing rotated, no hash or secret handed back).
// 66 kit doc: kit/CLIENT GUIDE - your Command.md tells the owner about Connect Claude, what Claude can then read
//      (customer messages and drafts, full reports), that it can't send, and how to turn it off.
// 67: Studio's outreach_numbers (with client_commands and todays_calls) is never offered to a client's Claude in
//      tools/list and tools/call answers -32602 Unknown tool, with or without the drafting switch on.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import crypto from "node:crypto"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

// 66 kit doc (fails on v377: the guide never mentions the Claude link)
const guide = fs.readFileSync(path.join(ROOT, "kit/CLIENT GUIDE - your Command.md"), "utf8");
const sec = (guide.split(/\n## /).find((s) => /^Connect Claude/.test(s)) || "");
ok(/Settings › Security › Connect Claude/.test(sec), "The client guide has a Connect Claude section pointing to Settings › Security");
ok(/customers wrote/.test(sec) && /draft/i.test(sec) && /reports in full/.test(sec), "It says what Claude can read: customer messages, drafts and full reports");
ok(/can't send/.test(sec) && /nothing goes out until you tap Approve/.test(sec), "It says Claude can't send and drafts wait for Approve");
ok(/Turn off/.test(sec) && /stops working straight away/.test(sec) && /private/.test(sec), "It says how to turn it off and to keep the link private");
ok(/Only you \(the owner\)/.test(sec) && /staff and managers can't/.test(sec), "It says only the owner can make or change the link");
ok(!/Studio|\bTy\b|outreach/i.test(sec), "The section names nothing of Studio's");

const { startClient } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, auth) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...(auth ? { authorization: auth } : {}), ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const OWNER = "Bearer academy-key";
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
// team members' passkey sessions, signed the way Command signs one (test key only)
const IDS = { manager: "0123456789abcdef", staff: "1123456789abcdef", support: "2123456789abcdef" };
put("members", { users: Object.entries(IDS).map(([role, id]) => ({ id, name: role[0].toUpperCase() + role.slice(1) + " Person", role, gen: 1, creds: [] })), invites: [], used: [] });
const exp = Date.now() + 36e5;
const sess = (id) => "Bearer m1." + id + "." + exp + ".1." + crypto.createHmac("sha256", "academy-key|session").update(id + "|" + exp + "|1").digest("hex").slice(0, 40);
const rpc = (mp, method, params) => raw("POST", mp, { jsonrpc: "2.0", id: 1, method, ...(params ? { params } : {}) });
const linkRows = () => JSON.stringify(S.DB.team_settings.filter((r) => /^claude_link/.test(r.key)).map((r) => ({ key: r.key, hash: r.value?.hash, actions: r.value?.actions })));
try {
  const made = await raw("POST", "/api/v1/team/claude-link", {}, OWNER);
  ok(made.s === 200 && /\/mcp\/[0-9a-f]{48}$/.test(made.j?.url || ""), "The owner makes a Claude link");
  const mp = new URL(made.j.url).pathname;
  ok((await rpc(mp, "tools/list")).s === 200, "The link works");
  // a member's session really opens Command (so the 403s below are about the link, not a broken session)
  const sanity = await raw("GET", "/api/v1/team/actions", null, sess(IDS.manager));
  ok(sanity.s === 200, "A manager's session opens Command's ordinary screens (" + sanity.s + ")");
  const before = linkRows();
  for (const [role, id] of Object.entries(IDS)) {
    const A = sess(id);
    // a doubled slash is refused too (403 by the role check, or 400 before it), never answered
    const no = (r, base) => r.s === 403 || (base.includes("//") && r.s === 400);
    for (const base of ["/api/v1/team/claude-link", "/api/v1/team//claude-link"]) {
      const g = await raw("GET", base, null, A);
      ok(no(g, base) && !/"on"|calls|last_used/.test(g.t), `A ${role} can't see the link (${base}, ${g.s})`);
      const p = await raw("POST", base, {}, A);
      ok(no(p, base) && !/\/mcp\//.test(p.t), `A ${role} can't make a new link (${base}, ${p.s})`);
      const d = await raw("DELETE", base, null, A);
      ok(no(d, base), `A ${role} can't turn the link off (${base}, ${d.s})`);
      const a = await raw("POST", base + "/actions", { on: true }, A);
      ok(no(a, base), `A ${role} can't switch on Claude drafting (${base}/actions, ${a.s})`);
    }
  }
  ok(linkRows() === before, "None of the team's tries changed the owner's link");
  ok((await rpc(mp, "tools/list")).s === 200, "The owner's link still works afterwards");
  const st = await raw("GET", "/api/v1/team/claude-link", null, OWNER);
  ok(st.s === 200 && st.j?.on === true && st.j?.actions === false, "The owner still sees it on, with drafting still off");

  // 67 Studio-only tools never reach a client's Claude, with drafting off and on
  for (const drafting of [false, true]) {
    if (drafting) { const sw = await raw("POST", "/api/v1/team/claude-link/actions", { on: true }, OWNER); ok(sw.s === 200 && sw.j?.actions === true, "The owner switches on Claude drafting"); }
    const l = await rpc(mp, "tools/list"); const names = (l.j?.result?.tools || []).map((t) => t.name);
    ok(names.length > 0 && !names.some((n) => ["outreach_numbers", "client_commands", "todays_calls", "outreach_stream", "daily_cap"].includes(n)), `tools/list on a client never offers Studio's outreach_numbers (drafting ${drafting ? "on" : "off"})`);
    for (const n of ["outreach_numbers", "client_commands", "todays_calls"]) {
      const c = await rpc(mp, "tools/call", { name: n, arguments: {} });
      ok(c.s === 200 && c.j?.error?.code === -32602 && /Unknown tool/.test(c.j?.error?.message || "") && !c.j?.result, `tools/call ${n} answers Unknown tool on a client (drafting ${drafting ? "on" : "off"})`);
    }
  }
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("claude link roles 66/67: all passed");
