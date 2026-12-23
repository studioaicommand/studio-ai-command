// v462 (NICE 12b) Win-back from the Command chat. The owner of a client Command (Growth and up) asks "run a win-back
// now": the AI's propose_win_back makes this week's list as ONE approval card, the same card the Monday run makes, and
// nothing is sent until the owner approves it. Asking again while that card waits, while an approved list is still going
// out, or while win-back is switched off makes no second card and says why. "How's win-back going": win_back_status
// gives the settings and the latest lists (waiting, going out, all sent) with how many were sent and who booked again.
// Core gets the plan message; staff and support can't run it; Studio's own Command isn't offered either tool.
// Client build (worker-client.mjs, Test Academy) plus Studio's worker.mjs, everything mocked.
// Fails on v461: neither tool exists, so the chat can't run or report win-back.
import fs from "node:fs";
import { setPlan } from "./lib/plan.mjs";
const ROOT = new URL("..", import.meta.url).pathname;
const W = ROOT + "worker.mjs", WC = ROOT + "worker-client.mjs";
const assert = (c, m) => { if (!c) { process.stderr.write("FAIL: " + m + "\n"); process.exit(1); } console.log("✓", m); };
const RD = Date; let NOW = RD.now();
globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(NOW); } static now() { return NOW; } };
const Z = (iso) => RD.parse(iso), DAY = 864e5;
const T0 = Z("2026-12-13T22:30:00Z"); // Mon 14 Dec 9:30am Sydney
const ago = (d) => new RD(T0 - d * DAY).toISOString(), ahead = (d) => new RD(T0 + d * DAY).toISOString();
const EV = [
  { id: "e1", contactId: "ann", startTime: ago(200), appointmentStatus: "showed" }, { id: "e1b", contactId: "ann", startTime: ago(260), appointmentStatus: "showed" }, // 6+ months, a regular
  { id: "e2", contactId: "bo", startTime: ago(120), appointmentStatus: "showed" }, // 4 months: in at 3, out at 6
  { id: "e3", contactId: "cy", startTime: ago(250), appointmentStatus: "showed" }, // 8 months
  { id: "e4", contactId: "di", startTime: ago(300), appointmentStatus: "showed" }, // 10 months
  { id: "e5", contactId: "ed", startTime: ago(30), appointmentStatus: "showed" } // a month ago: not lapsed
];
const PEOPLE = { ann: { id: "ann", firstName: "Ann", lastName: "Lee", email: "ann@x.test" }, bo: { id: "bo", firstName: "Bo", email: "bo@x.test" }, cy: { id: "cy", firstName: "Cy", email: "cy@x.test" }, di: { id: "di", firstName: "Di", email: "di@x.test" }, ed: { id: "ed", firstName: "Ed", email: "ed@x.test" } };
const DBS = { "sb-academy.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] }, "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] } };
const asks = []; let script = [];
const sent = [], tags = [], tg = [], evReads = { academy: 0, studio: 0 }; let seq = 0, GHL_DOWN = false, SET_DOWN = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/\*/g, ".*") + "$").test(val); if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST" && path === "team_settings" && SET_DOWN && JSON.stringify(body).includes("winback_cfg")) return new Response("down", { status: 503 });
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new RD(NOW).toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const who = u.includes("loc-academy") || JSON.stringify(body || {}).includes("loc-academy") ? "academy" : "studio";
    if (/\/calendars\/\?/.test(u)) return Response.json({ calendars: who === "academy" ? [{ id: "acCal", name: "Classes", isActive: true }] : [] });
    if (u.includes("/calendars/events")) { evReads[who]++; if (GHL_DOWN) return new Response("down", { status: 503 }); const id = (u.match(/calendarId=([^&]+)/) || [])[1]; const s = +(u.match(/startTime=(\d+)/) || [])[1] || 0, e = +(u.match(/endTime=(\d+)/) || [])[1] || 9e15; return Response.json({ events: id === "acCal" ? EV.filter((x) => { const t = RD.parse(x.startTime); return t >= s && t < e; }) : [] }); }
    const cm = u.split("?")[0].match(/\/contacts\/([a-z]+)$/); if (cm && m === "GET") return Response.json({ contact: PEOPLE[cm[1]] || { id: cm[1] } });
    const tm = u.match(/\/contacts\/([a-z]+)\/tags/); if (tm && m === "POST") { tags.push([tm[1], ...body.tags]); return Response.json({ tags: body.tags }); }
    if (u.includes("/conversations/messages") && m === "POST") { sent.push(body); return Response.json({ messageId: "m" + sent.length }); }
    return Response.json({ conversations: [], contacts: [], messages: [] }); }
  if (u.includes("api.telegram.org")) { tg.push((body && body.text) || ""); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("api.anthropic.com")) { asks.push(body); const next = script.shift() || [{ type: "text", text: "ok" }]; return Response.json({ content: next, stop_reason: next.some((c) => c.type === "tool_use") ? "tool_use" : "end_turn", usage: { input_tokens: 1, output_tokens: 1 } }); }
  return Response.json({}); };
