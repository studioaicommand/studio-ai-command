// v320 (BLOCKER 59b1) Cloud browser: on Studio's own Command the owner can open GoHighLevel (or any https page) in a private
// Cloudflare Browser Run session and get a short-lived Live View link to see and click it from the phone, Mac off.
// Proves: not set up says how and calls nothing; open makes one 20-minute session and a tab at GoHighLevel, and returns
// Cloudflare's Live View link (only from live.browser.run); the link and the token are never saved or logged; a second open
// reuses the session; bad addresses open nothing; a failed save closes the new session again; a refused token says which
// permission it needs; status notices a session that closed by itself; Close ends it; a client copy doesn't have it at all.
// Studio build (worker.mjs), Cloudflare and everything else mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http"; import fs from "node:fs";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", authorization: "Bearer academy-key", ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, j, t: d }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const setting = (k) => S.DB.team_settings.find((r) => r.key === k)?.value;
const put = (k, v) => { const i = S.DB.team_settings.findIndex((r) => r.key === k); if (i >= 0) S.DB.team_settings[i] = { key: k, value: v }; else S.DB.team_settings.push({ key: k, value: v }); };
const become = async (studio) => {
  if (studio) delete S.env.FLEET_TOKEN; else S.env.FLEET_TOKEN = "ab".repeat(24);
  const cur = setting("instance") || {};
  put("instance", studio ? { is_studio: true, modules: cur.modules } : { ...cur, is_studio: false, business_name: "Test Academy" });
  await raw("POST", "/api/v1/team/instance/asset", { kind: "logo", type: "image/png", b64: "iVBORw0KGgo=" });
};
// a pretend Cloudflare Browser Run
const CF = { calls: [], sessions: new Map(), n: 0, createStatus: 200, liveHost: "https://live.browser.run", tabFail: false };
const JWT = "eyJhbGciOiJIUzI1NiJ9.secret-live-view-token.sig";
let writeDown = false;
hooks.before = async (u, m, init) => {
  if (writeDown && u.includes("sb-academy.test") && u.includes("team_settings") && m === "POST") return new Response("Service Unavailable", { status: 503 });
  const mm = u.match(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([^/]+)\/browser-run\/devtools\/browser(\/[^?]*)?(\?.*)?$/);
  if (!mm) return null;
  const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
  CF.calls.push({ m, path: mm[2] || "", q: mm[3] || "", auth, body: init.body ? JSON.parse(init.body) : null });
  if (auth !== "Bearer cf-token-123") return Response.json({ success: false, errors: [{ message: "bad token" }] }, { status: 403 });
  const parts = (mm[2] || "").split("/").filter(Boolean);
  if (!parts.length && m === "POST") {
    if (CF.createStatus !== 200) return Response.json({ success: false }, { status: CF.createStatus });
    const id = "sess-" + (++CF.n) + "-abcdef"; CF.sessions.set(id, []); return Response.json({ sessionId: id, webSocketDebuggerUrl: "wss://x" });
  }
  const sid = parts[0], s = CF.sessions.get(sid);
  if (!s) return Response.json({ success: false, errors: [{ message: "session not found" }] }, { status: 404 });
  if (parts[1] === "json" && parts[2] === "new" && m === "PUT") {
    if (CF.tabFail) return Response.json({ success: false }, { status: 500 });
    const url = new URLSearchParams((mm[3] || "").slice(1)).get("url");
    const t = { id: "T" + (++CF.n), type: "page", url, title: "GoHighLevel", devtoolsFrontendUrl: CF.liveHost + "/ui/view?wss=x&jwt=" + JWT };
    s.push(t); return Response.json(t);
  }
  if (parts[1] === "json" && parts[2] === "list" && m === "GET") return Response.json(s);
  if (parts[1] === "live_view" && m === "POST") return Response.json({ success: true, result: { id: "lv1", devtoolsFrontendUrl: CF.liveHost + "/ui/view?mode=tab&wss=live.browser.run/api/devtools/browser/" + sid + "?jwt=" + JWT } });
  if (parts.length === 1 && m === "DELETE") { CF.sessions.delete(sid); return Response.json({ status: "closing" }); }
  return Response.json({ success: false }, { status: 400 });
};
const creates = () => CF.calls.filter((c) => c.m === "POST" && !c.path).length;
try {
  await become(true);
  // not set up
  let r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && r.j?.ok && r.j.ready === false && r.j.on === false && /CF_BROWSER_TOKEN/.test(r.j.setup || ""), "Not set up: status says so and how (" + r.s + ")");
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  ok(r.s === 400 && /CF_BROWSER_TOKEN/.test(r.j?.error || "") && CF.calls.length === 0, "Not set up: open says how and calls nothing");

  S.env.CF_BROWSER_TOKEN = "cf-token-123"; S.env.CF_ACCOUNT_ID = "acct123";
  // bad addresses
  for (const bad of ["http://app.gohighlevel.com/", "javascript:alert(1)", "https://user:pw@evil.example/", "file:///etc/passwd", "not a url"]) {
    r = await raw("POST", "/api/v1/team/cloud-browser", { url: bad });
    ok(r.s === 400 && CF.calls.length === 0, "Refuses " + bad + " and calls nothing");
  }
  // open GoHighLevel
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  const create = CF.calls.find((c) => c.m === "POST" && !c.path);
  ok(r.s === 200 && r.j?.ok && r.j.on === true, "Opens (" + r.s + ")");
  ok(create && /keep_alive=1200000/.test(create.q) && CF.calls.every((c) => c.auth === "Bearer cf-token-123"), "One session, kept 20 minutes, with the token");
  const tab = CF.calls.find((c) => c.m === "PUT" && /json\/new$/.test(c.path));
  ok(tab && new URLSearchParams(tab.q.slice(1)).get("url") === "https://app.gohighlevel.com/", "The tab opens GoHighLevel by default");
  const lv = CF.calls.find((c) => /live_view$/.test(c.path));
  ok(lv && lv.body?.mode === "tab" && lv.body.expiresInMs === 300000 && lv.body.targetId, "Asks for a 5-minute tab Live View of that page");
  ok(/^https:\/\/live\.browser\.run\//.test(r.j.live_url || ""), "Hands back Cloudflare's Live View link");
  const rec = setting("cloud_browser");
  ok(rec && /^sess-1-/.test(rec.session_id) && rec.host === "app.gohighlevel.com", "Saves the session and the page's host");
  const everything = JSON.stringify(S.DB);
  ok(!everything.includes(JWT) && !everything.includes("cf-token-123"), "Neither the Live View link nor the token is saved or logged anywhere");
  ok((S.DB.team_audit || []).some((a) => a.action === "cloud_browser_opened"), "The open is in the audit log");

  // status
  r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && r.j?.on === true && r.j.page?.host === "app.gohighlevel.com" && /^https:\/\/live\.browser\.run\//.test(r.j.live_url || ""), "Status shows it open with a fresh live link");
  // reuse
  r = await raw("POST", "/api/v1/team/cloud-browser", { url: "https://app.gohighlevel.com/v2/location/abc/settings" });
  ok(r.s === 200 && creates() === 1 && CF.sessions.get(rec?.session_id)?.length === 2, "A second page opens in the same session (no second browser)");
  // a Live View link from anywhere else is never passed on
  CF.liveHost = "https://evil.example"; r = await raw("GET", "/api/v1/team/cloud-browser"); CF.liveHost = "https://live.browser.run";
  ok(r.s === 200 && r.j?.on === true && !r.j.live_url, "A live link that isn't Cloudflare's own Live View is not passed on");

  // it closed by itself
  CF.sessions.delete(rec?.session_id);
  r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && r.j?.on === false && /20 minutes/.test(r.j.note || "") && !setting("cloud_browser")?.session_id, "A session that closed by itself shows closed and is forgotten");

  // the save fails: the new session is closed again
  writeDown = true; const before = CF.sessions.size;
  r = await raw("POST", "/api/v1/team/cloud-browser", {}); writeDown = false;
  ok(r.s === 503 && !r.j?.live_url && CF.sessions.size === before && CF.calls.some((c) => c.m === "DELETE"), "If it can't be saved, no link is given and the new session is closed again");
  // the tab won't open: the session is closed again
  CF.tabFail = true; r = await raw("POST", "/api/v1/team/cloud-browser", {}); CF.tabFail = false;
  ok(r.s === 502 && CF.sessions.size === before, "If the page won't open, the new session is closed again");
  // refused token
  S.env.CF_BROWSER_TOKEN = "wrong"; r = await raw("POST", "/api/v1/team/cloud-browser", {}); S.env.CF_BROWSER_TOKEN = "cf-token-123";
  ok(r.s === 502 && /Browser Rendering - Edit/.test(r.j?.error || ""), "A refused token says which permission it needs");

  // open, then close
  r = await raw("POST", "/api/v1/team/cloud-browser", {}); const sid = setting("cloud_browser")?.session_id;
  ok(r.s === 200 && CF.sessions.has(sid), "Opens again");
  r = await raw("DELETE", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && r.j?.on === false && !CF.sessions.has(sid) && !setting("cloud_browser")?.session_id, "Close ends the session at Cloudflare and forgets it");
  r = await raw("GET", "/api/v1/team/cloud-browser"); ok(r.j?.on === false, "Shows closed");

  // a client copy doesn't have it
  await become(false); const n0 = CF.calls.length;
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  ok(r.s === 404 && CF.calls.length === n0, "A client copy answers 404 and opens nothing");
  r = await raw("GET", "/api/v1/team/cloud-browser"); ok(r.s === 404, "A client copy has no cloud browser status");
  const client = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
  ok(!client.includes("browser-run/devtools") && !client.includes("live.browser.run"), "The client build doesn't contain the cloud browser code");
  const mem = fs.readFileSync(path.join(ROOT, "src/045-team-members.mjs"), "utf8");
  const fn = mem.slice(mem.indexOf("function memAllowed("), mem.indexOf("if (role === \"support\")", mem.indexOf("function memAllowed(")));
  ok(/if \(role === "owner"\) return true;/.test(fn) && /if \(team != null && \/\^\\\/cloud-browser\(\\\/\|\$\)\/\.test\(team\)\) return false;/.test(fn), "Support, Manager and Staff can't use it (owner only)");
} finally { await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("cloud browser: all passed");
