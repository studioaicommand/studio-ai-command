// v388 red team R40 (19 Dec 2026 20:35): two extra-AI packs paid at the same moment credited only one, and both were
// reported as added. The client read the one "ai_topups" record, added its pack and wrote the whole record back, so the
// second write wiped the first pack while both answers said ok; Studio then marked both checkouts as credited and its
// hourly check never tried the lost one again. Studio's own "topup_credited" list had the same read-then-write.
// Here the database answers every call in 15 ms and honours Supabase's insert-or-ignore, as the real one does.
// Now: 2 and 5 different packs at once add up to the sum of the packs; the same pack sent twice at once counts once and
// one answer says it was already added; the saved monthly limit counts every pack; a pack credited before this version
// still counts once; on Studio, two paid checkouts landing at once (and a redirect with the hourly check at once) are
// both credited, both stay marked, Ty is told once per pack, and the next hourly check adds nothing more.
const W = process.argv[2] || new URL("../worker.mjs", import.meta.url).pathname;
const fails = []; const ok = (c, m) => { if (!c) fails.push(m); else console.log("✓", m); };
const DBS = { "sb-studio.test": { team_settings: [{ key: "telegram", value: { chat_id: 9 } }] }, "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
const tg = []; const SESS = {};
let seq = 0;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte|like)\.(.*)$/); if (!m) return true; const val = String(r[k] ?? ""); if (m[1] === "like") return new RegExp("^" + m[2].replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$").test(val); return m[1] === "eq" ? val === m[2] : val >= m[2]; });
let studio, client, envS, envC;
const waits = [];
const ctx = { waitUntil(p) { waits.push(Promise.resolve(p).catch(() => {})); } };
const settle = async () => { for (let i = 0; i < 5; i++) { await Promise.all(waits.splice(0)); await sleep(20); } };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { await sleep(15); const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    const prefer = JSON.stringify(init.headers || {});
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)).map((r) => JSON.parse(JSON.stringify(r))));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); const out = [];
      for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) { if (/ignore-duplicates/.test(prefer)) continue; t[i] = r; } else t.push(r); } else t.push(r); out.push(r); }
      return Response.json(out); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (host === "client.test") return client.fetch(new Request(u, init), envC, ctx);
  if (u.startsWith("https://api.stripe.com/v1/")) { const pth = u.slice("https://api.stripe.com/v1".length); await sleep(10); if (/^\/checkout\/sessions\/[^/?]+\/line_items/.test(pth)) return Response.json({ data: [{ quantity: 1, price: { unit_amount: 9900 } }] }); const mm = pth.match(/^\/checkout\/sessions\/([^/?]+)$/); if (mm) return SESS[mm[1]] ? Response.json(SESS[mm[1]]) : Response.json({ error: { message: "No such session" } }, { status: 404 }); if (/^\/checkout\/sessions\?/.test(pth)) return Response.json({ data: Object.values(SESS).filter((x) => x.listed) }); return Response.json({}); }
  if (u.includes("api.telegram.org")) { tg.push(body?.chat_id + ":" + (body?.text || "")); return Response.json({ ok: true, result: { message_id: 1 } }); }
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  return Response.json({}); };
studio = (await import(W + "?studio")).default;
client = (await import(W + "?client")).default;
const FT = "cd".repeat(24);
envS = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "studio-key", SEAL_KEY: "s".repeat(64), SUPABASE_URL: "https://sb-studio.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", STRIPE_SECRET_KEY: "sk_test_fake", PUBLIC_ORIGIN: "https://studioflowandsystems.app" };
envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: FT, SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", PUBLIC_ORIGIN: "https://client.test" };
const callS = async (path, b) => { const r = await studio.fetch(new Request("https://studioflowandsystems.app" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer studio-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envS, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
const callC = async (path, b) => { const r = await client.fetch(new Request("https://client.test" + path, { method: b ? "POST" : "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: b ? JSON.stringify(b) : undefined }), envC, ctx); return { s: r.status, j: await r.json().catch(() => ({})) }; };
// exactly what Studio's fleet link sends the client for one paid checkout
const fleetTopup = async (session, usd = 50) => { const r = await client.fetch(new Request("https://client.test/api/v1/fleet/topup", { method: "POST", headers: { Authorization: "Bearer " + FT, "Content-Type": "application/json" }, body: JSON.stringify({ usd, session }) }), envC, ctx); return r.json().catch(() => ({})); };
const cron = async (w, env) => { waits.length = 0; await w.scheduled({ scheduledTime: Date.now() }, env, ctx); await settle(); };
const topups = async () => ((await callC("/api/v1/team/ai-allowance")).j.topup_usd || 0);
const fus = () => (DBS["sb-client.test"].team_settings.find((r) => r.key === "fair_use_status") || {}).value || {};
try {
  await callC("/api/v1/team/instance", { business_name: "Test Academy", owner_name: "Tess", template: "fitness_wellness", apply_template: true, modules: {} });
  const code = "SFC1." + Buffer.from(JSON.stringify({ h: "https://client.test", t: FT, b: "Test Academy" })).toString("base64url");
  let x = await callS("/api/v1/team/fleet/add", { code });
  ok(x.j.ok, "Studio connects Test Academy's Command");
  const itemId = (await callS("/api/v1/team/fleet")).j.items[0].id;
  DBS["sb-client.test"].team_usage = [{ id: "u1", created_at: new Date().toISOString(), cost_aud: 170 }];
  await cron(client, envC);
  ok((await callC("/api/v1/team/ai-allowance")).j.stopped === true, "Test Academy's AI has stopped at the monthly limit");
  x = await callS("/api/v1/team/topup-config", { url: "https://buy.stripe.com/test_r40", link_id: "plink_1R40", usd_per_pack: 50 });
  ok(x.j.ok, "Ty sets the extra-AI link");

  // two different paid packs reach the client at the same moment
  let rs = await Promise.all([fleetTopup("cs_test_AAAAAAAAAA"), fleetTopup("cs_test_BBBBBBBBBB")]);
  await settle();
  ok(rs.every((r) => r.ok && !r.already), "Both packs are answered as added");
  ok((await topups()) === 100, "Two packs paid at once add US$100, not US$50 (got US$" + (await topups()) + ")");
  ok(+fus().topup_usd === 100, "The saved monthly limit counts both packs (saved US$" + fus().topup_usd + ")");
  ok((await callC("/api/v1/team/ai-allowance")).j.stopped === false, "The client's AI is working again");

  // five at once
  rs = await Promise.all(["C", "D", "E", "F", "G"].map((c) => fleetTopup("cs_test_" + c.repeat(10))));
  await settle();
  ok(rs.every((r) => r.ok), "Five packs at once are all answered ok");
  ok((await topups()) === 350, "Five packs paid at once add US$250 more (total US$" + (await topups()) + " of US$350)");
  ok(+fus().topup_usd === 350, "The saved monthly limit counts all seven packs (saved US$" + fus().topup_usd + ")");

  // the same pack twice at once counts once
  rs = await Promise.all([fleetTopup("cs_test_HHHHHHHHHH"), fleetTopup("cs_test_HHHHHHHHHH")]);
  await settle();
  ok((await topups()) === 400, "The same pack sent twice at once counts once (total US$" + (await topups()) + " of US$400)");
  ok(rs.filter((r) => r.ok && !r.already).length === 1 && rs.filter((r) => r.ok && r.already).length === 1, "One answer adds it and the other says it was already added");
  ok((await fleetTopup("cs_test_AAAAAAAAAA")).already === true && (await topups()) === 400, "A pack sent again later still counts once");

  // a pack credited by an older version (the one ai_topups record) still counts, once
  const month = fus().month;
  DBS["sb-client.test"].team_settings.push({ key: "ai_topups", value: { month, usd: 50, sessions: ["cs_test_OLDOLDOLD1"] } });
  ok((await topups()) === 450, "A pack credited before this version still counts");
  ok((await fleetTopup("cs_test_OLDOLDOLD1")).already === true && (await topups()) === 450, "That older pack sent again is not added twice");
  // a row saved for an earlier month doesn't count this month
  DBS["sb-client.test"].team_settings.push({ key: "ai_topup:cs_test_LASTMONTH1", value: { month: "2001-01", usd: 50, session: "cs_test_LASTMONTH1" } });
  ok((await topups()) === 450, "A pack bought in an earlier month doesn't count this month");

  // Studio: two paid checkouts land at once (two Stripe redirects)
  const paid = (id, listed) => (SESS[id] = { id, currency: "aud", amount_total: 9900, payment_status: "paid", payment_link: "plink_1R40", client_reference_id: itemId, listed: !!listed });
  paid("cs_test_STUDIO0001"); paid("cs_test_STUDIO0002");
  tg.length = 0;
  const before = await topups();
  const red = await Promise.all(["cs_test_STUDIO0001", "cs_test_STUDIO0002"].map((id) => studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=" + id), envS, ctx)));
  await settle();
  ok(red.every((r) => r.status === 302 && /topup=ok/.test(r.headers.get("location") || "")), "Both buyers land back in their Command with the pack added");
  ok((await topups()) === before + 100, "Two checkouts paid at once through Studio add US$100 (added US$" + ((await topups()) - before) + ")");
  const marked = (id) => DBS["sb-studio.test"].team_settings.some((r) => r.key === "topup_done:" + id) || ((DBS["sb-studio.test"].team_settings.find((r) => r.key === "topup_credited") || {}).value?.ids || []).includes(id);
  ok(marked("cs_test_STUDIO0001") && marked("cs_test_STUDIO0002"), "Studio keeps both checkouts marked as credited");
  ok(tg.filter((t) => /^9:/.test(t) && /bought extra AI/.test(t)).length === 2, "Ty is told once for each pack");
  // a redirect and the hourly check land together for one more checkout
  paid("cs_test_STUDIO0003", true); SESS.cs_test_STUDIO0001.listed = true; SESS.cs_test_STUDIO0002.listed = true;
  tg.length = 0;
  const b2 = await topups();
  waits.length = 0;
  await Promise.all([studio.fetch(new Request("https://studioflowandsystems.app/api/v1/topup/done?session_id=cs_test_STUDIO0003"), envS, ctx), studio.scheduled({ scheduledTime: Date.now() }, envS, ctx)]);
  await settle();
  ok((await topups()) === b2 + 50, "A redirect and the hourly check at once add that pack once (added US$" + ((await topups()) - b2) + ")");
  ok(tg.filter((t) => /^9:/.test(t) && /bought extra AI/.test(t)).length === 1, "Ty is told once for that pack");
  const b3 = await topups(); tg.length = 0;
  await cron(studio, envS);
  ok((await topups()) === b3 && !tg.some((t) => /bought extra AI/.test(t)), "The next hourly check adds nothing more");
} catch (e) { fails.push("crashed: " + (e && e.stack || e)); }
if (fails.length) { for (const f of fails) console.log("FAIL:", f); process.exit(1); }
console.log("R40 extra-AI packs at once: all passed");
