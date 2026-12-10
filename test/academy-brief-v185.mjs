// v185 Test Academy: the client's morning brief is about their business (bookings today, messages, replies waiting,
// tasks), addressed to the owner, with none of Studio's outreach, call lists, demos, hunts or Ty.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const STUDIO_IDS = ["tfzrthnax3Ldpncejghq", "letd3kiR8QpsaVL6SXkJ", "HIEyBHL0FJ5rzvGOpLA5"];
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const ghl = [], tg = []; let seq = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    ghl.push(u);
    if (/\/calendars\/\?/.test(u)) return Response.json({ calendars: [{ id: "acadIntro01", name: "Intro meditation class", isActive: true }, { id: "acadRetreat2", name: "Retreat info call", isActive: true }, { id: "oldOff", name: "Old", isActive: false }] });
    if (u.includes("/calendars/events")) { const d = new Date(); d.setUTCHours(23, 0, 0, 0); const t = new Date(Date.now() + 2 * 36e5).toISOString(); return Response.json({ events: u.includes("acadIntro01") ? [{ id: "e1", title: "Intro class with Sam", startTime: t, appointmentStatus: "confirmed" }, { id: "e2", title: "Cancelled one", startTime: t, appointmentStatus: "cancelled" }] : [] }); }
    return Response.json({ conversations: [], contacts: [] });
  }
  if (u.includes("api.telegram.org")) { tg.push(body?.text || ""); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
const client = (await import(W + "?c")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const go = async (path, b) => { waits.length = 0; const r = await client.fetch(new Request("https://academy.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer academy-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); await Promise.all(waits); return r; };
await go("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} });
const DB = DBS["sb-academy.test"];
DB.team_actions = [{ id: "r1", type: "ghl_sms", status: "pending", title: "Reply to Jo", params: {}, created_at: new Date().toISOString() }, { id: "t1", type: "owner_task", status: "pending", title: "Send Sam the retreat dates", department: "operations", created_at: new Date().toISOString() }];
tg.length = 0;
await go("/api/v1/team/telegram/test", {});
const b = tg.join("\n");
assert(/Good morning, Tess/.test(b) && /Test Academy/.test(b), "The brief greets the owner by name and is about Test Academy");
assert(/1 booking today/.test(b) && /Intro class with Sam/.test(b) && !/Cancelled one/.test(b), "It lists today's real bookings from the client's calendar, not cancelled ones");
assert(/1 reply drafted, waiting for your OK/.test(b), "It says how many replies are waiting for approval");
assert(/Send Sam the retreat dates/.test(b), "It lists the owner's tasks");
assert(!/researched|emailed|clinic hunt|Call first|Demos:|demo|Ty\b|Studio Flow/i.test(b), "No Studio outreach numbers, hunts, call lists, demos or Ty");
console.log("academy brief: all passed");
