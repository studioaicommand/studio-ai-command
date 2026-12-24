// v474 (SHOULD 100, QA 25 Dec): a client's GoHighLevel key needs the right permissions, and the setup kit only asked for
// "their token and location ID", so a key missing Invoices was found out when the hourly run failed.
// One list (GHL_PERMS in src/041-team-api.mjs) is now the Get set up step, the live check and the kit's list:
//  - the step lists every permission; the SOP lists the same ones by GoHighLevel's own scope names
//  - every GoHighLevel call in a client's Command is covered by a line in that list (a new kind of call fails here)
//  - Get set up reads one thing of each kind and names what the key is missing; only a clear "not allowed" counts,
//    never an outage, an empty account, or something the client's plan doesn't use
//  - Studio's console gets the permission names only; nothing is ever written to GoHighLevel
// Client build (worker-client.mjs, Test Academy, everything mocked). Fails on v473: the step names four and checks two.
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

// Which permission each GoHighLevel call needs (GoHighLevel's public scope list, docs/oauth/Scopes.md; reading a
// conversation's messages and the Voice AI call log are from their endpoint pages)
const NEED = [
  [/^\/contacts\/[^/]+\/workflow/, "contacts.write"], [/^\/contacts\/search/, "contacts.readonly"], [/^\/contacts/, "contacts"],
  [/^\/conversations\/messages/, "conversations/message.write"], [/^\/conversations\/[^/]+\/messages/, "conversations/message.readonly"], [/^\/conversations/, "conversations"],
  [/^\/calendars\/events/, "calendars/events"], [/^\/calendars/, "calendars"], [/^\/opportunities/, "opportunities"],
  [/^\/products\/[^/]+\/price/, "products/prices"], [/^\/products/, "products"], [/^\/invoices/, "invoices"], [/^\/workflows/, "workflows"],
  [/^\/locations\/[^/]+\/customFields/, "locations/customFields"], [/^\/locations\/[^/]+\/tags/, "locations/tags"], [/^\/voice-ai\/dashboard/, "voice-ai-dashboard"], [/^\/users/, "users"]
];
const needOf = (method, path) => { const n = NEED.find(([re]) => re.test(path)); if (!n) return null; return /\.(readonly|write)$/.test(n[1]) ? n[1] : n[1] + (method === "GET" ? ".readonly" : ".write"); };

