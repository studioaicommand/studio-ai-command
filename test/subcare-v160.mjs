// v160: Sub-account care step 1 - nightly read-only health check of every client's GHL sub-account.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let seq = 0;
const DB = { team_settings: [{ key: "telegram", value: { chat_id: "42" } }], team_audit: [], team_actions: [] };
const tg = [], hits = [];
const NOW = Date.now();
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq)\.(.*)$/); return !m || String(r[k] ?? "") === m[2]; });
const CLIENT_TOK = "pit-11111111-2222-3333-4444-555555555555", BAD_TOK = "pit-99999999-2222-3333-4444-555555555555";
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("leadconnectorhq.com")) { const auth = (init.headers && (init.headers.Authorization || init.headers.authorization)) || ""; hits.push({ m, u, auth });
    if (m !== "GET") return Response.json({ error: "read only test" }, { status: 405 });
    if (auth.includes(BAD_TOK)) return Response.json({ msg: "unauthorized" }, { status: 401 });
    const client = auth.includes(CLIENT_TOK);
    if (u.includes("/locations/")) return Response.json({ location: { name: client ? "Karinya Montessori" : "Studio Flow", timezone: "Australia/Brisbane" } });
    if (u.includes("/conversations/search")) return Response.json({ conversations: client ? [
      { id: "cv1", fullName: "Jess Parent", lastMessageDirection: "inbound", unreadCount: 2, lastMessageDate: NOW - 30 * 36e5 },
      { id: "cv2", fullName: "Sam Lee", lastMessageDirection: "outbound", unreadCount: 0, lastMessageDate: NOW - 3 * 36e5 }] : [] });
    if (u.includes("/conversations/cv2/messages")) return Response.json({ messages: { messages: [{ messageType: "TYPE_SMS", status: "failed", error: "Number opted out", dateAdded: new Date(NOW - 3 * 36e5).toISOString() }] } });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: [] } });
    if (u.includes("/free-slots")) return Response.json(u.includes("calA") ? { "2026-12-08": { slots: ["a", "b"] } } : { "2026-12-08": { slots: [] }, traceId: "x" });
    if (u.includes("/calendars/")) return Response.json({ calendars: client ? [{ id: "calA", name: "School tours", isActive: true }, { id: "calB", name: "Enrolment chats", isActive: true }] : [] });
    if (u.includes("/phone-system/numbers")) return Response.json({ numbers: client ? [] : [{ phoneNumber: "+61400000000" }] });
    if (u.includes("/workflows/")) return Response.json({ workflows: client ? [{ name: "Tour reminder", status: "draft" }] : [{ name: "A", status: "published" }] });
    return Response.json({}); }
  return Response.json({}); };
globalThis.caches = undefined;
const w = (await import(W)).default;
const O = "https://studioflowandsystems.app";
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", TELEGRAM_CHAT_ID: "42", GHL_TOKEN: "pit-studio-own-token-000000000000", GHL_LOCATION_ID: "nCIlxry6eg9A3kIxjJFv", PUBLIC_ORIGIN: O };
const call = (path, b, method) => w.fetch(new Request(O + "/api/v1/team" + path, { method: method || (b ? "POST" : "GET"), headers: { "Content-Type": "application/json", Authorization: "Bearer k" }, body: b ? JSON.stringify(b) : undefined }), env, { waitUntil() {} }).then(async (r) => ({ s: r.status, j: await r.json().catch(() => ({})) }));

let x = await call("/subcare");
assert(x.j.ok && x.j.accounts.length === 1 && x.j.accounts[0].id === "self" && /calendars.readonly/.test(x.j.scopes), "Studio's own sub-account is always included, and the page lists the token permissions needed");
x = await call("/subcare/accounts", { name: "Karinya", location_id: "abcdefghij1234567890", token: "not-a-token" });
assert(x.s === 400, "Only a real private integration token is accepted");
x = await call("/subcare/accounts", { name: "Karinya", location_id: "abcdefghij1234567890", token: BAD_TOK });
assert(x.s === 400 && /didn't accept/.test(x.j.error), "A token GHL rejects isn't saved");
x = await call("/subcare/accounts", { name: "Karinya", location_id: "abcdefghij1234567890", token: CLIENT_TOK });
assert(x.j.ok && x.j.result, "A client's sub-account is added and checked straight away");
const saved = JSON.stringify(DB.team_settings.find((r) => r.key === "subcare").value);
assert(!saved.includes(CLIENT_TOK) && /sealed:v1:/.test(saved), "The client's token is sealed at rest, never stored in plain text");
const r = x.j.result, codes = r.issues.map((i) => i.code).sort().join(",");
assert(codes === "calendar,failed,phone,waiting,workflows", "It finds the five kinds of problem (" + codes + ")");
assert(/1 enquiry has been waiting.*30 hours.*Jess Parent/.test(r.issues.find((i) => i.code === "waiting").text) && r.status === "bad", "A day-old unanswered enquiry is a problem, named in plain words");
assert(/sms to Sam Lee: Number opted out/.test(r.issues.find((i) => i.code === "failed").text), "Failed messages say who and why");
assert(/Enrolment chats/.test(r.issues.find((i) => i.code === "calendar").text) && !/School tours/.test(r.issues.find((i) => i.code === "calendar").text), "Only the calendar with no free times is flagged");
assert(r.issues.every((i) => i.fix && i.fix.length > 10), "Every problem comes with how to fix it");
assert(hits.filter((h) => h.u.includes("leadconnectorhq")).every((h) => h.m === "GET"), "It only ever reads from GoHighLevel (no changes, sends or deletes)");
x = await call("/subcare");
const show = JSON.stringify(x.j);
assert(!show.includes(CLIENT_TOK) && !/sealed:v1/.test(show), "The token is never sent back to the app");
// nightly run: Telegram only for new problems
const ORD = Date; 
tg.length = 0;
x = await call("/subcare/run", {});
assert(x.j.ok && x.j.results.length === 2 && x.j.results.find((y) => y.id === "self").status === "ok", "Run now checks every account (Studio's is all good)");
const { default: _ } = { default: 0 };
const src = await (await import("fs")).promises.readFile(W, "utf8");
assert(/\["Sub-account care", (studio\()?\(\) => scTick\(e\)/.test(src) && /t\.hour !== 2/.test(src), "It runs every night at 2am");
// staff can't see client tokens or health
const mem = new Function(src.match(/function memAllowed\(role, p, m\) \{[\s\S]*?\n\}/)[0] + "; return memAllowed;")();
assert(mem("manager", "/api/v1/team/subcare", "GET") === false && mem("owner", "/api/v1/team/subcare", "GET") === true, "Only the owner can see Sub-account care");
x = await call("/subcare/accounts/" + DB.team_settings.find((r) => r.key === "subcare").value.accounts[0].id, null, "DELETE");
x = await call("/subcare");
assert(x.j.accounts.length === 1, "A client's sub-account can be removed");
const app = await (await w.fetch(new Request(O + "/app/app.js"), env, { waitUntil() {} })).text();
assert(/SUB-ACCOUNT CARE/.test(app) && /v160care\(el\)/.test(app), "Client Commands has the Sub-account care panel");
new Function(app);
console.log("v160 sub-account care: all passed");
process.exit(0);
