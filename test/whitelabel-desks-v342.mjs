// v342 (58b8b4) Studio's own public demo desks (Studio AI's public trial prompt naming Studio Flow & Systems, the four
// demo front desks Harbourside Physio, Northside Property Co., BrightSpark Electrical and Elevate Coaching, the
// /api/v1/public/ trial, chat and voice route, the trial side of the PublicTrialGuard Durable Object and the
// Studio-branded /experience page) are left out of a client's build: they live in 044a-studio-demo-desks, which the
// client build replaces with stubs. 044 keeps the PublicTrialGuard class so the Durable Object still loads; on a client
// copy it answers "not part of this Command" and /experience goes to the client's own Command, also when the business
// profile can't be read. Studio's own Command keeps all of it. Client build, then Studio build; everything mocked.
import fs from "node:fs"; import path from "node:path"; import { fileURLToPath } from "node:url"; import http from "node:http";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const CPATH = path.join(ROOT, "worker-client.mjs"), SPATH = path.join(ROOT, "worker.mjs");
const C = fs.readFileSync(CPATH, "utf8"), STU = fs.readFileSync(SPATH, "utf8");
// text only Studio's public demo desks have
const MARKS = ["You are Studio AI, the public business demonstration assistant for Studio Flow & Systems", "Harbourside Physio",
  "Northside Property Co.", "BrightSpark Electrical", "Elevate Coaching", "This is a live demo built by Studio Flow & Systems",
  "Your weekly Studio AI trial has been used", "READY WHEN YOU ARE", "You\\u2019ve experienced Studio AI."];

// 1. the client build carries none of it; Studio's build carries all of it; both load and keep the Durable Object class
for (const m of MARKS) ok(!C.includes(m), "The client build doesn't contain \"" + m + "\"");
ok(MARKS.every((m) => STU.includes(m)), "Studio's own build still has its public demo desks");
ok(C.includes("// 044a-studio-demo-desks: Studio Flow's own module, not part of a client's Command."), "044a-studio-demo-desks is a stub in the client build");
const mods = {};
for (const [name, p] of [["client", CPATH], ["Studio", SPATH]]) {
  try { const m = await import(p + "?v342=" + name); mods[name] = m; ok(typeof m.default?.fetch === "function" && typeof m.PublicTrialGuard === "function", "The " + name + " build loads and still exports PublicTrialGuard"); }
  catch (e) { fails.push(name + " build doesn't load: " + (e && e.message || e)); }
}

// a Durable Object stand-in: storage with get, put, transaction and setAlarm
const fakeCtx = () => { const m = new Map(); const st = { get: async (k) => m.get(k), put: async (k, v) => { m.set(k, v); }, delete: async (k) => m.delete(k), setAlarm: async () => {}, deleteAlarm: async () => {}, getAlarm: async () => null };
  st.transaction = async (fn) => fn(st); return { storage: st }; };
let aiCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (u, init) => { if (String(u).includes("api.openai.com")) { aiCalls++; return Response.json({ output: [] }); } return realFetch(u, init); };
const guardCall = (G, op, body) => new G(fakeCtx(), { OPENAI_API_KEY: "sk-test", STUDIO_PUBLIC_VOICE_DAILY_LIMIT: "10" }).fetch(new Request("https://trial.internal/" + op, { method: "POST", body: JSON.stringify(body) }));
const TRIAL = { token: "00000000-0000-4000-8000-000000000000", ipHash: "i", browserHash: "b", message: "Hi, I run a physio clinic" };

// 2. the guard on a client copy has no trial; on Studio's own copy the trial and the website receptionist still answer
try {
  for (const op of ["trial", "chat", "voice", "end", "stop"]) {
    const r = await guardCall(mods.client.PublicTrialGuard, op, TRIAL), j = await r.json().catch(() => ({}));
    ok(r.status === 404 && /not part of this Command/i.test(j.error || ""), "On a client copy the trial guard's " + op + " isn't part of the Command (" + r.status + " " + j.error + ")");
  }
  const t = await guardCall(mods.Studio.PublicTrialGuard, "trial", TRIAL), tj = await t.json();
  ok(t.status === 200 && tj.ok === true && /^[a-f0-9-]{36}$/.test(tj.token || ""), "Studio's own trial guard still starts a trial (" + t.status + ")");
  const c = await guardCall(mods.Studio.PublicTrialGuard, "chat", TRIAL), cj = await c.json();
  ok(c.status === 429 && /trial has ended/i.test(cj.error || ""), "Studio's own trial guard still checks the trial token (" + c.status + " " + cj.error + ")");
  const s = await guardCall(mods.Studio.PublicTrialGuard, "site/session", { ipHash: "i", visHash: "v" });
  ok(s.status !== 404 && !/not part of this Command/i.test(await s.text()), "Studio's own website receptionist still reaches its side of the guard (" + s.status + ")");
  ok(aiCalls === 0, "No AI call from the guard checks (" + aiCalls + ")");
} catch (e) { fails.push("guard part crashed: " + (e && e.stack || e)); }
globalThis.fetch = realFetch;

