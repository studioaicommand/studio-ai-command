// v405 (SHOULD 83) on a client copy nobody is told to "Ask Ty":
//  - client build, Test Academy (owner Tess): manager Sam calling an owner-only tool on /api/v1/operator/tool (what his voice
//    call gets) is told to ask Tess, never Ty
//  - the retry_team_job read-back on the client build says to ask Tess, never Ty
//  - a client build whose profile can't be read says "the owner", never Ty
//  - Studio's own Command still says Ty in both places
// Client build (worker-client.mjs) and Studio's build, everything mocked.
import path from "node:path"; import { fileURLToPath } from "node:url"; import crypto from "node:crypto";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const RD = Date; let NOW = RD.parse("2026-12-15T09:30:00Z");
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };

const JOB = { id: "aa000001-0000-4000-8000-000000000000", status: "failed", kind: "department", department: "head_of_customer", title: "Inbox sweep", request: "Sweep the inbox", params: {}, updated_at: "2026-12-15T08:00:00Z", created_at: "2026-12-15T07:00:00Z" };
const mk = () => ({ team_settings: [{ key: "telegram", value: { chat_id: 7 } }], studio_command_jobs: [{ ...JOB }] });
const DBS = { "sb-83c.test": mk(), "sb-83d.test": mk(), "sb-83s.test": mk() };
const DOWN = new Set(); let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict", "or"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|lte|lt|gt|like|neq|in|is)\.(.*)$/); if (!m) return true; const val = r[k] == null ? "" : String(r[k]);
  if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val);
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "is") return m[2] === "null" ? r[k] == null : true;
  if (m[1] === "eq") return val === m[2]; if (m[1] === "lt") return val < m[2]; if (m[1] === "lte") return val <= m[2]; if (m[1] === "gt") return val > m[2]; return val >= m[2]; });
const ctx = { waitUntil() {}, passThroughOnException() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (DOWN.has(host) && p === "team_settings" && /instance/.test(qq)) return new Response("Service Unavailable", { status: 503 });
    if (m === "GET" || m === "HEAD") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body || []).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [], events: [] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 + seq++ } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "OK" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;

const client = (await import(path.join(ROOT, "worker-client.mjs") + "?v405c")).default;
const clientDown = (await import(path.join(ROOT, "worker-client.mjs") + "?v405d")).default;
const studio = (await import(path.join(ROOT, "worker.mjs") + "?v405s")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "fake-83c-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-83c.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-83c", PUBLIC_ORIGIN: "https://test-academy.test" };
const envD = { ...base, STUDIO_TEST_KEY: "fake-83d-key", SUPABASE_URL: "https://sb-83d.test", TELEGRAM_BOT_TOKEN: "fake-tg-d", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-83d", PUBLIC_ORIGIN: "https://some-client.test" };
const envS = { ...base, STUDIO_TEST_KEY: "fake-83s-key", SUPABASE_URL: "https://sb-83s.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", TELEGRAM_CHAT_ID: "7", GHL_LOCATION_ID: "loc-83s", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const MID = "0123456789abcdef";
for (const h of Object.keys(DBS)) DBS[h].team_settings.push({ key: "members", value: { users: [{ id: MID, name: "Sam", role: "manager", gen: 1, creds: [] }], invites: [], used: [] } });
const mgr = (env) => { const exp = RD.parse("2026-12-20T00:00:00Z"); return "Bearer m1." + MID + "." + exp + ".1." + crypto.createHmac("sha256", env.STUDIO_TEST_KEY + "|session").update(MID + "|" + exp + "|1").digest("hex").slice(0, 40); };
const go = async (w, env, p, b, auth) => { const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: auth || "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return r; };
const tool = async (w, env, name, args, auth) => { NOW += 6e4; const r = await go(w, env, "/api/v1/operator/tool", { name, arguments: args }, auth); const j = await r.json().catch(() => ({})); return { status: r.status, res: j.result || {}, raw: JSON.stringify(j) }; };
const noTy = (s) => !/\bTy\b/.test(s);

try {
  ok((await go(client, envC, "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).status === 200, "Test Academy is set up (owner Tess)");

  // 1. A manager's voice call asking for an owner-only tool is told to ask Tess.
  let t = await tool(client, envC, "team_control", { action: "pause" }, mgr(envC));
  ok(t.status === 200 && t.res.ok === false && /isn't available for your role/.test(t.res.error || ""), "Sam (a manager) can't use an owner-only tool (" + t.raw.slice(0, 140) + ")");
  ok(/Ask Tess\./.test(t.res.error || "") && noTy(t.raw), "…and is told to ask Tess, never Ty (" + (t.res.error || "") + ")");

  // 2. The retry read-back on a client copy says to ask Tess.
  t = await tool(client, envC, "retry_team_job", { id: JOB.id });
  ok(t.res.needs_confirmation === true && t.res.confirm_code, "Tess gets a read-back to run the failed job again (" + t.raw.slice(0, 160) + ")");
  ok(/Ask Tess to approve a new attempt/.test(t.res.say || "") && noTy(t.raw), "…and it says to ask Tess, never Ty (" + (t.res.say || "") + ")");

  // 3. A client build whose profile can't be read says "the owner", never Ty.
  DOWN.add("sb-83d.test");
  t = await tool(clientDown, envD, "team_control", { action: "pause" }, mgr(envD));
  ok(t.res.ok === false && /Ask the owner\./.test(t.res.error || "") && noTy(t.raw), "A client copy that can't read its profile says ask the owner (" + (t.res.error || t.raw.slice(0, 120)) + ")");
  t = await tool(clientDown, envD, "retry_team_job", { id: JOB.id });
  ok(/Ask the owner to approve/.test(t.res.say || "") && noTy(t.raw), "…and its retry read-back says the owner too (" + (t.res.say || t.raw.slice(0, 120)) + ")");

  // 4. Studio's own Command still says Ty.
  t = await tool(studio, envS, "team_control", { action: "pause" }, mgr(envS));
  ok(/Ask Ty\./.test(t.res.error || ""), "Studio's own Command still tells its manager to ask Ty (" + (t.res.error || "") + ")");
  t = await tool(studio, envS, "retry_team_job", { id: JOB.id });
  ok(/Ask Ty to approve a new attempt/.test(t.res.say || ""), "…and its retry read-back still says Ty (" + (t.res.say || t.raw.slice(0, 120)) + ")");

  // 5. Neither string names Ty anywhere in the client build's code.
  const fs = await import("node:fs"); const code = fs.readFileSync(path.join(ROOT, "worker-client.mjs"), "utf8");
  ok(!/Ask Ty\b/.test(code), "The client build has no \"Ask Ty\" left in its code");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("ask-owner-83-v405 OK");
