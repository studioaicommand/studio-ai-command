// v299 Red team R23d (found v297): a message going out through GoHighLevel on a client's copy only had Studio's names
// swapped for the client's when the instance profile could be read. On a copy with no fleet link, a database blip at
// that moment made instGet answer with Studio's own profile (and remember it as the last known brand), so the text went
// out saying "Studio Flow & Systems". Now a failed profile read never replaces what is known: the last known profile is
// used, and with none known the message is held when it names Studio (nothing goes out, the card says why).
// Studio's own copy (its own address) still sends its own words when the read fails.
import path from "node:path"; import { fileURLToPath } from "node:url";
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };

const DB = {}; let seq = 0; const sent = []; let instDown = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|in)\.(.*)$/); if (!m) return true; if (m[1] === "in") return m[2].replace(/^\(|\)$/g, "").split(",").includes(String(r[k] ?? "")); return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
globalThis.fetch = async (u, init = {}) => {
  u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (/^sb-/.test(host || "")) {
    const D = DB[host] || (DB[host] = {}); const [p, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = D[p] || (D[p] = []); const qq = decodeURIComponent(qs);
    if (instDown && p === "team_settings" && /key=eq\.instance(&|$)/.test(qq)) return new Response("upstream timeout", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, qq)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (p === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, qq)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const keep = t.filter((r) => !match(r, qq)); D[p] = keep; return Response.json([]); }
    return Response.json([]);
  }
  if (u.includes("services.leadconnectorhq.com")) {
    if (u.includes("/conversations/messages") && m === "POST") { sent.push({ host: init.__h, ...body }); return Response.json({ messageId: "out" + sent.length, conversationId: "cv1" }); }
    if (u.includes("/contacts/")) return Response.json({ contact: { id: "ct1", firstName: "Sam", tags: [] } });
    return Response.json({});
  }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  return Response.json({});
};
globalThis.caches = undefined;
const waits = []; const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const MSG = "Hi Sam, it's Studio Flow & Systems here. Your class is booked for Tuesday. Cheers, Ty";
const mkEnv = (sb, origin) => ({ COMMAND_2FA: "off", STUDIO_TEST_KEY: "k-" + sb, SEAL_KEY: "a".repeat(64), SUPABASE_URL: "https://" + sb, SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "fake-ghl", GHL_LOCATION_ID: "loc-" + sb, PUBLIC_ORIGIN: origin });
const seed = (sb, inst) => { DB[sb] = { team_settings: [{ key: "telegram", value: { chat_id: 7 } }].concat(inst ? [{ key: "instance", value: inst }] : []), team_actions: [] }; };
const card = (sb) => { const a = { id: "act" + (++seq), type: "ghl_sms", status: "pending", agent_id: "inbox", title: "Text Sam", params: { contact_id: "ct1", message: MSG }, created_at: new Date().toISOString() }; DB[sb].team_actions.push(a); return a; };
const go = async (w, env, p, b) => { waits.length = 0; const r = await w.fetch(new Request(env.PUBLIC_ORIGIN + p, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer " + env.STUDIO_TEST_KEY, "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), env, ctx); const j = await r.json().catch(() => ({})); await Promise.all(waits.splice(0)); return { s: r.status, j }; };
const ACADEMY = { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", modules: {} };
const realNow = Date.now;

// 1. A client's copy with no fleet link, cold start (no profile known yet), the profile read fails: nothing with Studio's name goes out.
{
  const sb = "sb-cold.test"; seed(sb, ACADEMY); const env = mkEnv(sb, "https://cold-academy.test");
  const w = (await import(path.join(ROOT, "worker-client.mjs") + "?r23d-cold")).default;
  const a = card(sb); instDown = true; sent.length = 0;
  const r = await go(w, env, "/api/v1/team/actions/" + a.id + "/approve", {});
  instDown = false;
  const leaked = sent.filter((x) => /Studio|\bTy\b/.test(JSON.stringify(x)));
  ok(leaked.length === 0, "Profile unreadable on a cold client copy: no message naming Studio or Ty goes out (sent: " + JSON.stringify(sent).slice(0, 200) + ")");
  const row = DB[sb].team_actions.find((x) => x.id === a.id);
  ok(sent.length === 0 && row && row.status !== "done" && row.status !== "executed", "The message is held, not sent (card " + row?.status + ", answer " + r.s + " " + JSON.stringify(r.j).slice(0, 160) + ")");
  ok(/couldn't read|try again/i.test(JSON.stringify(r.j) + JSON.stringify(row?.result || row?.error || "")), "The owner is told why it wasn't sent");
  // Once the profile can be read again, the same kind of card goes out in the client's own name.
  const b = card(sb); sent.length = 0;
  await go(w, env, "/api/v1/team/actions/" + b.id + "/approve", {});
  ok(sent.length === 1 && /Test Academy/.test(sent[0].message || "") && !/Studio/.test(sent[0].message || ""), "With the profile readable again the text goes out as Test Academy (" + JSON.stringify(sent[0]?.message || "").slice(0, 120) + ")");
}

// 2. Warm client copy (profile known), then a blip after the 30-second cache: the last known profile is used.
{
  const sb = "sb-warm.test"; seed(sb, ACADEMY); const env = mkEnv(sb, "https://warm-academy.test");
  const w = (await import(path.join(ROOT, "worker-client.mjs") + "?r23d-warm")).default;
  const a = card(sb); sent.length = 0;
  await go(w, env, "/api/v1/team/actions/" + a.id + "/approve", {});
  ok(sent.length === 1 && /Test Academy/.test(sent[0].message || ""), "Profile readable: the text goes out as Test Academy");
  Date.now = () => realNow() + 6e4; instDown = true;
  try {
    const b = card(sb); sent.length = 0;
    await go(w, env, "/api/v1/team/actions/" + b.id + "/approve", {});
    ok(sent.length === 1 && /Test Academy/.test(sent[0].message || "") && /Tess/.test(sent[0].message || "") && !/Studio|\bTy\b/.test(sent[0].message || ""), "A blip after the profile was known: the text still goes out as Test Academy, signed Tess (" + JSON.stringify(sent[0]?.message || "").slice(0, 140) + ")");
    // And the blip doesn't make the next send forget the brand either.
    const c = card(sb); sent.length = 0;
    await go(w, env, "/api/v1/team/actions/" + c.id + "/approve", {});
    ok(sent.length === 1 && !/Studio/.test(sent[0].message || ""), "A second send during the blip also stays in the client's name");
  } finally { Date.now = realNow; instDown = false; }
}

// 3. Studio's own Command (its own address): a failed profile read still sends Studio's own words, unchanged.
{
  const sb = "sb-studio.test"; seed(sb, null); const env = mkEnv(sb, "https://studioflowandsystems.app");
  const w = (await import(path.join(ROOT, "worker.mjs") + "?r23d-studio")).default;
  const a = card(sb); instDown = true; sent.length = 0;
  await go(w, env, "/api/v1/team/actions/" + a.id + "/approve", {});
  instDown = false;
  ok(sent.length === 1 && /Studio Flow & Systems/.test(sent[0].message || ""), "Studio's own Command still sends its own text when the profile read fails");
}

if (fails.length) { process.stderr.write("FAIL: " + fails.join("\nFAIL: ") + "\n"); process.exit(1); }
console.log("red team r23d: all passed");
