// v374 (SHOULD 57a): a client's Command lists what its plan can add, and the owner can ask Studio Flow to switch one
// on. The ask is saved with a checked write, travels in the fleet status, reaches Ty on Telegram once, shows in Client
// Commands, and is cleared when Studio sets the plan. Nothing switches on by itself.
// Client: the real client build (worker-client.mjs, "Test Academy"); Studio: worker.mjs. Everything mocked.
import fs from "node:fs";
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] }, "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const tg = [];
let seq = 0, failClientSave = false, failClientRead = false, failTelegram = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
let studio, client, envS, envC;
const waits = [];
const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (host === "sb-client.test" && path === "team_settings") {
      if (failClientRead && m === "GET" && q.includes("key=eq.upgrade_asks")) return new Response("down", { status: 503 });
      if (failClientSave && m === "POST" && [].concat(body || []).some((r) => r.key === "upgrade_asks")) return new Response("down", { status: 503 });
    }
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (host === "client.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.includes("api.telegram.org")) { if (failTelegram) return Response.json({ ok: false, description: "down" }, { status: 502 }); tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  if (u.includes("leadconnectorhq.com")) return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], invoices: [], total: 0 });
  return Response.json({}); };
studio = (await import(ROOT + "worker.mjs?studio57a")).default;
client = (await import(ROOT + "worker-client.mjs?client57a")).default;
const FT = "ab".repeat(24);
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: FT, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://client.test" };
const call = (w, env, origin, key) => async (path, b) => { const r = await w.fetch(new Request(origin + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const callS = call(studio, envS, "https://studioflowandsystems.app", "studio-key");
const callC = call(client, envC, "https://client.test", "client-key");
const cron = async (w, env) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now() }, env, ctx); await Promise.all(waits); };
const askRec = () => (DBS["sb-client.test"].team_settings.find((r) => r.key === "upgrade_asks") || {}).value;
const watchDue = () => { const w = DBS["sb-studio.test"].team_settings.find((r) => r.key === "fleet_fair_use_alerts"); if (w) w.value.checked_at = new Date(Date.now() - 55 * 6e4).toISOString(); };

await callC("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", location: "Sydney NSW", modules: {} });

// Core (no plan set): the Growth plan, Multi-location, and each feature as a single add-on
let x = await callC("/api/v1/team/upgrades");
assert(x.s === 200 && x.j.ok && x.j.plan === "core", "A client on Core gets its upgrade list (old code: not part of this Command)");
const ids = (j) => (j.items || []).map((i) => i.id);
assert(ids(x.j).includes("plan:growth") && ids(x.j).includes("plan:multi"), "Core sees the Growth and Multi-location plans");
assert(["phone", "missed_calls", "winback", "sources", "biz_updates", "team_leader", "locations"].every((f) => ids(x.j).includes("addon:" + f)), "Core sees every feature it hasn't got as a single add-on");
assert(!ids(x.j).some((i) => i.startsWith("extra:")) && x.j.everything === false, "Core isn't told it has everything");
assert(x.j.items.every((i) => i.label && i.why && i.asked_at === null), "Each upgrade has plain words and nothing asked yet");
const txt = JSON.stringify(x.j);
assert(!/\bTy\b|Brazel|Growth Pack|Leak Report|studioflowandsystems/.test(txt), "The list names nothing of Studio's own");
assert(/Nothing switches on or is charged by itself/.test(x.j.note), "The list says nothing switches on or is charged by itself");

// Asking
x = await callC("/api/v1/team/upgrades/ask", { id: "nope" });
assert(x.s === 400 && !askRec(), "An upgrade that isn't on the list is refused and nothing is saved");
x = await callC("/api/v1/team/upgrades/ask", { id: "extra:ai_pack" });
assert(x.s === 400 && !askRec(), "An upgrade the plan doesn't offer is refused");
failClientSave = true;
x = await callC("/api/v1/team/upgrades/ask", { id: "plan:growth" });
failClientSave = false;
assert(x.s === 503 && !x.j.ok && /Nothing was sent/.test(x.j.error) && !askRec(), "When the database won't save the ask, the owner is told and nothing is waiting");
x = await callC("/api/v1/team/upgrades/ask", { id: "plan:growth" });
assert(x.s === 200 && x.j.ok && !x.j.already && /Nothing switches on or is charged/.test(x.j.message), "The owner asks for Growth");
assert(askRec().asks.length === 1 && askRec().asks[0].item === "plan:growth", "The ask is saved on the client's own Command");
x = await callC("/api/v1/team/upgrades/ask", { id: "plan:growth" });
assert(x.j.ok && x.j.already && askRec().asks.length === 1, "Asking again doesn't make a second ask");
failClientRead = true;
x = await callC("/api/v1/team/upgrades/ask", { id: "addon:phone" });
failClientRead = false;
assert(x.s === 503 && askRec().asks.length === 1, "When earlier asks can't be read, a new ask is refused and the old one is kept");
x = await callC("/api/v1/team/upgrades");
assert(x.j.items.find((i) => i.id === "plan:growth").asked_at && !x.j.items.find((i) => i.id === "addon:phone").asked_at, "The list shows Growth as asked, the rest not");
// Nothing switched on by the ask
x = await callC("/api/v1/team/winback");
assert(x.s === 403 && x.j.plan_needed === "growth", "Asking switches nothing on: win-back is still Growth-only");

