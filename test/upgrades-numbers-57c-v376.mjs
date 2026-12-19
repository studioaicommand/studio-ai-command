// v376 (SHOULD 57c): the client's own numbers on its Upgrades cards. A Core client's missed calls (seen by the inbox
// webhook and sweep, counted once each, answered calls left out) show on the Missed-call follow-up card, and the past
// customers its own GoHighLevel calendars say haven't been back in 3+ months and have nothing booked show on the
// Win-back card; both also show on the Growth plan card. A failed read never wipes a count, the calendar count runs
// once a week, and a client with the feature (or Studio's own Command) counts nothing.
// Client: the real client build (worker-client.mjs, "Test Academy"); Studio: worker.mjs. Everything mocked.
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DAY = 864e5, NOW = Date.now();
const DBS = { "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
let seq = 0, failRead = null, ghlCalFail = false, evCalls = 0;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
// the business's phone line, as GoHighLevel shows it: the newest message of one conversation
let lastAt = NOW - 10 * 6e4, last = null;
const ring = (id, call, extra = {}) => { lastAt += 1000; last = { id, direction: "inbound", messageType: "TYPE_CALL", body: "", meta: { call }, dateAdded: new Date(lastAt).toISOString(), ...extra }; };
// the client's own calendar: events a year back to 3 months ahead
let events = [];
const ev = (contactId, daysAgo, status = "confirmed") => ({ id: "e" + (++seq), contactId, startTime: new Date(NOW - daysAgo * DAY).toISOString(), appointmentStatus: status });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (failRead && host === "sb-client.test" && path === "team_settings" && m === "GET" && q.includes("key=eq." + failRead)) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: JSON.stringify({ reply: "Hi, sorry we missed you. When suits for a call back?", handoff: false, intent: "warm" }) }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  if (u.includes("leadconnectorhq.com")) {
    if (u.includes("/conversations/search")) return Response.json({ conversations: last ? [{ id: "cv1", contactId: "ct1", lastMessageDirection: "inbound", lastMessageType: "TYPE_CALL", lastMessageDate: lastAt }] : [] });
    if (u.includes("/conversations/cv1/messages")) return Response.json({ messages: { messages: last ? [last] : [] } });
    if (u.includes("/contacts/ct1")) return Response.json({ contact: { id: "ct1", firstName: "Sam", phone: "+61412345678", tags: [] } });
    if (/\/calendars\/\?/.test(u)) return Response.json({ calendars: [{ id: "cal1", name: "Classes" }] });
    if (u.includes("/calendars/events")) { const sp = new URL(u).searchParams, a = +sp.get("startTime"), b = +sp.get("endTime"); if (a < NOW - 300 * DAY) evCalls++; /* the year-back read; other jobs read the next few days */ if (ghlCalFail) return new Response("down", { status: 503 }); return Response.json({ events: events.filter((e) => { const t = Date.parse(e.startTime); return t >= a && t < b; }) }); }
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], invoices: [], total: 0 });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const client = (await import(ROOT + "worker-client.mjs?client57c")).default;
const studio = (await import(ROOT + "worker.mjs?studio57c")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://client.test" };
const envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const { setPlan } = await import(ROOT + "test/lib/plan.mjs");
const C = async (p, b) => { waits.length = 0; const r = await client.fetch(new Request("https://client.test/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); await Promise.all(waits); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const cron = async (w, env) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now() }, env, ctx); await Promise.all(waits); };
const rec = (k, host = "sb-client.test") => (DBS[host].team_settings.find((r) => r.key === k) || {}).value;
const card = async (id) => ((await C("/upgrades")).j.items || []).find((i) => i.id === id);
const nums = (c) => (c && Array.isArray(c.numbers) ? c.numbers.map((n) => n.text) : []);

await C("/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", location: "Sydney NSW", modules: {} });

// 1. Nothing counted yet: no number, no made-up zero
let c = await card("addon:missed_calls");
assert(c && Array.isArray(c.numbers) && c.numbers.length === 0, "Core, nothing counted yet: the missed-call card has a numbers list and it's empty (old code: no numbers at all)");

// 2. Missed calls on Core: counted once each, answered calls left out
ring("call1", { status: "no-answer" });
await C("/inbox-sweep", { force: true });
c = await card("addon:missed_calls");
assert(nums(c).length === 1 && /^Since \d{1,2} [A-Z][a-z]{2}: 1 call to your business wasn't answered\.$/.test(nums(c)[0]), "One missed call shows on the card, counted since the first one: " + nums(c)[0]);
assert(!(DBS["sb-client.test"].team_actions || []).some((a) => a.type === "ghl_reply"), "Core still gets no follow-up card for it (that's the Growth feature)");
lastAt += 1000; await C("/inbox-sweep", { force: true });
assert(Object.keys(rec("upgrade_missed_calls").calls).length === 1, "The same call seen again by the next sweep isn't counted twice");
ring("call2", { status: "completed", duration: 95 });
await C("/inbox-sweep", { force: true });
assert(Object.keys(rec("upgrade_missed_calls").calls).length === 1, "A call someone answered isn't counted");
ring("call3", { status: "voicemail", transcription: "Hi, it's Sam about the course" });
await C("/inbox-sweep", { force: true });
c = await card("addon:missed_calls");
assert(/: 2 calls to your business weren't answered\.$/.test(nums(c)[0] || ""), "A voicemail (nobody answered) is counted: " + nums(c)[0]);

// 3. A failed read never wipes the count
failRead = "upgrade_missed_calls";
ring("call4", { status: "no-answer" });
await C("/inbox-sweep", { force: true });
failRead = null;
assert(Object.keys(rec("upgrade_missed_calls").calls).length === 2, "When the count can't be read, a new call writes nothing (the 2 already counted are kept)");
c = await card("addon:missed_calls");
assert(/2 calls/.test(nums(c)[0] || ""), "...and the card still shows 2");

// 4. After 30 days of counting the card says "Last 30 days" and leaves older calls out
const mc = rec("upgrade_missed_calls");
mc.since = new Date(NOW - 40 * DAY).toISOString();
mc.calls.old1 = new Date(NOW - 35 * DAY).toISOString();
c = await card("addon:missed_calls");
assert(nums(c)[0] === "Last 30 days: 2 calls to your business weren't answered.", "Counting for over 30 days: the card shows the last 30 days only: " + nums(c)[0]);

// 5. Lapsed customers from the client's own calendar, counted by the hourly run
events = [ev("ct-a", 120), ev("ct-b", 200), { ...ev("ct-b", -10) }, ev("ct-c", 20), ev("ct-d", 150, "cancelled"), ev("ct-f", 100), ev("ct-f", 250)];
c = await card("addon:winback");
assert(c && nums(c).length === 0, "Before the calendar is counted the win-back card has no number");
await cron(client, envC);
const lp = rec("upgrade_lapsed");
assert(lp && lp.count === 2 && lp.at, "The hourly run counts past customers with no visit in 3+ months and nothing booked (a, f; not b who's booked, c who came last month, d who cancelled): " + JSON.stringify(lp));
c = await card("addon:winback");
assert(nums(c)[0] === "From your calendar: 2 past students haven't been back in 3 months or more and have nothing booked.", "The win-back card shows it in the client's own word for customers: " + nums(c)[0]);
const g = await card("plan:growth");
assert(nums(g).length === 2 && nums(g).some((t) => /calls to your business/.test(t)) && nums(g).some((t) => /past students/.test(t)), "The Growth plan card shows both numbers it would act on");
assert(nums(await card("addon:phone")).length === 0 && nums(await card("plan:multi")).length === 2, "Cards with nothing of the client's own show none; Multi-location (which includes Growth) shows both");
const at1 = lp.at, ev1 = evCalls;
events.push(ev("ct-g", 130));
await cron(client, envC);
assert(rec("upgrade_lapsed").at === at1 && rec("upgrade_lapsed").count === 2, "The calendar count runs once a week, not every hour");
rec("upgrade_lapsed").at = new Date(NOW - 8 * DAY).toISOString();
ghlCalFail = true;
await cron(client, envC);
ghlCalFail = false;
assert(rec("upgrade_lapsed").count === 2 && evCalls > ev1, "A week on, when GoHighLevel's calendars can't be read, the last count is kept");
assert(nums(await card("addon:winback"))[0].includes("2 past students"), "...and still shows");
const ev2 = evCalls;
await cron(client, envC);
assert(evCalls === ev2, "After a failed read it doesn't try the calendars again every hour");
rec("upgrade_lapsed").tried = new Date(NOW - 7 * 36e5).toISOString();
await cron(client, envC);
assert(rec("upgrade_lapsed").count === 3, "Hours later it tries again and counts the new one: " + JSON.stringify(rec("upgrade_lapsed")));
events = [ev("ct-a", 120)];
rec("upgrade_lapsed").at = new Date(NOW - 8 * DAY).toISOString();
await cron(client, envC);
assert(nums(await card("addon:winback"))[0] === "From your calendar: 1 past student hasn't been back in 3 months or more and has nothing booked.", "One is said in the singular");

// 6. The screen: the real shipped app code shows the numbers on the cards
const js = await (await client.fetch(new Request("https://client.test/app/app.js"), envC, ctx)).text();
const a = js.indexOf("// v375 upgrades start"), b = js.indexOf("// v375 upgrades end");
const esc = (s) => String(s).replace(/[&<>"']/g, (ch) => "&#" + ch.charCodeAt(0) + ";");
const U = new Function("team", "esc", js.slice(a, b) + "\nreturn { upgScreenHtml, upgCardHtml };")(async () => ({}), esc);
const d = (await C("/upgrades")).j;
const h = U.upgScreenHtml(d);
const mcHtml = (h.split('data-upg-card="addon:missed_calls"')[1] || "").split("</article>")[0];
assert(/data-upg-num/.test(mcHtml) && mcHtml.includes(esc("Last 30 days: 2 calls to your business weren't answered.")), "The Upgrades screen shows the number on the missed-call card");
const phHtml = (h.split('data-upg-card="addon:phone"')[1] || "").split("</article>")[0];
assert(phHtml && !/data-upg-num/.test(phHtml), "...and none on a card with no number");
assert(!/\bTy\b|Brazel|Growth Pack|Leak Report|studioflowandsystems/.test(JSON.stringify(d)), "Still nothing of Studio's own in the list");

// 7. Growth: the features are there, so nothing is counted for them
await setPlan(client, envC, "https://client.test", "growth");
const before = JSON.stringify(rec("upgrade_missed_calls"));
ring("call5", { status: "no-answer" });
await C("/inbox-sweep", { force: true });
assert(JSON.stringify(rec("upgrade_missed_calls")) === before, "On Growth a missed call isn't added to the upgrade count (it gets its own follow-up instead)");
// v395 (SHOULD 70b1) every unanswered call is still counted, totals only, for the portfolio comparison
assert(rec("missed_calls_log") && Object.keys(rec("missed_calls_log").calls).includes("call5") && Object.keys(rec("missed_calls_log").calls).includes("call1") && !Object.keys(rec("missed_calls_log").calls).includes("call2"), "Every unanswered call, on Core and on Growth, is counted once for the portfolio comparison (an answered one isn't)");
rec("upgrade_lapsed").at = new Date(NOW - 8 * DAY).toISOString(); const atG = rec("upgrade_lapsed").at;
await cron(client, envC);
assert(rec("upgrade_lapsed").at === atG, "On Growth the upgrade calendar count doesn't run");

// 8. Studio's own Command counts nothing for upgrades
await studio.fetch(new Request("https://studioflowandsystems.app/api/v1/team/instance", { method: "GET", headers: { Authorization: "Bearer studio-key" } }), envS, ctx).catch(() => {});
await cron(studio, envS);
assert(!rec("upgrade_lapsed", "sb-studio.test") && !rec("upgrade_missed_calls", "sb-studio.test") && !rec("missed_calls_log", "sb-studio.test"), "Studio's own Command keeps no upgrade numbers");
console.log("v376 upgrade numbers (SHOULD 57c): all passed");
