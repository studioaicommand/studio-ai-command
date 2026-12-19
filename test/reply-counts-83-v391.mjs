// v391 (SHOULD 83, Ty 18 Dec) Only a person writing back is a reply. On Studio's own build (worker.mjs, everything
// mocked): the reply watch (Check replies) sees an email open, a link click, an automatic reply known only by its
// subject ("Automatic reply: ...") and a business-hours notice ("emails received outside business hours are answered
// the next business day"), and none of them marks the business as replied, counts on the outreach scoreboard
// (what outreach_numbers and the call sheet read) or reaches Telegram; a real reply counts once, and checking again
// doesn't count it twice. Businesses already marked replied with nothing from a person in GoHighLevel go back to
// "sent" on the hourly run (the replied tag comes off), while a real reply, Ty's own "interested" call and a DM he
// marked replied stay; one GoHighLevel can't read that hour is left alone and checked the next hour. Command's own
// update_prospect tool can't mark a business replied without a real reply. Fails on v390.
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
const STUDIO = process.argv[2] || fileURLToPath(new URL("../worker.mjs", import.meta.url));
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
let DB = {}, seq = 0;
const tg = [], tagsOff = [], notes = [];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|neq|in)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? "");
  if (m[1] === "eq") return val === m[2]; if (m[1] === "neq") return val !== m[2]; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").map((x) => x.replace(/^"|"$/g, "")).includes(val); return val >= m[2];
});
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
let clock = Date.parse("2026-12-15T00:05:00Z"); // Tue 15 Dec, 10:05am Brisbane
const RD = Date; globalThis.Date = class extends RD { constructor(...a) { if (a.length) super(...a); else super(clock); } static now() { return clock; } };
// GoHighLevel: each contact's messages, newest first; the inbox list shows each conversation's newest message
let MSGS = {}, broken = new Set();
const ago = (min) => new Date(clock - min * 6e4).toISOString();
const msg = (direction, messageType, body, extra = {}) => ({ id: "m" + (++seq), direction, messageType, body, dateAdded: ago(30), ...extra });
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  if (u.includes("sb.test/rest/v1/")) { const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = [];
      for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const path = u.split("services.leadconnectorhq.com")[1], [where, qs = ""] = path.split("?"), sp = new URLSearchParams(qs);
    if (where === "/conversations/search") {
      const cid = sp.get("contactId");
      if (cid) { if (broken.has(cid)) return new Response("{}", { status: 500 }); return Response.json({ conversations: MSGS[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
      return Response.json({ conversations: Object.entries(MSGS).filter(([, l]) => l.length).map(([cid, l]) => ({ id: "cv-" + cid, contactId: cid, lastMessageDate: Date.parse(l[0].dateAdded), lastMessageDirection: l[0].direction, lastMessageType: l[0].messageType, lastMessageBody: l[0].body })) });
    }
    const cvm = where.match(/^\/conversations\/cv-([a-z0-9]+)\/messages$/);
    if (cvm) { if (broken.has(cvm[1])) return new Response("{}", { status: 500 }); return Response.json({ messages: { messages: (MSGS[cvm[1]] || []).slice(0, +sp.get("limit") || 20) } }); }
    const tgm = where.match(/^\/contacts\/([a-z0-9]+)\/tags$/);
    if (tgm && m === "DELETE") { tagsOff.push(tgm[1] + ":" + (body?.tags || []).join(",")); return Response.json({ tags: [] }); }
    const nm = where.match(/^\/contacts\/([a-z0-9]+)\/notes$/);
    if (nm && m === "POST") { notes.push(nm[1] + ": " + body?.body); return Response.json({ note: { id: "n" + notes.length } }); }
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 });
  }
  if (u.includes("api.telegram.org")) { tg.push(String(body?.text || "")); return Response.json({ ok: true, result: { message_id: tg.length } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "Drafted a short, friendly answer for Ty to approve." }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };

const w = (await import(STUDIO)).default;
const env = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://sb.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "fake-anthropic", TELEGRAM_BOT_TOKEN: "fake-bot", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studio.test", GHL_TIMEOUT_MS: "500", PHONE_NO_RETRY: "1", BRAIN_QA: "off" };
const go = async (path, b) => { waits.length = 0; const r = await w.fetch(new Request("https://studio.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); await Promise.all(waits); const t = await r.text(); let j = null; try { j = JSON.parse(t); } catch {} return { s: r.status, j: j || {} }; };
const hour = async () => { clock += 36e5; waits.length = 0; await w.scheduled({ cron: "0 * * * *", scheduledTime: clock }, env, ctx); for (let i = 0; i < 20 && waits.length; i++) { const p = waits.splice(0); await Promise.all(p); } };
const pr = (id, name, cid, extra = {}) => ({ id, business_name: name, ghl_contact_id: cid, status: "sent", phone: "+6173000" + id.slice(-4), email: id + "@biz.test", vertical: "physio", enrolled_at: ago(3 * 1440), updated_at: ago(3 * 1440), ...extra });
const P = (id) => DB.agent_prospects.find((p) => p.id === id);
DB = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }], agent_prospects: [
  pr("p0001", "Harbour Physio", "ct1"), pr("p0002", "Bayside Dental", "ct2"), pr("p0003", "Northside Chiro", "ct3"), pr("p0004", "Eastside Vet", "ct4"), pr("p0005", "Coastal Pilates", "ct5")
] };

// ── 1. the reply watch: an open, a click, a subject-only auto-reply and a business-hours notice are not replies ──
MSGS.ct1 = [msg("inbound", "TYPE_ACTIVITY_CONTACT", "Email opened: A quick idea for Harbour Physio"), msg("outbound", "TYPE_EMAIL", "Hi, a quick idea...")];
MSGS.ct2 = [msg("inbound", "TYPE_EMAIL", "", { meta: { email: { event: "clicked", subject: "Re: A quick idea" } } }), msg("outbound", "TYPE_EMAIL", "Hi, a quick idea...")];
MSGS.ct3 = [msg("inbound", "TYPE_EMAIL", "I'll get back to you when I'm in on Monday.", { meta: { email: { subject: "Automatic reply: A quick idea for Northside Chiro" } } })];
MSGS.ct4 = [msg("inbound", "TYPE_EMAIL", "Our office hours are Monday to Friday, 8:30am to 5pm. Emails received outside business hours will be answered on the next business day.", { meta: { email: { subject: "Re: A quick idea" } } })];
MSGS.ct5 = [msg("inbound", "TYPE_EMAIL", "Hi Ty, this looks interesting. Can you give me a call on Thursday afternoon?", { meta: { email: { subject: "Re: A quick idea for Coastal Pilates" } } })];
const r1 = await go("/api/v1/team/replies/check", {});
assert(r1.s === 200, "Check replies runs (" + r1.s + " " + JSON.stringify(r1.j).slice(0, 160) + ")");
for (const [id, what] of [["p0001", "an email open"], ["p0002", "a link click"], ["p0003", "an automatic reply known only by its subject"], ["p0004", "a business-hours notice"]])
  assert(P(id).status === "sent", what + " leaves " + P(id).business_name + " at sent (" + P(id).status + ")");
assert(P("p0005").status === "replied", "a real reply marks Coastal Pilates replied (" + P("p0005").status + ")");
assert(r1.j.new === 1, "the check counts one reply (" + r1.j.new + ")");
const said = tg.join("\n---\n");
assert(/Coastal Pilates/.test(said) && !/Harbour Physio|Bayside Dental|Northside Chiro|Eastside Vet/.test(said), "Telegram only tells Ty about the real reply (" + said.slice(0, 200).replace(/\n/g, " ") + ")");
const sb = (await go("/api/v1/team/outreach-scoreboard")).j;
assert(sb.week && sb.week.replies === 1, "the outreach scoreboard (outreach_numbers) counts 1 reply this week (" + JSON.stringify(sb.week) + ")");
assert((sb.replies || []).map((x) => x.name).join(",") === "Coastal Pilates", "the call sheet's replies list only Coastal Pilates (" + (sb.replies || []).map((x) => x.name) + ")");
const wrote = [...(sb.replies || []), ...(sb.calls || [])].filter((x) => (x.points || []).some((t) => /wrote back/.test(t))).map((x) => x.name);
assert(wrote.join(",") === "Coastal Pilates", "only Coastal Pilates is scripted as 'they wrote back' (" + wrote + ")");
// checking again with nothing new counts nothing twice
tg.length = 0;
const r2 = await go("/api/v1/team/replies/check", {});
const sb2 = (await go("/api/v1/team/outreach-scoreboard")).j;
assert(!r2.j.new && sb2.week.replies === 1 && !tg.some((t) => /replied/.test(t)), "a second check counts the same reply once (" + r2.j.new + ", week " + sb2.week.replies + ")");

// ── 2. businesses already marked replied are checked once more, strictly ──
DB.agent_prospects.push(
  pr("p0006", "Westend Physio", "ct6", { status: "replied" }), // only a click and an out-of-office
  pr("p0007", "Kedron Dental", "ct7", { status: "replied" }), // a person wrote back
  pr("p0008", "Ascot Chiro", "ct8", { status: "replied", call_status: "interested", call_outcome: "interested" }), // Ty's call
  pr("p0009", "Sandgate Vet", "ct9", { status: "replied", leak_report: { dm: { channel: "instagram", status: "replied" } } }), // Ty's DM
  pr("p0010", "Wynnum Pilates", "cta", { status: "replied" }) // GoHighLevel can't be read this hour
);
MSGS.ct6 = [msg("inbound", "TYPE_ACTIVITY_CONTACT", "Clicked link: https://studio.test/demo/abc/pack"), msg("inbound", "TYPE_EMAIL", "I am currently out of the office and will return on 5 January.", { meta: { email: { subject: "Out of Office" } } })];
MSGS.ct7 = [msg("inbound", "TYPE_EMAIL", "Thanks, happy to chat. Mornings are best for me.", { meta: { email: { subject: "Re: A quick idea" } } })];
MSGS.cta = [msg("inbound", "TYPE_ACTIVITY_CONTACT", "Email opened")];
broken.add("cta");
// keep the reply watch from seeing these as new (they're older than its window)
for (const k of ["ct6", "ct7", "cta"]) for (const x of MSGS[k]) x.dateAdded = ago(6 * 1440);
for (let i = 0; i < 4; i++) await hour();
assert(P("p0006").status === "sent", "Westend Physio (only a click and an out-of-office) goes back to sent (" + P("p0006").status + ")");
assert(tagsOff.some((t) => /^ct6:.*outreach-replied/.test(t)), "...and loses the outreach-replied tag (" + tagsOff.join(" ") + ")");
assert(P("p0007").status === "replied", "Kedron Dental, who really wrote back, stays replied");
assert(P("p0008").status === "replied", "Ascot Chiro, interested on Ty's call, stays replied");
assert(P("p0009").status === "replied", "Sandgate Vet, whose DM Ty marked replied, stays replied");
assert(P("p0010").status === "replied", "Wynnum Pilates stays as it is while GoHighLevel can't be read (" + P("p0010").status + ")");
broken.delete("cta");
await hour();
assert(P("p0010").status === "sent", "...and goes back to sent once GoHighLevel answers and shows only an open (" + P("p0010").status + ")");
assert(tg.some((t) => /Westend Physio/.test(t) && /Wynnum Pilates/.test(t) && /nobody there actually wrote back/.test(t)), "Ty is told once which businesses were set back (" + (tg.find((t) => /Reply count/.test(t)) || "none").slice(0, 160) + ")");
const sb3 = (await go("/api/v1/team/outreach-scoreboard")).j;
assert(!(sb3.replies || []).some((x) => /Westend|Wynnum/.test(x.name)), "the set-back businesses are off the replies list");

// ── 3. Command's own update_prospect tool can't mark a business replied without a real reply ──
const src = readFileSync(STUDIO, "utf8");
const a = src.indexOf("var REPLY_NOT_TYPE"), b = src.indexOf("async function replyStatusRefusal");
assert(a > 0 && b > a, "the real-reply check is in the build");
const body = src.slice(src.indexOf("var AUTO_REPLY_RES"), src.indexOf("\n}", b) + 2);
const mk = new Function("req", "getMessages", "q", body + "; return { replyStatusRefusal, isRealReplyMsg };");
const fake = { req: async (env, m, path) => { const cid = new URLSearchParams(path.split("?")[1]).get("contactId"); return { conversations: MSGS[cid] ? [{ id: "cv-" + cid }] : [] }; }, getMessages: async (env, id) => ({ messages: { messages: MSGS[id.slice(3)] || [] } }), q: (o) => new URLSearchParams(o).toString() };
const { replyStatusRefusal } = mk(fake.req, fake.getMessages, fake.q);
assert(/Only a person writing back counts/.test(String(await replyStatusRefusal({}, { status: "sent", ghl_contact_id: "ct1" }))), "update_prospect refuses 'replied' for an email open");
assert(/Only a person writing back counts/.test(String(await replyStatusRefusal({}, { status: "sent", ghl_contact_id: "ct4" }))), "...and for a business-hours notice");
assert(/Only a person writing back counts/.test(String(await replyStatusRefusal({}, { status: "sent" }))), "...and for a business with no GoHighLevel contact");
assert(await replyStatusRefusal({}, { status: "sent", ghl_contact_id: "ct7" }) === null, "...but allows it for a real reply");
const { replyStatusRefusal: down } = mk(async () => { throw new Error("502"); }, fake.getMessages, fake.q);
assert(/Couldn't check/.test(String(await down({}, { status: "sent", ghl_contact_id: "ct7" }))), "...and says it couldn't check when GoHighLevel is down (never guesses)");
assert(/case "update_prospect": \{[\s\S]{0,400}replyStatusRefusal\(env, cur\)/.test(src), "update_prospect asks the check before it saves 'replied'");
assert(!errs.some((e) => /TypeError|ReferenceError|is not defined|is not a function/.test(e)), "no crashes (" + (errs.find((e) => /TypeError|ReferenceError|is not defined|is not a function/.test(e)) || "") + ")");
console.log("reply-counts-83-v391: all checks passed");
process.exit(0);