const { startClient, hooks } = await import(path.join(ROOT, "test/lib/client-ui-server.mjs"));
const raw = (srv, method, p, body, headers = {}) => new Promise((res, rej) => {
  const u = new URL(srv.origin + p); const data = body == null ? null : JSON.stringify(body);
  const r = http.request({ hostname: u.hostname, port: u.port, path: u.pathname + u.search, method, headers: { "content-type": "application/json", ...headers, ...(data ? { "content-length": Buffer.byteLength(data) } : {}) } }, (x) => { let d = ""; x.on("data", (c) => d += c); x.on("end", () => { let j = null; try { j = JSON.parse(d); } catch {} res({ s: x.statusCode, loc: x.headers.location, d, j }); }); });
  r.on("error", rej); if (data) r.write(data); r.end();
});
let srvAi = 0;
hooks.before = async (u) => { if (u.includes("api.openai.com")) { srvAi++; return Response.json({ output: [] }); } return null; };

// 3. client copy: the public trial routes aren't there and /experience never shows Studio's page, also with the profile unreadable
try {
  const S = await startClient(CPATH, 20000 + Math.floor(Math.random() * 20000));
  const check = async (label) => {
    for (const op of ["trial", "chat", "voice", "end", "stop"]) {
      const r = await raw(S, "POST", "/api/v1/public/" + op, { message: "hi" }, { origin: S.origin });
      ok(r.s === 404 && r.j?.module === "studio_only", label + "POST /api/v1/public/" + op + " isn't part of the Command (" + r.s + ")");
    }
    for (const p of ["/experience", "/experience-next"]) {
      const r = await raw(S, "GET", p);
      ok(r.s !== 500 && r.s !== 200 && !/Studio Flow|Studio AI/.test(r.d), label + p + " shows no Studio page (" + r.s + " " + (r.loc || "") + ")");
    }
  };
  await check("On a client copy ");
  const prev = hooks.before;
  hooks.before = async (u, m, init) => (u.includes("/rest/v1/team_settings") ? new Response("down", { status: 503 }) : prev(u, m, init));
  await check("With the profile unreadable, on a client copy ");
  hooks.before = prev;
  // the client switched its site pages on: still the client's own Command, never Studio's trial page
  const rows = S.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { ...cur, modules: { ...(cur.modules || {}), site_assistant: true } } });
  for (const p of ["/experience", "/experience-next"]) {
    const r = await raw(S, "GET", p);
    ok(r.s !== 500 && r.s !== 200 && !/Studio Flow|Studio AI/.test(r.d), "With site pages switched on, a client's " + p + " still shows no Studio page (" + r.s + " " + (r.loc || "") + ")");
  }
  ok(srvAi === 0, "No AI call on a client copy (" + srvAi + ")");
  await S.close();
} catch (e) { fails.push("client part crashed: " + (e && e.stack || e)); }

// 4. Studio's own Command: /experience is Studio's trial page and the public trial route still answers
try {
  const T = await startClient(SPATH, 20000 + Math.floor(Math.random() * 20000));
  delete T.env.FLEET_TOKEN;
  const rows = T.DB.team_settings, at = rows.findIndex((x) => x.key === "instance"), cur = at >= 0 ? rows[at].value : {};
  if (at >= 0) rows.splice(at, 1); rows.push({ key: "instance", value: { is_studio: true, modules: { ...(cur.modules || {}), site_assistant: true } } });
  const p = await raw(T, "GET", "/experience");
  ok(p.s === 200 && p.d.includes("READY WHEN YOU ARE"), "Studio's own Command still serves its /experience page (" + p.s + ")");
  const t = await raw(T, "POST", "/api/v1/public/trial", {}, { origin: T.origin });
  ok(t.s === 503 && /awaiting secure setup/.test(t.d), "Studio's own public trial route still answers (" + t.s + " " + String(t.d).slice(0, 70) + ")");
  await T.close();
} catch (e) { fails.push("studio part crashed: " + (e && e.stack || e)); }

hooks.before = null;
if (fails.length) { console.error("\nFAIL:\n- " + fails.join("\nFAIL: ")); process.exit(1); }
console.log("\nwhitelabel desks v342: all passed");
