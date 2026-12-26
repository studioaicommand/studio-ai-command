// v513 (SHOULD 147) GoHighLevel tells a Command about unsubscribes, spam reports and bounces only when three workflows post
// them to its webhook address, and nothing told anyone to make them, so v509's "stop sending" mark never ran for a client's
// emails. Get set up now has the step, with the exact values, and shows Done only when all three have really arrived with a
// contact on them. They come to the same address as customers' messages, so the Instant replies step used to tick itself on
// any of them; it now waits for a real message. Test Academy and Other School on the client build, and Studio's own Command.
// Everything mocked in memory. Fails on v512.
import "./noon.mjs"; // 1pm in Sydney
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname, WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
const R = (p) => fs.readFileSync(new URL("../" + p, import.meta.url), "utf8");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
globalThis.caches = undefined;
const KINDS = ["email_unsubscribed", "email_complained", "email_bounced"];
const C = {}; for (const id of ["academy", "other", "older", "core", "studio"]) C[id] = { id, tok: "pit-" + id.repeat(8), loc: "loc" + id + "000001", db: { team_settings: [], team_actions: [] }, tags: {}, down: () => false };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|neq|like)\.(.*)$/s); if (!m) return true; const x = String(r[k] ?? ""); return m[1] === "eq" ? x === m[2] : m[1] === "neq" ? x !== m[2] : m[1] === "like" ? x.startsWith(m[2].replace(/\*$/, "")) : x >= m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const url = new URL(u), c = C[(url.hostname.match(/^sb-([a-z]+)\.test$/) || [])[1]];
  if (c) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"), t = c.db[path] || (c.db[path] = []), qq = decodeURIComponent(qs);
    if (c.down(m, path, qq, body)) return new Response('{"message":"upstream unavailable"}', { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = r; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { c.db[path] = t.filter((r) => !match(r, qq)); return new Response(null, { status: 204 }); }
    return Response.json([]); }
  if (url.hostname === "services.leadconnectorhq.com") { const g = Object.values(C).find((x) => String(init.headers?.Authorization || "") === "Bearer " + x.tok); let mm;
    if (!g) return new Response('{"message":"Invalid token"}', { status: 401 });
    if ((mm = url.pathname.match(/^\/contacts\/([^/]+)\/tags$/)) && m === "POST") { (g.tags[mm[1]] ||= []).push(...body.tags); return Response.json({ tags: body.tags }); }
    if (url.pathname === "/conversations/search") return Response.json({ conversations: [] });
    if ((mm = url.pathname.match(/^\/contacts\/([^/]+)$/))) return Response.json({ contact: { id: mm[1], firstName: "Pat", lastName: "Lane", tags: g.tags[mm[1]] || [] } });
    return Response.json({}); }
  if (url.hostname === "api.anthropic.com") return Response.json({ content: [{ type: "text", text: "{}" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  if (url.hostname === "api.telegram.org") return Response.json({ ok: true, result: { message_id: 1 } });
  return Response.json({}); };
const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL")) ce(...a); };

const waits = [], ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const drain = async () => { for (let i = 0; i < 30 && waits.length; i++) await Promise.allSettled(waits.splice(0)); };
for (const c of Object.values(C)) { const st = c.id === "studio";
  c.O = st ? "https://studioflowandsystems.app" : "https://command-" + c.id + ".studioflowandsystems.app";
  c.env = { COMMAND_2FA: "off", SEAL_KEY: "s".repeat(64), SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake", BRAIN_QA: "off", PHONE_NO_RETRY: "1", STUDIO_TEST_KEY: c.id + "-key", TEAM_API_KEY: c.id + "-team", SUPABASE_URL: "https://sb-" + c.id + ".test", PUBLIC_ORIGIN: c.O, GHL_TOKEN: c.tok, GHL_LOCATION_ID: c.loc, ...(st ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
  c.w = (await import((st ? W : WC) + "?" + c.id)).default;
  c.call = async (p, b) => { const r = await c.w.fetch(new Request(c.O + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { "Content-Type": "application/json", Authorization: "Bearer " + c.id + "-key" }, body: b ? JSON.stringify(b) : undefined }), c.env, ctx); const j = await r.json().catch(() => ({})); await drain(); return { s: r.status, j }; };
  c.guide = async () => (await c.call("/setup-guide?fresh=0")).j;
  c.step = async (id) => ((await c.guide()).steps || []).find((s) => s.id === id) || {};
  // what GoHighLevel's Webhook action sends: the contact's own fields, the workflow, and Custom Data under customData
  c.hookPost = async (hook, contact, event, more = {}) => { const r = await c.w.fetch(new Request(hook, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...(contact ? { contact_id: contact } : {}), first_name: "Pat", full_name: "Pat Lane", email: "pat@cust.test", workflow: { id: "wf1", name: "Stops" }, customData: event ? { event } : {}, ...more }) }), c.env, ctx); await drain(); return r.status; };
  if (!st) { await c.call("/instance", { business_name: c.id + " Pottery", owner_name: "Tess Tutor", timezone: "Australia/Sydney", colours: { primary: "#7c3aed" }, brief: "Pottery classes in Sydney for adults and kids." }); await setPlan(c.w, c.env, c.O, c.id === "core" ? "core" : "growth"); }
}
const A = C.academy, B = C.other, set = (c, k) => (c.db.team_settings.find((x) => x.key === k) || {}).value;

// 1. The step is there, says exactly what to make, and carries this Command's own address
let g = await A.guide(), s = g.steps.find((x) => x.id === "stops") || {}, inbox = g.steps.find((x) => x.id === "inbox");
const hook = inbox.hook, text = [s.title, s.why, s.how, ...(s.list || [])].join("\n");
assert(s.id && g.total === 16 && g.steps.findIndex((x) => x.id === "stops") === g.steps.indexOf(inbox) + 1, "Get set up has the unsubscribes step, right after Instant replies (16 steps)");
assert(s.hook && s.hook === hook && hook.startsWith(A.O + "/api/v1/inbox/ghl/"), "It carries this Command's own address, the same one as Instant replies");
const told = [...text.matchAll(/value (email_[a-z]+)/g)].map((x) => x[1]);
assert(told.join() === KINDS.join() && /Trigger: Email Events/.test(text) && /key event/.test(text) && ["Unsubscribed", "Complained", "Bounced"].every((x) => text.includes("set to " + x)), "It names GoHighLevel's trigger, the three events and the three values to type");
assert(/made-up contact/.test(text) && /Never pick a real customer/.test(text) && /Publish/.test(text), "It says to publish them, and to test with a made-up contact because Command marks whoever is picked");
assert(s.done === false && !s.detail && !s.manual, "Nothing has arrived: not Done, and there's no tick to skip it");
assert((await A.call("/setup-guide/tick", { id: "stops" })).s === 400, "...and it can't be ticked by hand");

// 2. What doesn't count
await A.hookPost(hook, "c-open", "email_opened"); await A.hookPost(hook, "c-click", "email_clicked");
assert((await A.step("stops")).done === false && !(await A.step("stops")).detail, "Opened and clicked emails don't count");
await A.hookPost(hook, null, "email_unsubscribed");
assert(!(await A.step("stops")).detail, "An unsubscribe with no contact on it doesn't count: Command couldn't mark anyone");
assert(await A.hookPost(A.O + "/api/v1/inbox/ghl/notthekey0000000000000000000", "c1", "email_unsubscribed") === 404 && !(await A.step("stops")).detail, "A wrong address is refused and doesn't count");

// 3. The values the step tells the owner to type really work, one at a time
const need = { email_unsubscribed: "outreach-opted-out", email_complained: "outreach-opted-out", email_bounced: "hold-do-not-send" }, words = ["unsubscribes", "spam reports", "bounces"];
for (const [i, v] of (told.length ? told : KINDS).entries()) {
  await A.hookPost(hook, "test" + i, v); s = await A.step("stops");
  assert((A.tags["test" + i] || []).includes(need[v]), v + ": Command marks the contact (" + need[v] + ")");
  const d = String(s.detail || "").split("Still to come:");
  if (i < 2) assert(s.done === false && s.checked === null && d[0].includes(words[i]) && words.slice(i + 1).every((x) => (d[1] || "").includes(x)) && !(d[1] || "").includes(words[i]), "...not Done yet: it says " + words[i] + " arrived and which are still to come");
  else assert(s.done === true && s.checked === "live" && words.every((x) => d[0].includes(x)) && !d[1], "...all three have arrived: Done, checked live");
}

// 4. None of that is a customer's message: Instant replies waits for one, and keeps it
s = await A.step("inbox"); assert(s.done === false && !s.detail, "Unsubscribes, bounces and opened emails don't tick Instant replies");
await A.hookPost(hook, "c-call", "call"); await A.hookPost(hook, "c-job", "review");
s = await A.step("inbox"); assert(s.done === false, "...nor does a finished call or a finished job");
await A.hookPost(hook, "c-msg", null, { message: { type: 2, body: "Is Thursday's class full?" } });
s = await A.step("inbox"); assert(s.done === true && /handed a message over/.test(s.detail || ""), "A customer's message does");
const at = (set(A, "inbox_log") || []).find((x) => /^Pat/.test(x.contact) && !x.event)?.at;
for (let i = 0; i < 20; i++) await A.hookPost(hook, "many" + i, "email_opened");
s = await A.step("inbox"); const log = set(A, "inbox_log") || [];
assert(s.done === true && log.length === 15 && !!at && log.some((x) => x.at === at), "...and stays Done after 20 more email events, with the log still at 15");
const sweep = (await A.call("/inbox-sweep")).j; assert(sweep.webhook_last === at, "The inbox check gives the last real message too, not the last email event");

// 5. It stays Done when the 60 days of email numbers have moved on
const D0 = Date; let shift = 0; globalThis.Date = class extends D0 { constructor(...a) { super(...(a.length ? a : [D0.now() + shift])); } static now() { return D0.now() + shift; } };
for (let i = 1; i <= 62; i++) { shift = i * 864e5; await A.hookPost(hook, "later" + i, "email_opened"); }
assert(Object.keys(set(A, "email_stats").days).length === 60 && !Object.keys(set(A, "email_stats").seen).some((k) => /unsub/.test(k)) && (await A.step("stops")).done === true, "Two months later with no new unsubscribe, it's still Done");
shift = 0;

// 6. A Command whose events already arrived before this version doesn't have to set them up again
C.older.db.team_settings.push({ key: "email_stats", value: { days: { "2026-12-01": { unsubscribed: 1, bounced: 1 }, "2026-12-03": { complained: 1 } }, recent: [], seen: { "2026-12-01|unsubscribed|k1": 1, "2026-12-01|bounced|k2": 1, "2026-12-03|complained|k3": 1, "2026-12-04|opened|k4": 1 } } });
s = await C.older.step("stops"); assert(s.done === true && /1 Dec/.test(s.detail) && /3 Dec/.test(s.detail), "Events from before this version count, with their day");
C.older.db.team_settings.find((x) => x.key === "email_stats").value.seen = { "2026-12-01|unsubscribed|?": 1, "2026-12-01|bounced|k2": 1 };
s = await C.older.step("stops"); assert(s.done === false && /bounces \(latest 1 Dec\)/.test(s.detail) && /Still to come: unsubscribes, spam reports/.test(s.detail), "...but not one that came with no contact");

// 7. Separate Commands, plans, and Studio's view
s = await B.step("stops"); assert(s.id && s.done === false && !s.detail && s.hook.startsWith(B.O) && s.hook.split("/").pop() !== hook.split("/").pop(), "Other School has its own address and none of Test Academy's events");
s = await C.core.step("stops"); assert(s.id && !s.locked && s.done === false, "The step is there on Core too: every plan sends emails");
const fleet = await (await A.w.fetch(new Request(A.O + "/api/v1/fleet/status", { headers: { Authorization: "Bearer " + A.env.FLEET_TOKEN } }), A.env, ctx)).json(), other = await (await B.w.fetch(new Request(B.O + "/api/v1/fleet/status", { headers: { Authorization: "Bearer " + B.env.FLEET_TOKEN } }), B.env, ctx)).json();
assert(fleet.setup?.total === 16 && !fleet.setup.stuck.includes("stops") && other.setup?.stuck.includes("stops") && !JSON.stringify([fleet, other]).includes(hook.split("/").pop()), "Studio's console sees which client still has it to do, never the address");
await C.studio.hookPost((await C.studio.step("inbox")).hook, "s1", "email_unsubscribed"); s = await C.studio.step("inbox");
assert(s.done === false && (C.studio.tags.s1 || []).includes("outreach-opted-out") && /unsubscribes/.test((await C.studio.step("stops")).detail || ""), "Studio's own Command the same");

// 8. The database down: the person is still marked, nothing is made up, and the guide still opens
B.down = (m, path, q) => /email_stats/.test(q);
await B.hookPost((await B.step("inbox")).hook, "b1", "email_unsubscribed"); g = await B.guide(); B.down = () => false;
assert((B.tags.b1 || []).includes("outreach-opted-out") && g.ok && g.steps.find((x) => x.id === "stops")?.done === false, "With the email numbers unreadable the person is still marked, and the step just isn't Done");

// 9. The screen: the half-done step shows what's still to come, above how to do it
const app = R("src/038-app-assets.mjs"), a0 = app.indexOf("const card0 = (x, i) =>"), a1 = app.indexOf("'<div class=\"sg-out sm\"></div></div></article>';", a0), src = app.slice(a0, a1) + "'</div></article>';return card0;";
const card = new Function("esc", "logos", "keyForm", src)((x) => String(x ?? "").replace(/</g, "&lt;"), () => "", () => "");
await B.hookPost(B.O + hook.slice(A.O.length).replace(hook.split("/").pop(), (await B.step("inbox")).hook.split("/").pop()), "b2", "email_bounced"); s = await B.step("stops");
let html = card(s, 7); assert(/told your Command about bounces/.test(html) && /Still to come: unsubscribes, spam reports/.test(html) && html.includes("email_unsubscribed") && html.includes(s.hook) && /Copy address/.test(html) && !/Checked live/.test(html), "Half done, the card shows what arrived, what's still to come, the steps and the address");
html = card(await A.step("stops"), 7); assert(/Checked live: GoHighLevel has told your Command about unsubscribes/.test(html) && !html.includes("Custom Data"), "Done, it says what was checked and folds the steps away");

// 10. The kit says it too, with the same values
const sop = R("kit/LAUNCH A CLIENT IN AN HOUR (SOP).md"), how = R("kit/HOW TO SET UP A CLIENT.txt"), guide = R("kit/CLIENT GUIDE - your Command.md"), title = "Unsubscribes, spam reports and bounces";
assert(sop.includes("**" + title + ":**") && KINDS.every((k) => sop.includes("`" + k + "`")) && /made-up contact/.test(sop), "The launch SOP has the step with the three values, and the made-up contact");
assert(/16 steps, each checked live/.test(how) && /unsubscribes and bounces webhook/.test(how), "HOW TO SET UP A CLIENT counts and names it");
assert(guide.includes("**" + title + "** step in **Settings › Get set up**"), "The client guide says which step makes it work");
console.log("\n" + n + " passed, " + bad + " failed"); process.exit(bad ? 1 : 0);
