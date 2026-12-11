// v257 Test Academy: a client's Command chat speaks from the client's own place, not Brisbane (SHOULD 52e, first part).
// - The identity line Studio wrote ("head of his AI executive team at Studio Flow & Systems (Brisbane)") becomes
//   "head of the AI executive team at Test Academy (<their place>)": the location the owner gave, else the city of
//   their time zone. Never "(Brisbane)" and never "his" for a client owner.
// - Command's web search looks from the client's own city and time zone.
// - Studio's own Command is unchanged (Brisbane, Ty's wording).
// - Each Command's prompt stays in its own copy: no client's name or place reaches another.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };

const HOSTS = ["syd", "per", "fre", "studio"];
const DBS = Object.fromEntries(HOSTS.map((h) => ["sb-" + h + ".test", { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }]));
const asks = Object.fromEntries(HOSTS.map((h) => [h, []])); let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) return Response.json({ conversations: [], contacts: [], messages: [], calendars: [] });
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) { const k = String(init.headers?.["x-api-key"] || ""); const h = HOSTS.find((x) => k.endsWith("-" + x)); if (h && body) asks[h].push(body); return Response.json({ content: [{ type: "text", text: "All quiet. Nothing waiting." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  if (u.includes("api.openai.com")) return Response.json({});
  return Response.json({}); };
globalThis.caches = undefined;

const W_ = {}, ENV = {};
for (const h of HOSTS) {
  W_[h] = (await import(W + "?place-" + h)).default;
  ENV[h] = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "key-" + h, SEAL_KEY: (h === "studio" ? "b" : "a").repeat(64), SUPABASE_URL: "https://sb-" + h + ".test", SUPABASE_SECRET_KEY: "fake-s", ANTHROPIC_API_KEY: "fake-a-" + h, TELEGRAM_BOT_TOKEN: "fake-tg", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + h, PUBLIC_ORIGIN: h === "studio" ? "https://studioflowandsystems.app" : "https://" + h + ".academy.test", ...(h === "studio" ? {} : { FLEET_TOKEN: "ab".repeat(24) }) };
}
const call = async (h, path, b) => { waits.length = 0; const r = await W_[h].fetch(new Request(ENV[h].PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + ENV[h].STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), ENV[h], ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };

assert((await call("syd", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} })).s === 200, "Test Academy (no time zone, so Sydney; no location) is set up");
assert((await call("per", "/api/v1/team/instance", { business_name: "Test Academy Perth", owner_name: "Pat Perth", owner_first: "Pat", timezone: "Australia/Perth", modules: {} })).s === 200, "Test Academy Perth (Australia/Perth, no location) is set up");
assert((await call("fre", "/api/v1/team/instance", { business_name: "Test Academy Fremantle", owner_name: "Fran Free", owner_first: "Fran", timezone: "Australia/Perth", location: "Fremantle WA", modules: {} })).s === 200, "Test Academy Fremantle (Perth zone, location Fremantle WA) is set up");

const chat = async (h) => { asks[h].length = 0; const r = await call(h, "/api/v1/operator/chat", { message: "Anything waiting for me?" }); const b = asks[h].find((x) => Array.isArray(x.tools) && x.tools.some((t) => t.name === "web_search")); return { r, b, sys: b ? JSON.stringify(b.system) : "", loc: b ? (b.tools.find((t) => t.name === "web_search") || {}).user_location : null }; };

// 1. Sydney Test Academy
const syd = await chat("syd");
assert(syd.r.s === 200 && syd.b, "Test Academy's Command chat answers and asks the AI with its web search tool");
assert(!/\(Brisbane\)/.test(syd.sys), "Its prompt never says '(Brisbane)'");
assert(/head of the AI executive team at Test Academy \(Sydney\)/.test(syd.sys), "Its identity line names Test Academy in Sydney (the city of its own time zone)");
assert(!/\bhis AI executive team\b/.test(syd.sys), "…and never calls the client owner 'his'");
assert(syd.loc && syd.loc.city === "Sydney" && syd.loc.timezone === "Australia/Sydney" && syd.loc.country === "AU", "Its web search looks from Sydney (" + JSON.stringify(syd.loc) + ")");

// 2. Perth, no location: the zone's city
const per = await chat("per");
assert(/Test Academy Perth \(Perth\)/.test(per.sys) && !/\(Brisbane\)|\(Sydney\)/.test(per.sys), "Test Academy Perth's identity line says Perth");
assert(per.loc && per.loc.city === "Perth" && per.loc.timezone === "Australia/Perth", "Its web search looks from Perth (" + JSON.stringify(per.loc) + ")");

// 3. A location the owner gave wins in the prompt; search still uses the zone's city and zone
const fre = await chat("fre");
assert(/Test Academy Fremantle \(Fremantle WA\)/.test(fre.sys) && !/\(Brisbane\)/.test(fre.sys), "Test Academy Fremantle's identity line uses the location the owner gave");
assert(fre.loc && fre.loc.timezone === "Australia/Perth", "Its web search uses its own time zone");

// 4. Studio's own Command is unchanged
const st = await chat("studio");
assert(st.r.s === 200 && st.b, "Studio's Command chat answers");
assert(/head of his AI executive team at Studio Flow & Systems \(Brisbane\)/.test(st.sys), "Studio's identity line is unchanged (Ty's team, Brisbane)");
assert(st.loc && st.loc.city === "Brisbane" && st.loc.timezone === "Australia/Brisbane" && st.loc.country === "AU", "Studio's web search still looks from Brisbane");

// 5. Data separation: no copy's prompt carries another client's name or place
assert(!/Test Academy/.test(st.sys), "Studio's prompt never carries a client's name");
assert(!/Perth|Fremantle/.test(syd.sys) && !/Fremantle/.test(per.sys) && !/Test Academy Perth/.test(fre.sys), "No client's prompt carries another client's name or place");
console.log("academy-command-place-v257: all passed");
