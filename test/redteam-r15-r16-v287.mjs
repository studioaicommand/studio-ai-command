// v287 Red team 14 Dec: R15 one failed passkey sign-in (or an invite) while the database is slow wiped every person
// and passkey from a client's Command; R16 anyone could lock the whole team out of passkey sign-in with 10 junk
// requests, and the owner's Telegram filled with lock alerts. On the client build (worker-client.mjs).
import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const raw = (method, p, body, hdr = {}) => new Promise((res, rej) => {
  const u = new URL(S.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname, method, headers: { "content-type": "application/json", ...hdr, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (rs) => { let b = ""; rs.on("data", (c) => b += c); rs.on("end", () => { let j = null; try { j = JSON.parse(b); } catch {} res({ s: rs.statusCode, j }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
const members = () => (S.DB.team_settings.find((r) => r.key === "members") || {}).value || {};
const people = [{ id: "u1", name: "Sally Staff", role: "staff", gen: 1, creds: [{ id: "cred-sally", pk: "x" }] }, { id: "u2", name: "Max Manager", role: "manager", gen: 1, creds: [{ id: "cred-max", pk: "y" }] }];
S.DB.team_settings.push({ key: "members", value: { users: people, invites: [], used: [] } });
const tgCount = () => S.DB.__tg || 0;
let tg = 0;
L.hooks.before = async (u, m) => { if (u.includes("api.telegram.org") && /locked/i.test(String(u))) tg++; return null; };
try {
  // R15
  L.hooks.before = async (u, m, init) => { if (u.includes("sb-academy.test") && u.includes("team_settings") && u.includes("key=eq.members") && m === "GET") return new Response("timeout", { status: 503 }); return null; };
  const v = await raw("POST", "/api/v1/members/login/verify", { credential: { id: "junk", rawId: "junk", response: {} } }, { "cf-connecting-ip": "1.1.1.1" });
  ok(v.s === 503, "R15 A junk sign-in during a database blip answers 'try again' (" + v.s + ")");
  const inv = await raw("POST", "/api/v1/members/admin/invite", { name: "New Person", role: "staff" }, { authorization: "Bearer academy-key" });
  ok(inv.s !== 200 || !inv.j?.ok, "R15 An invite during a database blip doesn't go through (" + inv.s + ")");
  ok((members().users || []).length === 2 && members().users.every((u) => u.creds.length === 1), "R15 Sally and Max and their passkeys are still there afterwards");
  // R16
  const sent = []; L.hooks.before = async (u, m, init) => { if (u.includes("api.telegram.org")) sent.push(String(init?.body || "")); return null; };
  for (let round = 0; round < 3; round++) {
    for (let i = 0; i < 10; i++) await raw("POST", "/api/v1/members/login/verify", { credential: { id: "junk" + i, rawId: "junk" + i, response: {} } }, { "cf-connecting-ip": "6.6.6." + round });
  }
  const a = await raw("POST", "/api/v1/members/login/options", {}, { "cf-connecting-ip": "6.6.6.0" });
  ok(a.s === 429, "R16 The device that sent 10 junk sign-ins is locked out (" + a.s + ")");
  const b = await raw("POST", "/api/v1/members/login/options", {}, { "cf-connecting-ip": "9.9.9.9" });
  ok(b.s === 200 && b.j?.challenge, "R16 Staff on another device can still sign in (" + b.s + ")");
  const alerts = sent.filter((x) => /Passkey sign-in locked/.test(x)).length;
  ok(alerts === 1, "R16 Three lock-outs in an hour send the owner one alert, not three (" + alerts + ")");
  ok((members().users || []).length === 2, "…and nobody is removed");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r15 r16: all passed");