const LOC = "loc-academy", TOK = "pit-academy-fake", FT = "cd".repeat(24);
let DENY = new Set(), DOWN = new Set(), EMPTY = false, BAD_KEY = false, WF_OFF = false, seq = 0;
const DB = { team_settings: [] }, ghl = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^eq\.(.*)$/); return !m || String(r[k] ?? "") === m[1]; });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { const i = path === "team_settings" ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.startsWith("https://services.leadconnectorhq.com")) {
    const p = u.replace("https://services.leadconnectorhq.com", ""), path = p.split("?")[0], scope = needOf(m, path);
    ghl.push({ m, p, scope });
    if (BAD_KEY) return Response.json({ message: "Invalid Private Integration token" }, { status: 401 });
    if (DOWN.has(scope)) return Response.json({ message: "Service unavailable" }, { status: 503 });
    if (DENY.has(scope)) return Response.json({ statusCode: 401, message: "The token is not authorized for this scope." }, { status: 401 });
    if (WF_OFF && /^\/workflows/.test(path)) return Response.json({ message: "WORKFLOW_API_NOT_ENABLED_FOR_LOCATION" }, { status: 403 });
    if (EMPTY) return Response.json({ contacts: [], conversations: [], calendars: [], products: [], invoices: [], workflows: [], pipelines: [], tags: [], customFields: [] });
    return Response.json({ contacts: [{ id: "c1" }], conversations: [{ id: "cv1" }], calendars: [{ id: "cal1", isActive: true, name: "Trial" }], events: [], products: [{ _id: "pr1" }], prices: [], invoices: [], workflows: [], pipelines: [], tags: [], customFields: [], callLogs: [], messages: { messages: [] } }); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const waits = [], ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const w = (await import(ROOT + "worker-client.mjs?perms100")).default;
const O = "https://academy.test";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: FT, SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", GHL_TOKEN: TOK, GHL_LOCATION_ID: LOC, PUBLIC_ORIGIN: O };
const go = async (path, b, key = "academy-key") => { const r = await w.fetch(new Request(O + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.allSettled(waits.splice(0)); const t = await r.text(); let j = {}; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
// "Check again" after the 10 minutes the last check is kept for
const recheck = async () => { const g = DB.team_settings.find((x) => String(x.key).endsWith("setup_guide")); if (g) g.value = { ...g.value, live_at: 0 }; ghl.length = 0; const x = await go("/api/v1/team/setup-guide"); assert(x.s === 200 && x.j.ok, "(Get set up checked again)"); return x.j.steps.find((s) => s.id === "ghl"); };

let r = await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", apply_template: true, modules: {} });
assert(r.s === 200, "Test Academy client copy is set up");
await setPlan(w, env, O, "growth");

// 1. The step lists every permission, and the kit lists the same ones
let g = await recheck();
const listed = new Set((g.list || []).flatMap((t) => t.match(/[a-zA-Z/-]+\.(?:readonly|write)\b/g) || []));
assert((g.list || []).length >= 13 && listed.has("invoices.readonly") && listed.has("products/prices.write") && listed.has("workflows.readonly"), "the GoHighLevel step lists every permission to tick, by GoHighLevel's own name (" + listed.size + " ticks)");
const sop = fs.readFileSync(ROOT + "kit/LAUNCH A CLIENT IN AN HOUR (SOP).md", "utf8");
const inSop = new Set(sop.match(/`[a-zA-Z/-]+\.(?:readonly|write)`/g)?.map((x) => x.slice(1, -1)) || []);
assert(inSop.size > 0 && [...listed].every((x) => inSop.has(x)) && [...inSop].every((x) => listed.has(x)), "the setup kit's SOP lists exactly the same permissions as the app");
assert(/SOP, under\s+GoHighLevel/.test(fs.readFileSync(ROOT + "kit/HOW TO SET UP A CLIENT.txt", "utf8")), "...and the kit's instructions point to that list where they ask for the token");

// 2. Every GoHighLevel call a client's Command can make is covered by the list. Not covered on purpose: sending an
// invoice and looking up who sends it (Money, which is off on every client's Command).
const code = fs.readFileSync(ROOT + "worker-client.mjs", "utf8"), MONEY_ONLY = new Set(["invoices.write", "users.readonly"]);
const calls = [...code.matchAll(/\breq\(env, *"(GET|POST|PUT|DELETE)", *[`"](\/[^`"]*)[`"]((?: \+ [^,;]{0,120})?)/g)].map((c) => [c[1], (c[2] + c[3].replace(/ \+ "(\/[^"?]*)[^"]*"/g, "$1").replace(/ \+ [^/]+/g, "X")).replace(/\$\{[^}]*\}+/g, "X").split("?")[0]]);
assert(calls.length > 50, "(" + calls.length + " GoHighLevel calls found in the client build)");
const uncovered = calls.map(([m, p]) => [m, p, needOf(m === "POST" && /^\/contacts\/search/.test(p) ? "GET" : m, p)]).filter(([, , n]) => !n || (!listed.has(n) && !MONEY_ONLY.has(n)));
assert(!uncovered.length, "every GoHighLevel call in a client's Command has its permission in the list" + (uncovered.length ? ": " + JSON.stringify(uncovered.slice(0, 5)) : ""));

// 3. A key with everything: nothing is missing, and only reads were made
assert(g.done && !g.missing, "a key with every permission: the step is Done and nothing is said to be missing");
assert(ghl.length >= 13 && ghl.every((x) => x.m === "GET"), "the check only reads, nothing is changed in GoHighLevel");
const seen = new Set(ghl.map((x) => x.scope));
assert([...listed].filter((x) => x.endsWith(".readonly")).every((x) => seen.has(x)), "...and it tries every permission to view on the list");

// 4. Each one missing is named, on its own
const NAMES = { "conversations/message.readonly": "Conversation messages", "calendars.readonly": "Calendars", "calendars/events.readonly": "Calendar events", "opportunities.readonly": "Opportunities", "locations/customFields.readonly": "Custom fields", "locations/tags.readonly": "Tags", "workflows.readonly": "Workflows", "products.readonly": "Products", "products/prices.readonly": "Product prices", "invoices.readonly": "Invoices", "voice-ai-dashboard.readonly": "Voice AI dashboard" };
for (const [scope, name] of Object.entries(NAMES)) { DENY = new Set([scope]); g = await recheck(); assert(JSON.stringify(g.missing) === JSON.stringify([name]), "a key without " + scope + " is told: missing " + name); }
DENY = new Set(["invoices.readonly", "workflows.readonly"]); g = await recheck();
assert(g.done && g.missing.join(", ") === "Workflows, Invoices", "two missing are both named, and the working connection still shows Done");
let st = await go("/api/v1/fleet/status", null, FT);
assert(JSON.stringify(st.j.setup?.ghl_missing) === JSON.stringify(["Workflows", "Invoices"]), "Studio's console gets the names of the missing permissions");
assert(!st.t.includes(TOK) && !st.t.includes("not authorized"), "...never the key or GoHighLevel's own error text");

// 5. Not the plan, not missing
await setPlan(w, env, O, "core"); DENY = new Set(["invoices.readonly", "voice-ai-dashboard.readonly"]); g = await recheck();
assert(!g.missing, "a Core client isn't told off about invoices or the phone receptionist, which their plan doesn't use");
await setPlan(w, env, O, "growth");

// 6. Trouble at GoHighLevel, an empty account or a switched-off Workflows API is never called a missing permission
DENY = new Set(); DOWN = new Set(["invoices.readonly", "products.readonly", "calendars.readonly"]); g = await recheck();
assert(g.done && !g.missing, "GoHighLevel answering 503 is not a missing permission");
DOWN = new Set(); EMPTY = true; g = await recheck();
assert(g.done && !g.missing, "a brand new account with nothing in it isn't told anything is missing");
EMPTY = false; WF_OFF = true; g = await recheck();
assert(g.done && !g.missing, "GoHighLevel's Workflows API being off for the account isn't blamed on the key");
WF_OFF = false; BAD_KEY = true; g = await recheck();
assert(!g.done && !g.missing, "a key GoHighLevel refuses altogether isn't Done, and isn't said to be missing 13 permissions");
st = await go("/api/v1/fleet/status", null, FT);
assert(st.j.setup && !("ghl_missing" in st.j.setup), "with nothing known to be missing, Studio's console gets no such line");

// 7. Pasting a key: a key that works but can't read contacts or conversations is told which
const paste = { kind: "ghl", token: "pit-new-fake", location_id: "AbCdEf1234567890" };
BAD_KEY = false; DENY = new Set(["conversations.readonly"]); r = await go("/api/v1/team/setup-guide/key", paste);
assert(r.s === 400 && /isn't allowed to read Conversations\./.test(r.j.error), "a pasted key without Conversations is refused, and says so by name");
BAD_KEY = true; r = await go("/api/v1/team/setup-guide/key", paste);
assert(r.s === 400 && /didn't accept that token for that Location ID/.test(r.j.error), "a key GoHighLevel doesn't know still says it wasn't accepted");
BAD_KEY = false; DENY = new Set(["invoices.readonly"]); r = await go("/api/v1/team/setup-guide/key", paste);
assert(r.s === 200 && r.j.ok, "a key missing only Invoices still connects (Get set up then names it)");

// 8. The screens say it
const js = (await go("/app/app.js")).t;
assert(js.includes("This key is missing: ") && js.includes("Every permission Command needs") && js.includes("The key is missing: "), "Get set up and Connections show what the key is missing, with the full list");
console.log("\nghl-permissions-100-v474 passed");