// A junk ask written into the client's database never reaches Ty
askRec().asks.push({ id: "deadbeef-0000", item: "addon:<b>free</b>", at: new Date().toISOString() });

// Only the owner
const srcC = fs.readFileSync(ROOT + "worker-client.mjs", "utf8");
const memAllowed = new Function(srcC.match(/function memAllowed\([\s\S]*?\n}/)[0] + ";return memAllowed;")();
assert(memAllowed("owner", "/api/v1/team/upgrades", "GET") && memAllowed("owner", "/api/v1/team/upgrades/ask", "POST"), "The owner can see and ask");
assert(["manager", "support", "staff"].every((r) => !memAllowed(r, "/api/v1/team/upgrades", "GET") && !memAllowed(r, "/api/v1/team/upgrades/ask", "POST") && !memAllowed(r, "/api/v1/team//upgrades/ask", "POST")), "Managers, staff and support can't see upgrades or ask for one");

// Studio hears about it once
const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://client.test", t: FT, b: "Test Academy" })).toString("base64url");
x = await callS("/api/v1/team/fleet/add", { code });
assert(x.j.ok, "Studio connects Test Academy's Command");
x = await callS("/api/v1/team/fleet");
const item = x.j.items[0];
assert(item.upgrade_asks.length === 1 && item.upgrade_asks[0].label === "Growth plan" && item.upgrade_asks[0].item === "plan:growth", "Client Commands lists the ask (the junk one is left out)");
tg.length = 0; failTelegram = true;
await cron(studio, envS);
failTelegram = false;
assert(!tg.some((t) => /asked to switch on/.test(t)), "With Telegram down nothing went out");
watchDue();
await cron(studio, envS);
const sent = tg.filter((t) => /asked to switch on/.test(t));
assert(sent.length === 1 && /^9:/.test(sent[0]) && /Test Academy asked to switch on Growth plan/.test(sent[0]) && /Nothing changes until you set it/.test(sent[0]), "Next hour Ty is told once, on Studio's own chat");
assert(!sent.join("").includes("<b>free"), "The junk ask never reaches Ty");
assert(!tg.some((t) => /^7:/.test(t) && /asked to switch on/.test(t)), "The client's own Telegram isn't sent Studio's note");
watchDue(); tg.length = 0;
await cron(studio, envS);
assert(!tg.some((t) => /asked to switch on/.test(t)), "The same ask isn't sent again");

// Studio sets Growth: the ask is answered and cleared, and the list moves on
x = await callS("/api/v1/team/fleet/" + item.id + "/plan", { tier: "growth" });
assert(x.j.ok && x.j.tier === "growth", "Studio sets the Growth plan with the plan picker");
x = await callC("/api/v1/team/upgrades");
assert(x.j.plan === "growth" && ids(x.j).join(",") === "plan:multi,addon:locations", "On Growth the list is Multi-location and what's left");
assert(!askRec().asks.some((a) => a.item === "plan:growth"), "The answered ask is cleared");
x = await callS("/api/v1/team/fleet");
assert(x.j.items[0].upgrade_asks.length === 0, "Client Commands shows nothing waiting");

// Multi-location: everything, plus extra AI packs and website care
x = await callS("/api/v1/team/fleet/" + item.id + "/plan", { tier: "multi" });
x = await callC("/api/v1/team/upgrades");
assert(x.j.plan === "multi" && x.j.everything === true && ids(x.j).join(",") === "extra:ai_pack,extra:website_care", "Multi-location has everything and sees extra AI packs and website care");
x = await callC("/api/v1/team/upgrades/ask", { id: "extra:website_care" });
assert(x.j.ok, "A Multi-location owner can ask for website care");
watchDue(); tg.length = 0;
await cron(studio, envS);
assert(tg.filter((t) => /Test Academy asked to switch on Website care/.test(t)).length === 1, "Ty is told about the website care ask");

// Studio's own Command has no upgrades
x = await callS("/api/v1/team/upgrades");
assert(x.s === 404 && !x.j.ok, "Studio's own Command has no upgrade list");
x = await callS("/api/v1/team/upgrades/ask", { id: "plan:growth" });
assert(x.s === 404, "and nothing to ask for");
console.log("upgrades 57a: all passed");
