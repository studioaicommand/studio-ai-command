// v327 (BLOCKER 59b3) The cloud browser keeps the GoHighLevel sign-in between sessions, so Ty signs in once.
// Proves: a sign-in done in the live view is kept on Refresh, sealed (no cookie value anywhere in the database, the answer
// or the audit), with only GoHighLevel's cookies (not another site's, not a look-alike domain, not an expired one); a new
// session gets exactly those cookies back before its first page opens; Close keeps a changed sign-in first; the 5-minute
// trigger keeps a sign-in the owner did and walked away from; Forget removes it, the open session isn't kept again and the
// next session starts signed out; a saved sign-in over 30 days old, one that can't be unsealed, or a database that doesn't
// answer never stops the browser opening and puts nothing back; a client copy never keeps one.
// Studio build (worker.mjs), Cloudflare and the database mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await startClient(path.join(ROOT, "worker.mjs"), 20000 + Math.floor(Math.random() * 20000));
const W = (await import(path.join(ROOT, "worker.mjs") + "?ui")).default;
const VOICE_CRON = "5,10,15,20,25,30,35,40,45,50,55 * * * *";
const waits = []; const sctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); }, passThroughOnException() {} };
const tick = async () => { const r = await W.scheduled({ cron: VOICE_CRON, scheduledTime: Date.now() }, S.env, sctx); await Promise.all(waits.splice(0)); return r; };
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

