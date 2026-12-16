// v305 red team R25: the GitHub door (/api/v1/bridge/*) only takes workflow runs from main itself.
// A token from a branch whose name merely starts with "main" (main-x, mainline, main-attacker) is refused on
// /leads, /queue and /deliver; main is still accepted. (Harness adapted from test/lead-import-v298.mjs.)
import crypto from "node:crypto";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const now = () => new Date().toISOString();
const { publicKey, privateKey } = crypto.generateKeyPairSync("rsa", { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: "jwk" }), kid: "k1", alg: "RS256", use: "sig" };
const b64u = (b) => Buffer.from(b).toString("base64url");
const jwt = (claims) => { const h = b64u(JSON.stringify({ alg: "RS256", kid: "k1", typ: "JWT" })), p = b64u(JSON.stringify(claims)); return h + "." + p + "." + b64u(crypto.sign("sha256", Buffer.from(h + "." + p), privateKey)); };
const REPO = "studioaicommand/studio-ai-command";
const tok = (wf, ref, extra = {}) => jwt({ iss: "https://token.actions.githubusercontent.com", aud: "studio-command", exp: Math.floor(Date.now() / 1e3) + 600, repository: REPO, workflow_ref: REPO + "/.github/workflows/" + wf + "@" + ref, ...extra });
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }, { key: "sb_claude_queue", value: { items: [{ slug: "glow-salon", name: "Glow Salon", at: now() }] } }], team_actions: [], team_audit: [], team_usage: [], agent_demos: [], agent_prospects: [] };
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^eq\.(.*)$/); return !m || String(r[k] ?? "") === m[1]; });
const J = (o, s = 200) => Response.json(o, { status: s });
const tg = [];
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return J(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: now(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return J(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return J(rows); }
    return J([]); }
  if (u === "https://token.actions.githubusercontent.com/.well-known/jwks") return J({ keys: [jwk] });
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return J({ ok: true, result: { message_id: 1 } }); }
  return new Response("", { status: 404 }); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { OPENAI_API_KEY: "o", COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc", PUBLIC_ORIGIN: O, COMMAND_QUEUE: { send: async () => {} } };
const bridge = (path, t, b) => w.fetch(new Request(O + "/api/v1/bridge" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + t, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));
const leads = (n) => ({ batch: "r25", leads: [{ business_name: "Made Up Co " + n, phone: "0412 000 00" + n, email: "boss" + n + "@madeup.test", email_source_url: "https://madeup.test/" + n }] });

for (const ref of ["refs/heads/main-attacker", "refs/heads/mainline", "refs/heads/main-x", "refs/heads/main/x"]) {
  const r = await bridge("/leads", tok("lead-import.yml", ref), leads(1));
  assert(r.s === 401, "/leads refuses a lead-import run from " + ref);
}
assert(DB.agent_prospects.length === 0, "No made-up prospects were added from a branch that isn't main");
let r = await bridge("/queue", tok("studio-bridge.yml", "refs/heads/main-x"));
assert(r.s === 401 && !r.j.jobs, "/queue refuses a studio-bridge run from main-x (no job list)");
r = await bridge("/queue", tok("studio-bridge.yml", "refs/heads/mainline"));
assert(r.s === 401, "/queue refuses a studio-bridge run from mainline");
r = await bridge("/deliver", tok("studio-bridge.yml", "refs/heads/main-x"), { slug: "glow-salon", html: "<!doctype html><html><body>" + "x".repeat(5000) + "</body></html>" });
assert(r.s === 401, "/deliver refuses a page from main-x");
assert(DB.team_settings.find((x) => x.key === "sb_claude_queue").value.items.length === 1, "The waiting job is untouched");
r = await bridge("/leads", tok("lead-import.yml", "refs/heads/main", { ref: "refs/heads/dev" }), leads(2));
assert(r.s === 401, "A main workflow token whose triggering ref isn't main is refused");
r = await bridge("/leads", tok("lead-import.yml", "refs/heads/main") + "", leads(3));
assert(r.s === 200 && r.j.ok === true && r.j.added === 1, "A lead-import run from main is still accepted (" + JSON.stringify(r.j) + ")");
r = await bridge("/leads", tok("lead-import.yml", "refs/heads/main", { ref: "refs/heads/main" }), leads(4));
assert(r.s === 200 && r.j.added === 1, "A main token that also names ref refs/heads/main is accepted");
r = await bridge("/queue", tok("studio-bridge.yml", "refs/heads/main"));
assert(r.s === 200 && r.j.ok === true, "A studio-bridge run from main still reaches the queue");
console.log("ALL OK");
