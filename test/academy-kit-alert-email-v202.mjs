// v202 Test Academy: the kit asks for the owner's alert email and sets ALERT_EMAIL on the new client's own worker.
// 1. A client set up with an alert email gets ALERT_EMAIL as a secret on THEIR worker (and in the private details).
// 2. Skipping it sets nothing, and Studio's own ALERT_EMAIL (in this Mac's environment) is never copied to a client.
// 3. A mistyped address stops the kit before anything is created.
// 4. End to end: the client's worker, built from the kit's own bindings, emails a "database down" alert (Telegram not
//    linked yet) to that address through the client's own GoHighLevel.
import http from "node:http"; import fs from "node:fs"; import os from "node:os"; import path from "node:path"; import { spawn } from "node:child_process"; import { fileURLToPath } from "node:url";
const W = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
let pass = 0, fail = 0; const assert = (c, m) => { if (c) { pass++; console.log("✓ " + m); } else { fail++; console.log("FAIL: " + m); } };
const LIVE = 'var APP = { "v": "abcdef1234" };\n' + "x".repeat(600000) + "\nexport default {};";
let seen;
const reset = () => { seen = { uploads: {}, setup: null, projects: 0 }; };
const srv = http.createServer(async (q, r) => {
  let b = ""; for await (const c of q) b += c;
  const u = new URL(q.url, "http://x"), p = u.pathname, J = (o, s = 200) => { r.writeHead(s, { "content-type": "application/json" }); r.end(JSON.stringify(o)); };
  if (p === "/sb/v1/organizations") return J([{ slug: "org" }]);
  if (p === "/sb/v1/projects" && q.method === "POST") { seen.projects++; return J({ id: "ref1" }); }
  if (p === "/sb/v1/projects") return J([]);
  if (p === "/sb/v1/projects/ref1") return J({ status: "ACTIVE_HEALTHY" });
  if (p === "/sb/v1/projects/ref1/database/query") return J([]);
  if (p === "/sb/v1/projects/ref1/api-keys") return J([{ name: "service_role", api_key: "fake-svc" }]);
  if (p === "/cf/accounts") return J({ success: true, result: [{ id: "acc" }] });
  if (p === "/cf/accounts/acc/workers/scripts/studio-intelligence-core-cb9c/content/v2") { r.writeHead(200); return r.end(LIVE); }
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+\/schedules$/.test(p)) return J({ success: true });
  if (/^\/cf\/accounts\/acc\/workers\/scripts\/command-[a-z0-9-]+$/.test(p) && q.method === "PUT") { seen.uploads[p.split("/").pop()] = b; return J({ success: true }); }
  if (p === "/cf/zones") return J({ success: true, result: [{ id: "z" }] });
  if (p === "/cf/accounts/acc/workers/domains") return J({ success: true, result: {} });
  if (p === "/client/health") return J({ ok: true });
  if (p === "/client/api/v1/setup") { seen.setup = JSON.parse(b); return J({ ok: true, invites: [{ name: "Owner", role: "owner", link: "https://example.test/command-next#invite=t" }] }); }
  J({ error: "unknown " + p }, 404);
});
await new Promise((ok) => srv.listen(0, ok));
const base = "http://127.0.0.1:" + srv.address().port;
const runKit = async (answers, extraEnv = {}) => {
  reset();
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "kit-")), kit = path.join(root, "Client setup kit");
  fs.mkdirSync(kit); for (const f of ["New client Command.command", "install.sql"]) fs.copyFileSync(path.join("kit", f), path.join(kit, f));
  const run = await new Promise((ok) => { const c = spawn("bash", [path.join(kit, "New client Command.command")], { env: { ...process.env, SB_API: base + "/sb", CF_API: base + "/cf", CLIENT_URL_BASE: base + "/client", POLL_SECONDS: "0", NO_OPEN: "1", ...extraEnv } }); let so = "", se = ""; c.stdout.on("data", (d) => so += d); c.stderr.on("data", (d) => se += d); const t = setTimeout(() => c.kill(), 60000); c.on("close", (code) => { clearTimeout(t); ok({ status: code, out: so + se }); }); c.stdin.end(answers.join("\n") + "\n"); });
  const dir = path.join(root, "Client setups"); const saved = fs.existsSync(dir) ? fs.readdirSync(dir).map((f) => fs.readFileSync(path.join(dir, f), "utf8")).join("\n") : "";
  fs.rmSync(root, { recursive: true, force: true });
  return { ...run, saved };
};
const bindingsOf = (upload) => { const m = upload.match(/application\/json\r\n\r\n([\s\S]*?)\r\n--/); return m ? JSON.parse(m[1]).bindings : []; };
const harbour = (alert) => ["Harbour Physio", "", "Sam Lee", "", "allied_health", "physiotherapy clinic", "", "", "Noosa QLD", "", "#1f7a8c", "", "", "", "core", "Physio clinic. Initial consult $110, follow-up $90.", alert,
  "fake-sbtok", "fake-cftok", "fake-anth", "", "", "fake-ghl-harbour", "loc-harbour", ""];

