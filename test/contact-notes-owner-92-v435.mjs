// v435 (SHOULD 92) A client Command's GoHighLevel contact notes name the client's own owner, never Ty.
// Test Academy (a real client build, worker-client.mjs). When the inbox hands a customer's message to the owner it
// writes "Command flagged this SMS message for Tess: ..." on the contact (no AI key: "AI not connected"), and when it
// lets a non-lead message go quietly it writes "Command saw this SMS message and didn't bother Tess ...". With no owner
// name in the profile it says "the owner". Studio's own Command still writes "for Ty". The needs-ty tag is unchanged.
// Fails on v434: the client's contact notes say "for Ty" and "didn't bother Ty".
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const WC = W.replace(/worker\.mjs$/, "worker-client.mjs");
let n = 0, bad = 0; const assert = (c, m) => { if (!c) { console.error("FAIL:", m); bad++; return; } n++; console.log("✓", m); };
const DBS = {
  "sb-acad.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] },
  "sb-acad2.test": { team_settings: [{ key: "telegram", value: { chat_id: 6 } }] },
  "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 8 } }, { key: "inbox", value: { sms: "approve", ig: "approve", fb: "approve", chat: "approve" } }] }
};
let seq = 0;
const val = (r, k) => k.startsWith("params->>") ? (r.params || {})[k.slice(9)] : r[k];
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => {
  const m = v.match(/^(eq|gte|lte|lt|neq|in|is)\.(.*)$/); if (!m) return true; const x = String(val(r, k) ?? "");
  if (m[1] === "eq") return x === m[2]; if (m[1] === "neq") return x !== m[2]; if (m[1] === "gte") return x >= m[2]; if (m[1] === "lte") return x !== "" && x <= m[2]; if (m[1] === "lt") return x !== "" && x < m[2];
  if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(x); if (m[1] === "is") return m[2] === "null" ? val(r, k) == null : true; return true; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
const LAST = {}, NOTES = {}, TAGS = {}, sent = [];
let msgSeq = 0, nseq = 0, LEAD = { lead: false, needs_ty: false, why: "a thank-you" }, DRAFT = null;
const say = (cid, text) => { LAST[cid] = { id: "m-" + cid + "-" + (++msgSeq), direction: "inbound", messageType: "TYPE_SMS", body: text, dateAdded: new Date(Date.now() - 6e4).toISOString() }; };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const D = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[path] || (D[path] = []); const qq = decodeURIComponent(qs);
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings" || path === "studio_command_records") { const i = t.findIndex((x) => (path === "team_settings" ? x.key === r.key : x.id === r.id)); if (i >= 0) t[i] = { ...t[i], ...r }; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, qq)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("services.leadconnectorhq.com")) {
    const path = u.split("services.leadconnectorhq.com")[1], [where, qs = ""] = path.split("?"), sp = new URLSearchParams(qs);
    const nl = where.match(/^\/contacts\/(\w+)\/notes$/);
    if (nl && m === "GET") return Response.json({ notes: NOTES[nl[1]] || [] });
    if (nl && m === "POST") { const note = { id: "n" + (++nseq), body: body.body }; (NOTES[nl[1]] = NOTES[nl[1]] || []).push(note); return Response.json({ note }); }
    const tl = where.match(/^\/contacts\/(\w+)\/tags$/);
    if (tl && m === "POST") { (TAGS[tl[1]] = TAGS[tl[1]] || []).push(...(body.tags || [])); return Response.json({ tags: body.tags }); }
    if (where.startsWith("/conversations/search")) { const cid = sp.get("contactId"); return Response.json({ conversations: cid && LAST[cid] ? [{ id: "cv-" + cid, contactId: cid }] : [] }); }
    const cvm = where.match(/^\/conversations\/cv-(\w+)\/messages$/);
    if (cvm) return Response.json({ messages: { messages: LAST[cvm[1]] ? [LAST[cvm[1]]] : [] } });
    if (where === "/conversations/messages" && m === "POST") { sent.push(body); return Response.json({ messageId: "out" + sent.length }); }
    const cm = where.match(/^\/contacts\/(\w+)$/);
    if (cm && m === "GET") return Response.json({ contact: { id: cm[1], firstName: "Mia", phone: "+61412345678", tags: [] } });
    return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], total: 0 });
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) {
    const usage = { input_tokens: 10, output_tokens: 10 }, s = JSON.stringify(body?.system || "");
    if ((body?.tools || []).some((t) => t.name === "lead_check")) return Response.json({ content: [{ type: "tool_use", id: "t1", name: "lead_check", input: LEAD }], stop_reason: "tool_use", usage });
    if (/QA reviewer/.test(s)) return Response.json({ content: [{ type: "text", text: "{\"verdict\":\"ok\",\"notes\":\"fine\"}" }], stop_reason: "end_turn", usage });
    return Response.json({ content: [{ type: "text", text: JSON.stringify(DRAFT || { reply: "Thanks!", handoff: false, intent: "client" }) }], stop_reason: "end_turn", usage });
  }
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const acad = (await import(WC + "?notes92")).default, studio = (await import(W + "?notes92s")).default;
const base = { COMMAND_2FA: "off", SEAL_KEY: "a".repeat(64), SUPABASE_SECRET_KEY: "s", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_TIMEOUT_MS: "500", BRAIN_QA: "off" };
const envC = { ...base, STUDIO_TEST_KEY: "acad-key", FLEET_TOKEN: "ab".repeat(24), SUPABASE_URL: "https://sb-acad.test", GHL_LOCATION_ID: "loc-acad", PUBLIC_ORIGIN: "https://test-academy.test" };
const envC2 = { ...base, STUDIO_TEST_KEY: "acad2-key", FLEET_TOKEN: "cd".repeat(24), SUPABASE_URL: "https://sb-acad2.test", GHL_LOCATION_ID: "loc-acad2", PUBLIC_ORIGIN: "https://second-academy.test", ANTHROPIC_API_KEY: "fake-anthropic" };
const envS = { ...base, STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "b".repeat(64), SUPABASE_URL: "https://sb-studio.test", GHL_LOCATION_ID: "loc-studio", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
const drain = async () => { for (let i = 0; i < 20 && waits.length; i++) await Promise.all(waits.splice(0)); if (globalThis.__sfMeterP) await globalThis.__sfMeterP; };
const call = async (w, e, p, b) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/team" + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + e.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), e, ctx); await drain(); let j = null; try { j = await r.json(); } catch {} return { s: r.status, j }; };
const hookKey = async (k) => [...new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode("inbox:" + k)))].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 28);
const hook = async (w, e, cid) => { waits.length = 0; const r = await w.fetch(new Request(e.PUBLIC_ORIGIN + "/api/v1/inbox/ghl/" + (await hookKey(e.STUDIO_TEST_KEY)), { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "InboundMessage", contactId: cid, messageType: "SMS", body: LAST[cid].body }) }), e, ctx); await drain(); return r.status; };
const notes = (cid) => (NOTES[cid] || []).map((x) => x.body);

