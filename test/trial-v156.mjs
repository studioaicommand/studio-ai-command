// v156: a free trial on a client's own Command, started from Studio's console. Reminders, the banner data,
// what pauses when it ends (only background AI), Ty's heads-ups, extend / mark paid, and who can see it.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] }, "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const tg = [];
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
let studio, client, envS, envC;
const waits = [];
const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (host === "client.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
studio = (await import(W + "?studio")).default;
client = (await import(W + "?client")).default;
const FT = "ab".repeat(24);
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: FT, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://client.test" };
const callS = async (path, b) => { const r = await studio.fetch(new Request("https://studioflowandsystems.app" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envS, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const callC = async (path, b) => { const r = await client.fetch(new Request("https://client.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const cron = async (w, env) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now() }, env, ctx); await Promise.all(waits); };
const trialRow = () => DBS["sb-client.test"].team_settings.find((r) => r.key === "trial");

await callC("/api/v1/team/instance", { business_name: "Zen Academy", owner_name: "Tom Cronin", template: "fitness_wellness", apply_template: true, modules: {} });
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://client.test", t: FT, b: "Zen Academy" })).toString("base64url");
let x = await callS("/api/v1/team/fleet/add", { code });
assert(x.j.ok, "Studio connects the client's Command");
x = await callS("/api/v1/team/fleet");
const id = x.j.items[0].id;
assert(x.j.items[0].live && x.j.items[0].live.trial === null, "No trial until Ty starts one");
x = await callC("/api/v1/team/trial");
assert(x.j.ok && x.j.trial.status === "none", "The client's app sees no trial");

x = await callS(`/api/v1/team/fleet/${id}/trial`, { action: "start", days: 30, convert_url: "http://bad.link", offer: { label: "Founding Command", setup_aud: 2900, monthly_aud: 997, months: 12 } });
assert(x.s === 400 && /https/.test(x.j.error), "A payment link must be https");
tg.length = 0;
x = await callS(`/api/v1/team/fleet/${id}/trial`, { action: "start", days: 30, convert_url: "https://links.studioflowandsystems.com/payment-link/abc", offer: { label: "Founding Command", setup_aud: 2900, monthly_aud: 997, months: 12 } });
assert(x.j.ok && x.j.trial.status === "active" && x.j.trial.days_left === 30, "Ty starts a 30-day free trial from the console");
assert(tg.some((t) => /^7:/.test(t) && /free trial has started/.test(t) && /30 days/.test(t)), "The client's owner is told on their own Telegram");
x = await callC("/api/v1/team/trial");
assert(x.j.trial.status === "active" && x.j.trial.days_left === 30 && x.j.trial.convert_url && /\$2,900 setup, then \$997 a month for 12 months/.test(x.j.trial.offer_text), "The owner's app gets days left, the offer and the Keep Command link");
x = await callS("/api/v1/team/fleet");
assert(x.j.items[0].live.trial.status === "active" && x.j.items[0].live.trial.days_left === 30 && x.j.items[0].live.trial.offer.monthly_aud === 997, "Ty's console card shows the trial");

// No reminder on day 1.
tg.length = 0;
await cron(client, envC);
const before = DBS["sb-client.test"].team_settings.find((r) => r.key === "cron_health").value.steps;
assert(before["Task doer"].s === "ok" && before["Team brain"].s === "ok", "During the trial the AI team's background work runs");
assert(!tg.some((t) => /days left in your free trial|ends in/.test(t)), "No reminder while the trial is young");

// 6 days left: one reminder, not repeated.
trialRow().value.end = new Date(Date.now() + 5.5 * 864e5).toISOString();
tg.length = 0;
await cron(client, envC);
await cron(client, envC);
assert(tg.filter((t) => /^7:/.test(t) && /6 days left in your free trial/.test(t) && /payment-link\/abc/.test(t)).length === 1, "7-day reminder goes to the owner once, with the payment link");

// 1 day left.
trialRow().value.end = new Date(Date.now() + 0.5 * 864e5).toISOString();
tg.length = 0;
await cron(client, envC);
assert(tg.filter((t) => /trial ends in 1 day\b/.test(t)).length === 1, "2-day reminder goes once");

// Studio's heads-up for Ty.
DBS["sb-studio.test"].team_settings = DBS["sb-studio.test"].team_settings.filter((r) => r.key !== "fleet_fair_use_alerts");
tg.length = 0;
await cron(studio, envS);
assert(tg.some((t) => /^9:/.test(t) && /Zen Academy has 1 day left in their free trial/.test(t) && /Founding Command/.test(t)), "Ty gets a heads-up to call before the trial ends");
DBS["sb-studio.test"].team_settings = DBS["sb-studio.test"].team_settings.filter((r) => r.key !== "fleet_fair_use_alerts");
tg.length = 0;
await cron(studio, envS);
assert(!tg.some((t) => /left in their free trial/.test(t)), "Ty's heads-up isn't repeated");

// Ends.
trialRow().value.end = new Date(Date.now() - 6e4).toISOString();
tg.length = 0;
await cron(client, envC);
assert(tg.filter((t) => /free trial has finished/.test(t) && /keep answering customers/.test(t)).length === 1, "When it ends, the owner is told once that customers are still being answered");
const ch = DBS["sb-client.test"].cron_health || DBS["sb-client.test"].team_settings.find((r) => r.key === "cron_health");
const steps = ch.value.steps;
assert(steps["Task doer"].s === "idle" && steps["Team shifts"].s === "idle" && steps["Team brain"].s === "idle" && steps["Inbox sweep"].s === "ok" && steps["Telegram digest"].s === "ok", "After the trial, background AI work pauses while the inbox and Telegram keep running");
x = await callC("/api/v1/team/trial");
assert(x.j.trial.status === "ended" && x.j.trial.days_left === 0, "The owner's banner shows it has finished");

// Extend, then mark paid.
x = await callS(`/api/v1/team/fleet/${id}/trial`, { action: "extend", days: 7 });
assert(x.j.ok && x.j.trial.status === "active" && x.j.trial.days_left === 7, "Ty extends it by a week");
x = await callS(`/api/v1/team/fleet/${id}/trial`, { action: "extend", days: 500 });
assert(x.s === 400, "Extensions are kept sensible");
tg.length = 0;
x = await callS(`/api/v1/team/fleet/${id}/trial`, { action: "convert" });
assert(x.j.ok && x.j.trial.status === "converted", "Ty marks it paid");
assert(tg.some((t) => /^7:/.test(t) && /Welcome aboard/.test(t)), "The owner gets a welcome");
x = await callC("/api/v1/team/trial");
assert(x.j.trial.status === "converted", "The banner goes away once paid");
tg.length = 0;
trialRow().value.end = new Date(Date.now() - 864e5).toISOString();
await cron(client, envC);
assert(!tg.some((t) => /trial/i.test(t)), "No trial messages after it's paid, even past the old end date");

// Logs and safety.
x = await callC("/api/v1/members/admin/log");
assert(["Free trial started", "Free trial extended", "Trial finished: now on Founding Command"].every((s) => x.j.recent.some((e) => e.summary.includes(s))), "Every trial change is in the client's security log");
let r = await client.fetch(new Request("https://client.test/api/v1/fleet/trial", { method: "POST", headers: { Authorization: "Bearer " + "cd".repeat(24), "Content-Type": "application/json" }, body: JSON.stringify({ action: "convert" }) }), envC, ctx);
assert(r.status === 404, "Nobody can change the trial without Studio's sealed fleet key");
x = await callS("/api/v1/team/trial");
assert(x.j.ok && x.j.trial.status === "none", "Studio's own Command never has a trial");
const app = await (await studio.fetch(new Request("https://studioflowandsystems.app/app/app.js"), envS, ctx)).text();
assert(/data-fl-trial/.test(app) && /trialBar/.test(app) && /Mark paid/.test(app), "Console has the trial buttons and the client app has the trial banner");
new Function(app);
console.log("v156 free trial: all passed");
process.exit(0);
