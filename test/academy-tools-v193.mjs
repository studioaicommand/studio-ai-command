// v193 Test Academy: a client's AI team is never offered Studio's prospecting/demo tools (and can't run them), and a
// client email sent before the profile is loaded is never signed as Ty / Studio Flow.
import fs from "node:fs";
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const src = fs.readFileSync(W, "utf8");
const grab = (re) => { const m = src.match(re); assert(m, "found " + re); return m[0]; };
const fn = new Function(grab(/function calIsClient[\s\S]*?\n}/) + "\n" + grab(/var STUDIO_ONLY_TOOLS = new Set\(\[[^\]]*\]\);/) + "\nreturn { calIsClient, STUDIO_ONLY_TOOLS };")();
const client = { FLEET_TOKEN: "x", PUBLIC_ORIGIN: "https://academy.test" }, studio = { PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
assert(fn.calIsClient(client) && !fn.calIsClient(studio) && !fn.calIsClient({ FLEET_TOKEN: "x", PUBLIC_ORIGIN: "https://studioflowandsystems.app" }), "Client copies are told apart from Studio's own Command");
for (const t of ["outreach_snapshot", "call_list", "start_clinic_hunt", "build_website_demo", "propose_campaign_enrol", "query_prospects"]) assert(fn.STUDIO_ONLY_TOOLS.has(t), "Studio-only tool: " + t);
for (const t of ["ghl_search_contacts", "propose_ghl_sms", "ghl_list_appointments", "get_mission_progress"]) assert(!fn.STUDIO_ONLY_TOOLS.has(t), "Client keeps: " + t);
assert(/if \(client193 && STUDIO_ONLY_TOOLS\.has\(n\)\) return false;/.test(src) && /STUDIO_ONLY_TOOLS\.has\(name\) && typeof calIsClient === "function" && calIsClient\(env\)\) return \{ error:/.test(src), "Hidden from the client's agents and refused if called");
// A client's email, sent from a cold start, is in the client's brand, never signed as Ty or Studio Flow
const DB = { team_settings: [], team_actions: [] }; const mails = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb-academy.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (/\/contacts\/c1(\?|$)/.test(u) && m === "GET") return Response.json({ contact: { id: "c1", firstName: "Sam", tags: [] } }); // v315 R26b: a customer send checks the contact right before it goes
  if (u.includes("/conversations/messages") && m === "POST") { mails.push(body); return Response.json({ messageId: "m1" }); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W + "?cold")).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "g", GHL_LOCATION_ID: "l", PUBLIC_ORIGIN: "https://academy.test" };
const call = async (path, b) => { const r = await w.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer k", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const ri = await call("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", colours: { primary: "#0f766e" }, modules: {} });
DB.team_actions.push({ id: "e1", type: "ghl_email", status: "pending", title: "Email Sam", params: { contact_id: "c1", subject: "Your course", body: "Hi Sam,\n\nThe course starts Monday." }, created_at: new Date().toISOString() });
const w2 = (await import(W + "?cold2")).default; // a fresh worker instance: nothing cached
const r2 = await w2.fetch(new Request("https://academy.test/api/v1/team/actions/e1/approve", { method: "POST", headers: { Authorization: "Bearer k", "Content-Type": "application/json" }, body: "{}" }), env, { waitUntil() {} });
const html = JSON.stringify(mails[0] || {});
assert(r2.status === 200 && mails.length === 1, "The approved email is sent");
assert(!/Ty Brazel|Studio Flow|studioflowandsystems\.com/.test(html) && /Test Academy/.test(html), "It's in Test Academy's brand, never signed as Ty or Studio Flow");
console.log("academy tools: all passed");