globalThis.caches = undefined;
const client = (await import(WC + "?wb12b-c")).default, studio = (await import(W + "?wb12b-s")).default;
const base = { COMMAND_2FA: "off", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", GHL_TOKEN: "fake-ghl" };
const envC = { ...base, STUDIO_TEST_KEY: "academy-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb-academy.test", TELEGRAM_BOT_TOKEN: "fake-tg-c", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://academy.test" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", TELEGRAM_BOT_TOKEN: "fake-tg-s", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const go = async (w, env, key, path, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j, t }; };
const errs = []; const ce = console.error; console.error = (...a) => errs.push(a.join(" "));
const hour = async (w, env, iso) => { NOW = Z(iso); waits.length = 0; errs.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: NOW }, env, ctx); await Promise.all(waits); };
const C = DBS["sb-academy.test"], S = DBS["sb-studio.test"];
const cards = (DB) => (DB.team_actions || []).filter((a) => a.type === "winback_campaign");

const tu = (name, input) => ({ type: "tool_use", id: "t" + (++seq), name, input: input || {} });
const toolNames = (a) => ((a && a.tools) || []).map((t) => t.name);
// what the AI was given back for its last tool call
const lastResult = () => { const a = asks[asks.length - 1]; const msgs = (a && a.messages) || []; for (let i = msgs.length - 1; i >= 0; i--) { const c = [].concat(msgs[i].content || []); const tr = c.filter((x) => x && x.type === "tool_result"); if (tr.length) { const v = tr[tr.length - 1].content; const t = typeof v === "string" ? v : JSON.stringify(v); try { return JSON.parse(t); } catch { try { return JSON.parse(JSON.parse(JSON.stringify(t))); } catch { return t; } } } } return null; };
const chat = async (w, env, key, msg, calls) => { script = [calls.map((c) => tu(c[0], c[1])), [{ type: "text", text: "Done." }]]; asks.length = 0; const r = await go(w, env, key, "/api/v1/operator/chat", { message: msg }); return { r, res: lastResult() }; };
const R = (x) => (typeof x === "string" ? x : JSON.stringify(x || {}));

NOW = Z("2026-12-15T23:00:00Z"); // Wed 16 Dec 10am Sydney: not the Monday run
let r = await go(client, envC, "academy-key", "/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", booking_link: "https://academy.test/book", modules: {} });
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");
assert(r.s === 200, "Sydney Test Academy profile saved, on Growth");

// 1. The client's chat is offered both tools
let x = await chat(client, envC, "academy-key", "how's win-back going?", [["win_back_status"]]);
assert(x.r.s === 200, "Command chat answers (" + x.r.s + ")");
assert(toolNames(asks[0]).includes("propose_win_back") && toolNames(asks[0]).includes("win_back_status"), "the client's Command chat is offered propose_win_back and win_back_status");
let st = x.res;
assert(st && st.ok === true && st.on === true && st.months === 3 && st.per_week === 40 && /each Monday at 10am/.test(st.settings), "status before any list: on, 3 months, 40 a list (" + R(st).slice(0, 220) + ")");
assert(Array.isArray(st.latest_lists) && !st.latest_lists.length && /No win-back lists yet/.test(st.note), "...and no lists yet");

// 2. "run a win-back now" on a Wednesday: ONE card, nothing sent
const tg0 = tg.length;
x = await chat(client, envC, "academy-key", "run a win-back now", [["propose_win_back"]]);
let run = x.res;
assert(cards(C).length === 1 && cards(C)[0].status === "pending", "one win-back card is made straight away, waiting for the owner");
const card = cards(C)[0];
const ids = card.params.people.map((p) => p.id);
assert(ids.length === 4 && ids[0] === "ann" && !ids.includes("ed"), "it lists the 4 lapsed customers, Ann (a regular) first, not Ed who came a month ago (" + ids.join(",") + ")");
assert(run && run.ok && run.made_card === true && run.found === 4 && run.approval_card_id === card.id && /waiting for your approval/.test(run.note) && /Nothing is sent until you approve/.test(run.note), "the AI is told one card with 4 people waits and nothing is sent (" + R(run).slice(0, 200) + ")");
assert(!sent.length, "nothing is sent from the chat");
assert(tg.length > tg0 && tg.slice(tg0).some((t) => /Win back 4 past/.test(t)), "the card reaches the owner on Telegram like the Monday one");

// 3. Again while that card waits: no second card
x = await chat(client, envC, "academy-key", "run another win-back", [["propose_win_back"]]);
assert(cards(C).length === 1 && x.res && x.res.made_card === false && /still waiting for your approval/.test(x.res.note), "asked again while the card waits: no second card, and it says the last one is waiting (" + R(x.res).slice(0, 160) + ")");
x = await chat(client, envC, "academy-key", "how's win-back going?", [["win_back_status"]]);
assert(x.res.latest_lists.length === 1 && x.res.latest_lists[0].status === "waiting for your approval" && x.res.latest_lists[0].people === 4 && x.res.latest_lists[0].approval_card_id === card.id, "status shows the list waiting for approval with 4 people (" + R(x.res.latest_lists).slice(0, 200) + ")");

