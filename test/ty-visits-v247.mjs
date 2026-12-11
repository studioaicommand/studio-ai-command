// v247 Ty's own visits never trigger "they opened it": a signed-in visit leaves the lasting Ty mark (so a tap from
// Telegram/Messages, which can't carry the strict sign-in cookie, still counts as Ty), and a phone or computer he has
// used signed in is remembered by its address for 30 days. A real visitor from anywhere else still alerts.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const NOW = Date.parse("2026-11-16T00:00:00Z"); const RealDate = Date;
globalThis.Date = class extends RealDate { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const DB = { team_settings: [{ key: "telegram", value: { chat_id: 42 } }], team_actions: [], team_audit: [], agent_demos: [], agent_prospects: [] };
let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "or", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|neq|like)\.(.*)$/); if (!m) return true; const val = String((k.includes("->>") ? (r[k.split("->>")[0]] || {})[k.split("->>")[1]] : r[k]) ?? ""); if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "like") return val.includes(m[2].replace(/\*/g, "")); return true; });
const tgs = [], ghl = [];
const CONVS = [
  { id: "cv1", contactId: "c1", contactName: "Jess", lastMessageDirection: "inbound", lastMessageDate: NOW - 30 * 6e4 },
  { id: "cv2", contactId: "c2", contactName: "Tom", lastMessageDirection: "outbound", lastMessageDate: NOW - 20 * 6e4 },
  { id: "cv3", contactId: "c3", contactName: "Old", lastMessageDirection: "inbound", lastMessageDate: NOW - 5 * 864e5 },
  { id: "cv4", contactId: "c4", contactName: "Just now", lastMessageDirection: "inbound", lastMessageDate: NOW - 30e3 }
];
globalThis.fetch = async (u, init = {}) => { u = String(u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : init.body; } catch { body = init.body; }
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []);
    if (m === "GET") return Response.json(t.filter((r) => match(r, decodeURIComponent(qs))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RealDate(NOW).toISOString(), ...r })); for (const r of rows) { const i = r.key ? t.findIndex((x) => x.key === r.key) : -1; if (i >= 0) t[i] = r; else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, decodeURIComponent(qs))); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); } return Response.json([]); }
  if (u.includes("api.telegram.org")) { tgs.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 900 + tgs.length } }); }
  if (u.includes("leadconnectorhq.com")) { ghl.push({ u, m, body });
    if (u.includes("/conversations/search?") && u.includes("contactId=")) { const cid = new URL(u).searchParams.get("contactId"); return Response.json({ conversations: [{ id: "h-" + cid }] }); }
    if (u.includes("/conversations/search?")) return Response.json({ conversations: CONVS });
    if (/\/conversations\/h-[^/]+\/messages/.test(u)) return Response.json({ messages: { messages: [{ id: "m1", direction: "inbound", body: "hi", messageType: "TYPE_SMS", dateAdded: new RealDate(NOW - 36e5).toISOString() }, { id: "m2", direction: "outbound", userId: "u1", body: "hello", messageType: "TYPE_SMS", dateAdded: new RealDate(NOW - 35e5).toISOString() }] } });
    if (u.includes("/contacts/upsert")) return Response.json({ contact: { id: "c_" + body.email.split("@")[0] } });
    return Response.json({ messageId: "x" }); }
  return new Response("{}", { status: 404 }); };