// ── Cloudflare Browser Run, mocked: each session has its own cookie jar; log keeps the order of what happened ──
const CF = { sessions: new Map(), jars: new Map(), n: 0, log: [], set: [] };
const future = Math.floor(Date.now() / 1000) + 86400 * 60, past = Math.floor(Date.now() / 1000) - 3600;
function fakeWs(sid) {
  const L = { message: [], close: [] };
  const answer = (id, result, error) => setTimeout(() => L.message.forEach((f) => f({ data: JSON.stringify({ id, ...(error ? { error: { message: error } } : { result }) }) })), 1);
  return {
    accept() {}, addEventListener(t, f) { (L[t] || (L[t] = [])).push(f); }, close() { L.close.forEach((f) => f({})); },
    send(raw) {
      const m = JSON.parse(raw), p = m.params || {};
      if (m.method === "Storage.getCookies") { CF.log.push("get:" + sid); return answer(m.id, { cookies: CF.jars.get(sid) || [] }); }
      if (m.method === "Storage.setCookies") { CF.log.push("set:" + sid); CF.set.push({ sid, cookies: p.cookies }); CF.jars.set(sid, [...(CF.jars.get(sid) || []), ...(p.cookies || [])]); return answer(m.id, {}); }
      if (m.method === "Target.attachToTarget") return answer(m.id, { sessionId: "PS1" });
      return answer(m.id, {});
    },
  };
}
let failSigninRead = false;
hooks.before = async (u, m, init) => {
  if (failSigninRead && u.includes("sb-academy.test") && u.includes("cloud_browser_signin") && m === "GET") return new Response("down", { status: 503 });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.startsWith("https://api.cloudflare.com/") && /\/browser-run\/devtools\/browser\/[^/?]+$/.test(u) && /websocket/i.test(String(init.headers?.Upgrade || init.headers?.upgrade || ""))) {
    const sid = u.split("/").pop();
    if (!CF.sessions.has(sid)) return new Response("gone", { status: 404 });
    return { status: 101, webSocket: fakeWs(sid) };
  }
  const mm = u.match(/^https:\/\/api\.cloudflare\.com\/client\/v4\/accounts\/([^/]+)\/browser-run\/devtools\/browser(\/[^?]*)?(\?.*)?$/);
  if (!mm) return null;
  const parts = (mm[2] || "").split("/").filter(Boolean);
  if (!parts.length && m === "POST") { const id = "sess-" + (++CF.n) + "-abcdef"; CF.sessions.set(id, []); CF.jars.set(id, []); CF.log.push("start:" + id); return Response.json({ sessionId: id }); }
  const sid = parts[0], s = CF.sessions.get(sid);
  if (!s) return Response.json({ success: false }, { status: 404 });
  if (parts[1] === "json" && parts[2] === "new" && m === "PUT") { const url = new URLSearchParams((mm[3] || "").slice(1)).get("url"); const t = { id: "T" + (++CF.n), type: "page", url, title: "GHL" }; s.push(t); CF.log.push("page:" + sid); return Response.json(t); }
  if (parts[1] === "json" && parts[2] === "list") return Response.json(s);
  if (parts[1] === "live_view") return Response.json({ success: true, result: { devtoolsFrontendUrl: "https://live.browser.run/ui/view?jwt=x" } });
  if (parts.length === 1 && m === "DELETE") { CF.sessions.delete(sid); CF.log.push("close:" + sid); return Response.json({}); }
  return Response.json({ success: false }, { status: 400 });
};
const cur = () => setting("cloud_browser")?.session_id;
// what the owner's sign-in in the live view leaves in the session
const signIn = (sid, token) => CF.jars.set(sid, [
  { name: "ghl_auth", value: token, domain: ".gohighlevel.com", path: "/", expires: future, httpOnly: true, secure: true, session: false, sameSite: "Lax" },
  { name: "app_sess", value: "sess-value-777", domain: "app.gohighlevel.com", path: "/", expires: -1, httpOnly: true, secure: true, session: true },
  { name: "lc_api", value: "lc-value-555", domain: "services.leadconnectorhq.com", path: "/", expires: future, httpOnly: false, secure: true, session: false, sameSite: "None" },
  { name: "old_auth", value: "expired-value-111", domain: ".gohighlevel.com", path: "/", expires: past, session: false },
  { name: "bank_sid", value: "bank-value-999", domain: ".mybank.example", path: "/", expires: future, session: false },
  { name: "phish", value: "lookalike-value-333", domain: ".evilgohighlevel.com", path: "/", expires: future, session: false },
]);
const dbText = () => JSON.stringify(S.DB);
try {
  await become(true);
  S.env.CF_BROWSER_TOKEN = "cf-token-123"; S.env.CF_ACCOUNT_ID = "acct123";

  // 1. a first session: nothing saved yet, so nothing is put back
  let r = await raw("POST", "/api/v1/team/cloud-browser", {});
  const s1 = cur();
  ok(r.s === 200 && s1 && CF.set.length === 0 && r.j?.signin_restored === false, "A first session opens with nothing put back (" + r.s + " " + (r.j?.error || "") + ")");
  r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && r.j?.signin && r.j.signin.kept === false, "Settings says no sign-in is kept yet");

  // 2. the owner signs in in the live view, then taps Refresh: the sign-in is kept, sealed, GoHighLevel only
  signIn(s1, "ghl-secret-token-AAA");
  r = await raw("GET", "/api/v1/team/cloud-browser");
  const rec = setting("cloud_browser_signin");
  ok(r.s === 200 && r.j?.signin?.kept === true && rec && /^sealed:v1:/.test(rec.sealed || ""), "Refresh keeps the sign-in, sealed (" + JSON.stringify(r.j?.signin) + ")");
  ok(rec?.count === 3 && JSON.stringify(rec.domains) === JSON.stringify(["gohighlevel.com", "leadconnectorhq.com"]), "Only GoHighLevel's three live cookies are kept (" + rec?.count + " " + JSON.stringify(rec?.domains) + ")");
  ok(!/ghl-secret-token|sess-value-777|lc-value-555|bank-value-999|lookalike-value|expired-value/.test(dbText()), "No cookie value is anywhere in the database in the clear (record, audit, logs)");
  ok(!/ghl-secret-token|sess-value-777|lc-value-555|sealed:v1/.test(r.t), "The answer carries no cookie and not even the sealed record");
  ok((S.DB.team_audit || S.DB.audit_log || []).length === 0 || !/ghl-secret-token/.test(JSON.stringify(S.DB.team_audit || S.DB.audit_log)), "The audit line holds no cookie");

  // 3. Close, then a new session: exactly the kept cookies go back before its first page opens
  r = await raw("DELETE", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && !CF.sessions.has(s1), "Close closes the session");
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  const s2 = cur();
  const put2 = CF.set.find((x) => x.sid === s2);
  ok(r.s === 200 && s2 && s2 !== s1 && r.j?.signin_restored === true && put2, "A new session gets the sign-in back (" + r.s + " " + JSON.stringify(r.j) + ")");
  ok(CF.log.indexOf("set:" + s2) >= 0 && CF.log.indexOf("set:" + s2) < CF.log.indexOf("page:" + s2), "It goes back before the first page opens");
  const names = (put2?.cookies || []).map((k) => k.name + "=" + k.value).sort().join(",");
  ok(names === "app_sess=sess-value-777,ghl_auth=ghl-secret-token-AAA,lc_api=lc-value-555", "Exactly GoHighLevel's live cookies, values intact (" + names + ")");
  const ga = (put2?.cookies || []).find((k) => k.name === "ghl_auth"), sess = (put2?.cookies || []).find((k) => k.name === "app_sess");
  ok(ga && ga.domain === ".gohighlevel.com" && ga.httpOnly === true && ga.secure === true && ga.sameSite === "Lax" && ga.expires === future && sess && !("expires" in sess), "Each cookie keeps its domain, flags and expiry (a session cookie stays a session cookie)");

  // 4. the sign-in changes, then Close: the new one is kept before the session goes
  signIn(s2, "ghl-secret-token-BBB");
  const before = setting("cloud_browser_signin").sealed;
  r = await raw("DELETE", "/api/v1/team/cloud-browser");
  ok(r.s === 200 && setting("cloud_browser_signin").sealed !== before && CF.log.indexOf("get:" + s2) < CF.log.indexOf("close:" + s2), "Close keeps a changed sign-in before the session closes");
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  const s3 = cur();
  ok((CF.set.find((x) => x.sid === s3)?.cookies || []).some((k) => k.name === "ghl_auth" && k.value === "ghl-secret-token-BBB"), "The next session gets the newer sign-in");

  // 5. the owner signs in and walks away: the 5-minute trigger keeps it
  signIn(s3, "ghl-secret-token-CCC");
  const b3 = setting("cloud_browser_signin").sealed;
  await tick();
  ok(setting("cloud_browser_signin").sealed !== b3, "The 5-minute trigger keeps a sign-in the owner did and walked away from");
  const b3b = setting("cloud_browser_signin");
  await tick();
  ok(setting("cloud_browser_signin").sealed === b3b.sealed && setting("cloud_browser_signin").at === b3b.at, "The same sign-in isn't written again every 5 minutes");

  // 6. Forget: removed, the open session is never kept again, the next session starts signed out
  r = await raw("DELETE", "/api/v1/team/cloud-browser/sign-in");
  ok(r.s === 200 && r.j?.signin?.kept === false && !setting("cloud_browser_signin")?.sealed, "Forget removes the kept sign-in");
  await raw("GET", "/api/v1/team/cloud-browser"); await tick();
  ok(!setting("cloud_browser_signin")?.sealed, "After Forget, Refresh and the trigger don't keep the still-open session's sign-in again");
  r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(r.j?.signin?.kept === false, "Settings says no sign-in is kept");
  await raw("DELETE", "/api/v1/team/cloud-browser");
  let nSet = CF.set.length;
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  const s4 = cur();
  ok(r.s === 200 && CF.set.length === nSet && r.j?.signin_restored === false, "The next session starts signed out");
  // a new sign-in in a new session is kept again
  signIn(s4, "ghl-secret-token-DDD");
  await raw("GET", "/api/v1/team/cloud-browser");
  ok(/^sealed:v1:/.test(setting("cloud_browser_signin")?.sealed || ""), "A new sign-in in a later session is kept again");
  await raw("DELETE", "/api/v1/team/cloud-browser");

  // 7. a kept sign-in over 30 days old isn't used, and Settings says so
  const keep = setting("cloud_browser_signin");
  put("cloud_browser_signin", { ...keep, at: new Date(Date.now() - 31 * 864e5).toISOString() });
  nSet = CF.set.length;
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  ok(r.s === 200 && CF.set.length === nSet, "A sign-in over 30 days old isn't put back");
  CF.jars.set(cur(), []);
  r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(r.j?.signin?.kept === false && /30 days/.test(r.j.signin.note || ""), "Settings says it's too old and to sign in again");
  await raw("DELETE", "/api/v1/team/cloud-browser");

  // 8. one that can't be unsealed (another seal key): the browser still opens, nothing goes back
  put("cloud_browser_signin", { ...keep, at: new Date().toISOString(), sealed: "sealed:v1:AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBBBB" });
  nSet = CF.set.length;
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  ok(r.s === 200 && r.j?.on && CF.set.length === nSet, "A sign-in that can't be unsealed puts nothing back and the browser still opens (" + r.s + ")");
  await raw("DELETE", "/api/v1/team/cloud-browser");

  // 9. the database doesn't answer for the sign-in: the browser still opens, nothing goes back, nothing is overwritten
  put("cloud_browser_signin", keep);
  failSigninRead = true; nSet = CF.set.length;
  r = await raw("POST", "/api/v1/team/cloud-browser", {});
  const s9 = cur();
  ok(r.s === 200 && r.j?.on && CF.set.length === nSet, "A database blip on the sign-in still opens the browser, with nothing put back");
  signIn(s9, "ghl-secret-token-EEE");
  await raw("GET", "/api/v1/team/cloud-browser");
  ok(setting("cloud_browser_signin")?.sealed === keep.sealed, "A blip never overwrites the kept sign-in");
  failSigninRead = false;

  // 10. a client copy never keeps one, even with a session record and the token
  const k10 = setting("cloud_browser_signin").sealed;
  await become(false);
  signIn(s9, "ghl-secret-token-FFF");
  await tick();
  r = await raw("GET", "/api/v1/team/cloud-browser");
  ok(setting("cloud_browser_signin").sealed === k10 && r.s !== 200, "A client copy never keeps a sign-in (trigger skipped, route closed: " + r.s + ")");
  r = await raw("DELETE", "/api/v1/team/cloud-browser/sign-in");
  ok(r.s !== 200 && setting("cloud_browser_signin").sealed === k10, "A client copy can't reach Forget either");
} catch (e) { fails.push("threw: " + (e && e.stack || e)); }
await S.close();
if (fails.length) { console.error("FAIL: " + fails.join("\nFAIL: ")); process.exit(1); }
console.log("cloud browser keeps the GoHighLevel sign-in (v327): all passed");
process.exit(0);