let r = await call(acad, { ...envC, ANTHROPIC_API_KEY: "fake-anthropic" }, "/instance", { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", timezone: "Australia/Sydney", brief: "Reformer pilates classes in Sydney.", modules: {} });
assert(r.s === 200, "Test Academy's profile is saved on its client Command (" + r.s + " " + JSON.stringify(r.j).slice(0, 160) + ")");

// 1. No AI key: the message is handed to the owner, and the contact note names Tess
say("ct1", "My class was cancelled and nobody told me. Can someone call me?");
await hook(acad, envC, "ct1");
const h1 = notes("ct1").find((b) => /^Command flagged this SMS message for /.test(b)) || "";
assert(/^Command flagged this SMS message for Tess: AI not connected/.test(h1), "The hand-off note on the client's contact says \"for Tess\" (" + JSON.stringify(h1.slice(0, 60)) + ")");
assert(/They wrote: My class was cancelled/.test(h1), "...and keeps what the customer wrote");
assert(!notes("ct1").some((b) => /\bTy\b/.test(b)), "No note on the client's contact names Ty");
assert((TAGS.ct1 || []).includes("needs-ty"), "The contact is still tagged needs-ty, so follow-ups stop as before");
assert(!sent.length, "Nothing is sent to the customer");

// 2. With an AI key, a thank-you the lead check lets go quietly: the note says it didn't bother Tess
say("ct2", "Thanks heaps, see you next week");
DRAFT = { reply: "", handoff: true, reason: "just a friendly note" };
await hook(acad, { ...envC, ANTHROPIC_API_KEY: "fake-anthropic" }, "ct2");
const q2 = notes("ct2").find((b) => /^Command saw this SMS message/.test(b)) || "";
assert(/^Command saw this SMS message and didn't bother Tess \(a thank-you\): Thanks heaps/.test(q2), "The quiet note on the client's contact says \"didn't bother Tess\" (" + JSON.stringify(q2.slice(0, 70)) + ")");
assert(!notes("ct2").some((b) => /\bTy\b/.test(b)) && !(TAGS.ct2 || []).length, "No Ty, and a quiet message isn't tagged");

// 3. A client Command with no owner name in its profile says "the owner"
r = await call(acad, envC2, "/instance", { business_name: "Second Academy", timezone: "Australia/Sydney", modules: {} });
DRAFT = { reply: "", handoff: true, reason: "a complaint about a refund" };
say("ct3", "I want a refund for last month please");
await hook(acad, envC2, "ct3");
const h3 = notes("ct3").find((b) => /^Command flagged/.test(b)) || "";
assert(/^Command flagged this SMS message for the owner: a complaint about a refund/.test(h3), "With no owner name the note says \"for the owner\" (" + JSON.stringify(h3.slice(0, 60)) + ")");
LEAD = { lead: false, needs_ty: false, why: "a meme" }; DRAFT = { reply: "", handoff: true, reason: "just a friendly note" };
say("ct4", "haha love it");
await hook(acad, envC2, "ct4");
assert(notes("ct4").some((b) => /^Command saw this SMS message and didn't bother the owner \(a meme\)/.test(b)), "...and the quiet note says \"didn't bother the owner\"");
assert(!["ct1", "ct2", "ct3", "ct4"].flatMap(notes).some((b) => /\bTy\b|Studio Flow/.test(b)), "No Studio words in any client contact note");

// 4. Studio's own Command is unchanged: "for Ty"
say("ct9", "Can Ty call me about my website?");
await hook(studio, envS, "ct9");
const h9 = notes("ct9").find((b) => /^Command flagged/.test(b)) || "";
assert(/^Command flagged this SMS message for Ty: AI not connected/.test(h9), "Studio's own contact note still says \"for Ty\" (" + JSON.stringify(h9.slice(0, 60)) + ")");

console.log(bad ? "contact notes owner 92: " + bad + " failed" : "contact notes owner 92: all " + n + " passed");
if (bad) { console.log(errs.slice(-8).join("\n")); process.exit(1); }