const w = (await import(W)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "k", SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", SUPABASE_SERVICE_ROLE_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc" };
const waits = []; const ctx = { waitUntil: (p) => waits.push(p) }; const flush = async () => { while (waits.length) await waits.shift(); };
const call = async (path, b) => { const r = await w.fetch(new Request("https://studioflowandsystems.app/api/v1/team" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer k", "content-type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await flush(); return { s: r.status, j: await r.json().catch(() => ({})) }; };

const k = await crypto.subtle.importKey("raw", new TextEncoder().encode("k|ty-v101"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const MARK = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode("ty"))).slice(0, 8), (b) => b.toString(16).padStart(2, "0")).join("");
const sk = await crypto.subtle.importKey("raw", new TextEncoder().encode("k|two-step-v1"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
const exp = NOW + 36e5;
const sig = Array.from(new Uint8Array(await crypto.subtle.sign("HMAC", sk, new TextEncoder().encode("s|" + exp + "|1"))), (b) => b.toString(16).padStart(2, "0")).join("").slice(0, 40);
const SESSION = "sfcs=s1." + exp + ".1." + sig;
const open = async (path, headers = {}) => { const res = await w.fetch(new Request("https://studioflowandsystems.app" + path, { headers: { "user-agent": "Mozilla/5.0 (iPhone)", ...headers } }), env, ctx); await flush(); return { s: res.status, h: res.headers, t: await res.text() }; };
const HOME = "203.0.113.50", PHONE6 = "2001:db8:abcd:12:1111:2222:3333:4444", STRANGER = "198.51.100.7";

// 1. Signed in on the Mac: opening Command leaves the lasting mark and remembers the address
let t0 = tgs.length;
let o = await open("/demo/karinya", { Cookie: SESSION, "CF-Connecting-IP": HOME });
assert(o.s === 200 && tgs.length === t0, "Signed in: opening a demo never alerts");
const ck = o.h.get("set-cookie") || "";
assert(new RegExp("sfty=" + MARK).test(ck) && /SameSite=Lax/.test(ck) && /Max-Age=31536000/.test(ck), "A signed-in visit also leaves the year-long Ty mark (which travels with taps from Telegram and Messages)");
assert(DB.team_settings.some((s) => s.key === "ty_ips" && s.value[HOME]), "The address Ty used signed in is remembered");

// 2. Tap from Telegram on the same Mac: the strict sign-in cookie isn't sent, the Ty mark is
o = await open("/demo/karinya", { Cookie: ck.split(";")[0], "CF-Connecting-IP": "192.0.2.9" });
assert(tgs.length === t0 && /not tracked/.test(o.t), "Tapped from Telegram (no sign-in cookie): the Ty mark still says it's Ty, no alert");

// 3. A browser Ty never signed in on, on his home Wi-Fi: recognised by address
globalThis.__sfTyIps = null;
o = await open("/demo/karinya", { "CF-Connecting-IP": HOME });
assert(tgs.length === t0, "Another browser on Ty's own Wi-Fi: no alert");

// 4. Phone on mobile data (IPv6 changes within its /64): signed in once, then a plain link later
await open("/command", { Cookie: SESSION, "CF-Connecting-IP": PHONE6 });
globalThis.__sfTyIps = null;
o = await open("/demo/karinya", { "CF-Connecting-IP": "2001:db8:abcd:12:9999:8888:7777:6666" });
assert(tgs.length === t0, "Ty's phone on mobile data (same network block, different address): no alert");

// 5. A real visitor from anywhere else still alerts, and a forged session cookie doesn't help
o = await open("/demo/karinya", { "CF-Connecting-IP": STRANGER, Cookie: "sfcs=s1." + exp + ".1." + "0".repeat(40) });
assert(tgs.length === t0 + 1 && /just opened their website demo/.test(tgs.at(-1)), "The real business (another address, no mark) still triggers the alert");
assert(!DB.team_settings.find((s) => s.key === "ty_ips").value[STRANGER], "A visitor with a fake sign-in cookie is never remembered as Ty");

// 6. Old addresses expire after 30 days
const v = DB.team_settings.find((s) => s.key === "ty_ips").value; v[HOME] = NOW - 31 * 864e5; globalThis.__sfTyIps = null;
o = await open("/demo/midtown-barbershop", { "CF-Connecting-IP": HOME, "user-agent": "Mozilla/5.0 (Macintosh)" });
assert(tgs.length === t0 + 2, "An address not used signed in for over 30 days counts as a visitor again");
console.log("ty visits v247: all passed");
