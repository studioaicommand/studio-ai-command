// v291 Red team R13 (13 Dec): the two-step login lockout (5 wrong codes = locked 15 minutes) didn't hold when the
// guesses arrived at the same time: 40 wrong codes at once were all just "wrong", and the right code then signed in.
// On the client build with two-step on: 40 wrong codes at once lock the challenge, and the right code is refused.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const L = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const S = await L.startClient(path.join(ROOT, "worker-client.mjs"), 20000 + Math.floor(Math.random() * 20000));
const w = (await import(path.join(ROOT, "worker-client.mjs") + "?ui")).default;
let codes = [];
L.hooks.before = async (u, m, init) => { if (u.includes("api.telegram.org")) { const t = String(init?.body || ""); const c = t.match(/(\d{6})/); if (/login code/.test(t) && c) codes.push(c[1]); } return null; };
const env = { ...S.env, COMMAND_2FA: "on" };
const post = async (p, body, ip) => { const r = await w.fetch(new Request(S.origin + p, { method: "POST", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json", "cf-connecting-ip": ip || "1.2.3.4" }, body: JSON.stringify(body || {}) }), env, { waitUntil() {} }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
try {
  const st = await post("/api/v1/auth/start");
  ok(st.s === 200 && st.j.challenge && codes.length === 1, "A login code is sent");
  const right = codes[0], wrong = right === "000000" ? "111111" : "000000";
  const many = await Promise.all(Array.from({ length: 40 }, (_, i) => post("/api/v1/auth/verify", { challenge: st.j.challenge, code: String((+wrong + i) % 1e6).padStart(6, "0") === right ? "999999" : String((+wrong + i) % 1e6).padStart(6, "0") }, "9.9.9." + i)));
  ok(many.some((r) => r.s === 429), "40 wrong codes at once lock the login (" + many.filter((r) => r.s === 429).length + " locked answers)");
  const after = await post("/api/v1/auth/verify", { challenge: st.j.challenge, code: right });
  ok(after.s !== 200, "The right code straight after is refused (" + after.s + ")");
  const st2 = await post("/api/v1/auth/start");
  ok(st2.s === 429, "A new code can't be requested while locked (" + st2.s + ")");
} finally { L.hooks.before = null; await S.close(); }
if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r13: all passed");