// 1. Owner's alert email answered: ALERT_EMAIL is a secret on the client's own worker.
const r1 = await runKit(harbour("  sam@harbourphysio.example "), { SB_URL_OVERRIDE: "https://sb-harbour.test", ALERT_EMAIL: "ty@studio.example" });
assert(r1.status === 0, "Kit finishes with an alert email (exit " + r1.status + ")" + (r1.status ? "\n" + r1.out.slice(-600) : ""));
const b1 = bindingsOf(seen.uploads["command-harbour-physio"] || "");
const ae = b1.find((x) => x.name === "ALERT_EMAIL");
assert(ae && ae.type === "secret_text" && ae.text === "sam@harbourphysio.example", "The client's worker gets ALERT_EMAIL (a secret, spaces trimmed) with the owner's address");
assert(!JSON.stringify(b1).includes("ty@studio.example"), "Studio's own ALERT_EMAIL is never copied to the client");
assert(/Alert email:\s+sam@harbourphysio\.example/.test(r1.saved), "The private details record which alert email was set");
const setupBody = seen.setup;

// 2. Test Academy, alert email skipped: nothing set, and Studio's address isn't borrowed.
const r2 = await runKit(["", "fake-sbtok", "fake-cftok", "fake-anth", "", "", "", ""], { TEST_ACADEMY: "1", ALERT_EMAIL: "ty@studio.example" });
assert(r2.status === 0, "Test Academy kit finishes with the alert email skipped (exit " + r2.status + ")" + (r2.status ? "\n" + r2.out.slice(-600) : ""));
const up2 = seen.uploads["command-test-academy"] || "";
assert(up2 && !bindingsOf(up2).some((x) => x.name === "ALERT_EMAIL") && !up2.includes("ty@studio.example"), "Skipped: no ALERT_EMAIL on the client's worker, and never Studio's address");
assert(/Alert email:\s+none/.test(r2.saved), "The private details say no alert email was set");
const r2b = await runKit(["tess@academy.example", "fake-sbtok", "fake-cftok", "fake-anth", "", "", "", ""], { TEST_ACADEMY: "1" });
assert(r2b.status === 0 && bindingsOf(seen.uploads["command-test-academy"] || "").find((x) => x.name === "ALERT_EMAIL")?.text === "tess@academy.example", "Test Academy can be given an alert email too");

// 3. A mistyped address stops before anything is created.
const r3 = await runKit(harbour("sam at harbourphysio"));
assert(r3.status !== 0 && /doesn't look like an email/.test(r3.out), "A mistyped alert email stops the kit with a plain message");
assert(seen.projects === 0 && !Object.keys(seen.uploads).length && !seen.setup, "Nothing is created when the alert email is mistyped");
srv.close();

// 4. End to end: the client's worker from the kit's own bindings emails a database-down alert to the owner.
const env = { COMMAND_2FA: "off" };
for (const x of b1) if (x.type === "plain_text" || x.type === "secret_text") env[x.name] = x.text;
assert(env.FLEET_TOKEN && env.SUPABASE_URL === "https://sb-harbour.test" && env.GHL_LOCATION_ID === "loc-harbour" && !env.TELEGRAM_BOT_TOKEN, "The client's worker env comes from the kit (own database, own GHL, Telegram not linked yet)");
const DB = { team_settings: [] }; let down = false, seq = 0; const ghl = [], tg = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.startsWith("https://sb-harbour.test/rest/v1/")) {
    if (down) throw new TypeError("fetch failed");
    const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[p] || (DB[p] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]);
  }
  if (u.includes("services.leadconnectorhq.com")) {
    const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || "";
    if (u.endsWith("/contacts/upsert")) { ghl.push({ kind: "upsert", auth, body }); return Response.json({ contact: { id: "c-harbour" } }); }
    if (u.endsWith("/conversations/messages") && m === "POST") { ghl.push({ kind: "send", auth, body }); return Response.json({ messageId: "m" + (++seq) }); }
    return Response.json({ conversations: [], contacts: [], events: [], calendars: [] });
  }
  if (u.includes("api.telegram.org")) { tg.push(u); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const origin = env.PUBLIC_ORIGIN;
let res = await w.fetch(new Request(origin + "/api/v1/setup", { method: "POST", headers: { Authorization: "Bearer " + env.SETUP_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify(setupBody) }), env, ctx); await Promise.all(waits);
assert(res.status === 200, "The kit's setup call brands the client's Command (status " + res.status + ")");
let clock = Date.now(); Date.now = () => clock;
const cron = async () => { waits.length = 0; await w.scheduled({ scheduledTime: clock }, env, ctx); await Promise.all(waits); };
await cron();
down = true; clock += 36e5; ghl.length = 0; tg.length = 0;
let threw = null; try { await cron(); } catch (x) { threw = x; }
assert(!threw, "The client's hourly run finishes with its database down");
const up = ghl.filter((g) => g.kind === "upsert"), sent = ghl.filter((g) => g.kind === "send" && g.body?.type === "Email");
assert(up.length === 1 && up[0].body.email === "sam@harbourphysio.example" && up[0].body.locationId === "loc-harbour" && up[0].auth === "Bearer fake-ghl-harbour", "The alert goes to the address the kit set, through the client's own GoHighLevel");
assert(sent.length === 1 && /fixed within 24 hours/.test(sent[0].body.html) && !/supabase|\bTy\b|console\./i.test(sent[0].body.html + " " + sent[0].body.subject), "One calm alert email in the client wording, no Supabase details (subject: " + (sent[0]?.body?.subject || "none") + ")");
assert(!tg.length, "Nothing goes to Telegram (not linked yet)");
console.log(`\n${pass} passed, ${fail} failed`); if (fail) process.exit(1);