// 4. Approved: while it is still going out, no new list
r = await go(client, envC, "academy-key", "/api/v1/team/actions/" + card.id + "/approve", {});
assert(r.s === 200 && !sent.length, "the owner approves the card; nothing sent yet");
x = await chat(client, envC, "academy-key", "run a win-back now", [["propose_win_back"]]);
assert(cards(C).length === 1 && x.res && x.res.ok === false && x.res.made_card === false && /still going out \(0 of 4 sent\)/.test(x.res.error), "while the approved list is going out: no new card, and it says 0 of 4 sent (" + R(x.res).slice(0, 160) + ")");
x = await chat(client, envC, "academy-key", "how's win-back going?", [["win_back_status"]]);
assert(/going out now/.test(x.res.latest_lists[0].status) && x.res.latest_lists[0].still_to_send === 4, "status: going out now, 4 still to send");

// 5. The sends go in business hours; Ann books again and is counted as won back
await hour(client, envC, "2026-12-16T00:00:00Z");
assert(sent.length === 4, "the 4 approved messages go out in business hours (" + sent.length + ")");
EV.push({ id: "e9", contactId: "ann", startTime: new RD(Z("2026-12-16T00:00:00Z") + 10 * DAY).toISOString(), dateAdded: "2026-12-16T02:00:00Z", appointmentStatus: "confirmed" });
await hour(client, envC, "2026-12-16T04:00:00Z");
x = await chat(client, envC, "academy-key", "who have we won back?", [["win_back_status"]]);
const l0 = x.res.latest_lists[0];
assert(l0.status === "all sent" && l0.sent === 4 && l0.won_back === 1 && l0.won_back_names.includes("Ann Lee") && x.res.won_back_total === 1, "status: all sent, 4 sent, Ann Lee won back (" + R(l0).slice(0, 220) + ")");
assert(x.res.asked_in_last_year === 4, "4 people asked in the last year");

// 6. Switched off: the chat won't make a list
r = await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: false });
x = await chat(client, envC, "academy-key", "run a win-back now", [["propose_win_back"]]);
assert(cards(C).length === 1 && x.res.ok === false && /switched off/.test(x.res.error) && /Settings › Brand & features/.test(x.res.error), "switched off: no list, and it says where to switch it on (" + R(x.res).slice(0, 160) + ")");
x = await chat(client, envC, "academy-key", "how's win-back going?", [["win_back_status"]]);
assert(x.res.on === false && /^Off: no new lists/.test(x.res.settings), "status says it's off");
await go(client, envC, "academy-key", "/api/v1/team/winback/settings", { on: true });

// 7. Core: win-back isn't on the plan
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "core");
x = await chat(client, envC, "academy-key", "run a win-back now", [["propose_win_back"]]);
assert(cards(C).length === 1 && x.res.ok === false && /part of the Growth plan/.test(x.res.error), "on Core: no card, the plan message (" + R(x.res).slice(0, 140) + ")");
x = await chat(client, envC, "academy-key", "how's win-back going?", [["win_back_status"]]);
assert(x.res.ok === false && /part of the Growth plan/.test(x.res.error), "on Core the status gives the plan message too");
await setPlan(client, envC, envC.PUBLIC_ORIGIN, "growth");

// 8. Roles: staff can do neither, support can't make a list, a manager can
const wsrc = fs.readFileSync(WC, "utf8");
const ms = wsrc.indexOf("function memToolOk("), me = wsrc.indexOf("\nfunction ", ms + 10);
const pre = wsrc.match(/var MEM_MONEY_TOOL = [^\n]+\nvar MEM_STAFF_TOOLS = [^\n]+\n/)[0];
const memToolOk = new Function(pre + wsrc.slice(ms, me) + "\nreturn memToolOk;")();
assert(!memToolOk("staff", "propose_win_back") && !memToolOk("staff", "win_back_status"), "staff can't run win-back or read it");
assert(!memToolOk("support", "propose_win_back") && memToolOk("support", "win_back_status"), "support can read it but can't make a list");
assert(memToolOk("manager", "propose_win_back") && memToolOk("owner", "propose_win_back"), "a manager and the owner can run it");

// 9. Studio's own Command isn't offered either tool, and a call to one makes nothing
await go(studio, envS, "studio-key", "/api/v1/team/instance", { business_name: "Studio Flow", owner_name: "Ty", modules: {} });
x = await chat(studio, envS, "studio-key", "run a win-back now", [["propose_win_back"]]);
assert(!toolNames(asks[0]).includes("propose_win_back") && !toolNames(asks[0]).includes("win_back_status"), "Studio's own Command chat isn't offered the win-back tools");
assert(!cards(S).length && R(x.res).length && !/made_card":true/.test(R(x.res)), "a call to it there makes no card (" + R(x.res).slice(0, 120) + ")");
assert(!errs.some((e) => /TypeError|ReferenceError/.test(e)), "no crashes" + (errs.length ? " (" + errs.find((e) => /TypeError|ReferenceError/.test(e)) + ")" : ""));
console.error = ce;
console.log("winback-chat-nice12b-v462 OK");
