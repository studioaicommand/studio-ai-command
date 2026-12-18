// v375 (SHOULD 57b): Settings › Upgrades on a client's Command. Each upgrade its plan can add is a plain-words card
// with its price where Ty set one (add-ons A$197 a month, website care from A$149 a month), an "Ask Studio Flow to
// switch this on" button, and an "Asked" state once asked; a failed ask keeps the button and says why. Studio's
// Client Commands shows each client's waiting asks next to the plan button. The screens are the real shipped app code
// (extracted from /app/app.js of the client build, "Test Academy"), driven against the real client worker. All mocked.
const ROOT = new URL("..", import.meta.url).pathname;
const assert = (c, m) => { if (!c) { console.error("FAIL:", m); process.exit(1); } console.log("✓", m); };
const DBS = { "sb-client.test": { team_settings: [{ key: "telegram", value: { chat_id: 7 } }] } };
let seq = 0, failSave = false;
const match = (r, qs) => [...new URLSearchParams(qs)].filter(([k]) => !["select", "limit", "order", "offset", "on_conflict"].includes(k)).every(([k, v]) => { const m = v.match(/^(eq|gte)\.(.*)$/); if (!m) return true; return m[1] === "eq" ? String(r[k] ?? "") === m[2] : String(r[k] ?? "") >= m[2]; });
const waits = []; const ctx = { waitUntil(p) { waits.push(p); }, passThroughOnException() {} };
globalThis.fetch = async (u, init = {}) => { u = String(u?.url || u); const m = (init.method || "GET").toUpperCase(); let body; try { body = init.body && typeof init.body === "string" ? JSON.parse(init.body) : undefined; } catch {}
  const host = (u.match(/^https:\/\/([^/]+)/) || [])[1];
  if (DBS[host]) { const DB = DBS[host]; const [path, qs = ""] = u.split("/rest/v1/")[1].split("?"); const t = DB[path] || (DB[path] = []); const q = decodeURIComponent(qs);
    if (failSave && m === "POST" && path === "team_settings" && [].concat(body || []).some((r) => r.key === "upgrade_asks")) return new Response("down", { status: 503 });
    if (m === "GET") return Response.json(t.filter((r) => match(r, q)));
    if (m === "POST") { const rows = [].concat(body).map((r) => ({ id: "id" + (++seq), created_at: new Date().toISOString(), ...r })); for (const r of rows) { if (path === "team_settings") { const i = t.findIndex((x) => x.key === r.key); if (i >= 0) t[i] = r; else t.push(r); } else t.push(r); } return Response.json(rows); }
    if (m === "PATCH") { const rows = t.filter((r) => match(r, q)); rows.forEach((r) => Object.assign(r, body)); return Response.json(rows); }
    if (m === "DELETE") { const gone = t.filter((r) => match(r, q)); for (const r of gone) t.splice(t.indexOf(r), 1); return Response.json(gone); }
    return Response.json([]); }
  if (u.includes("api.telegram.org")) return Response.json({ ok: true, result: { message_id: 1 } });
  if (u.includes("api.anthropic.com")) return Response.json({ content: [{ type: "text", text: "ok" }], stop_reason: "end_turn", usage: { input_tokens: 1, output_tokens: 1 } });
  if (u.includes("leadconnectorhq.com")) return Response.json({ calendars: [], events: [], conversations: [], contacts: [], messages: [], opportunities: [], pipelines: [], invoices: [], total: 0 });
  return Response.json({}); };
globalThis.caches = undefined;
const errs = []; const ce = console.error; console.error = (...a) => { if (String(a[0]).startsWith("FAIL:")) ce(...a); else errs.push(a.join(" ")); };
const client = (await import(ROOT + "worker-client.mjs?client57b")).default;
const envC = { COMMAND_2FA: "off", STUDIO_TEST_KEY: "client-key", FLEET_TOKEN: "ab".repeat(24), SEAL_KEY: "c".repeat(64), SUPABASE_URL: "https://sb-client.test", SUPABASE_SECRET_KEY: "s", ANTHROPIC_API_KEY: "a", TELEGRAM_BOT_TOKEN: "t", GHL_TOKEN: "g", GHL_LOCATION_ID: "loc-academy", PUBLIC_ORIGIN: "https://client.test" };
const { setPlan } = await import(ROOT + "test/lib/plan.mjs");
// the app's own team(): same errors as req() (a refused call throws its error message)
const team = async (p, o = {}) => { waits.length = 0; const r = await client.fetch(new Request("https://client.test/api/v1/team" + p, { method: o.method || "GET", headers: { Authorization: "Bearer client-key", "Content-Type": "application/json" }, body: o.body == null ? undefined : JSON.stringify(o.body) }), envC, ctx); await Promise.all(waits); const d = await r.json().catch(() => ({ ok: false, error: "HTTP " + r.status })); if (!r.ok || d.ok === false) throw new Error(d.error || "HTTP " + r.status); return d; };
await team("/instance", { method: "POST", body: { business_name: "Test Academy", owner_name: "Tess Tester", owner_first: "Tess", template: "courses_coaching", location: "Sydney NSW", modules: {} } });

// 1. Prices Ty set: each add-on A$197 a month; plans carry no price.
let d = await team("/upgrades");
assert(d.items.filter((i) => i.kind === "addon").length >= 7 && d.items.filter((i) => i.kind === "addon").every((i) => i.price === "A$197 a month"), "Core: every single add-on says A$197 a month");
assert(d.items.filter((i) => i.kind === "plan").every((i) => !i.price), "...and the plans show no price (Studio Flow talks those through)");

// 2. The screen: the real shipped app code.
const js = await (await client.fetch(new Request("https://client.test/app/app.js"), envC, ctx)).text();
try { new Function(js); } catch (e) { assert(false, "app.js parses: " + e.message); }
const a = js.indexOf("// v375 upgrades start"), b = js.indexOf("// v375 upgrades end");
assert(a > 0 && b > a, "The client's app ships the Upgrades screen code");
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => "&#" + c.charCodeAt(0) + ";");
const mk = (teamFn) => new Function("team", "esc", js.slice(a, b) + "\nreturn { upgScreenHtml, upgCardHtml, upgBtnHtml, flAsksHtml, upgAsk };")(teamFn, esc);
let U = mk(team);
let h = U.upgScreenHtml(d);
const cards = (h.match(/data-upg-card=/g) || []).length, asks = (h.match(/data-upg="/g) || []).length;
assert(cards === d.items.length && asks === d.items.length, "Core: one card per upgrade (" + cards + "), each with its Ask button");
assert(/Ask Studio Flow to switch this on/.test(h) && /data-nobrand/.test(h), "The button says 'Ask Studio Flow to switch this on' and is kept as Studio Flow (not white-labelled)");
assert(h.includes("Growth plan") && h.includes("Phone receptionist (add-on)") && h.includes("A$197 a month") && h.includes("YOUR PLAN · CORE"), "Cards name the Growth plan and each add-on in plain words with the add-on price, under 'Your plan: Core'");
assert(/Nothing switches on or is charged until you have agreed it with them/.test(h), "The screen says nothing switches on or is charged by itself");
assert(!/\bTy\b|Brazel|Growth Pack|Leak Report|Client Commands|undefined|NaN/.test(h), "The client screen names nothing of Studio's own and has no undefined/NaN");

// 3. Ask: saved, and the card turns to its asked state.
let r = await U.upgAsk("plan:growth");
assert(r.ok && r.at && /Studio Flow will be in touch about Growth plan/.test(r.message), "Tapping Ask on Growth sends it: " + r.message);
d = await team("/upgrades");
h = U.upgScreenHtml(d);
assert(/disabled data-upg-asked="plan:growth">Asked \d+ [A-Z][a-z]{2} · Studio Flow will be in touch/.test(h), "Reloaded, Growth shows 'Asked <date> · Studio Flow will be in touch' and can't be tapped again");
assert(!h.includes('data-upg="plan:growth"') && h.includes('data-upg="addon:phone"'), "...while the other upgrades still have their Ask button");
assert(U.upgBtnHtml({ id: "addon:phone", asked_at: r.at }).includes("disabled"), "The button the owner tapped turns into the asked state straight away");

// 4. A failed ask keeps the button and says why.
failSave = true;
r = await U.upgAsk("addon:phone");
failSave = false;
assert(!r.ok && /Couldn.t save that just now/.test(r.message) && !(await team("/upgrades")).items.find((i) => i.id === "addon:phone").asked_at, "Database down: the ask isn't saved, the owner is told why and the button stays (" + r.message.slice(0, 60) + "...)");
const U2 = mk(async () => { throw new Error("Couldn’t send that just now."); });
r = await U2.upgAsk("addon:phone");
assert(!r.ok && r.message === "Couldn’t send that just now.", "Offline: the ask reports the error, nothing is shown as asked");

// 5. Earlier asks can't be read: the screen says so.
assert(/Couldn’t check your earlier asks just now/.test(U.upgScreenHtml({ ...d, asks_readable: false })), "When earlier asks can't be read, the screen says so");

// 6. Multi-location: everything, plus the extras; website care shows its price.
await setPlan(client, envC, "https://client.test", "multi");
d = await team("/upgrades");
h = U.upgScreenHtml(d);
assert(d.everything && /You have everything\./.test(h) && h.includes("Website care") && h.includes("From A$149 a month") && h.includes("Extra AI pack"), "Multi-location: 'You have everything.' plus Extra AI pack and Website care (from A$149 a month)");
assert(!h.includes("A$197"), "...with no add-on prices");

// 7. Studio's Client Commands shows each client's waiting asks.
const fa = U.flAsksHtml({ upgrade_asks: [{ id: "x1", item: "plan:growth", label: "Growth plan", at: "2026-12-19T01:00:00Z" }, { id: "x2", item: "addon:phone", label: "Phone receptionist (add-on)", at: "2026-12-19T02:00:00Z" }] });
assert(/data-fl-asks/.test(fa) && fa.includes("Growth plan") && fa.includes("Phone receptionist (add-on)") && /Set it with the plan button/.test(fa), "Client Commands lists the asks next to the plan button");
assert(U.flAsksHtml({ upgrade_asks: [] }) === "" && U.flAsksHtml({}) === "", "...and nothing when there's no ask");

// 8. Wired in: a client sees Settings › Upgrades; Studio's own Command doesn't; plan-lock cards link to it.
const has = (s, m) => assert(js.includes(s), m);
has("VIEWS.upgrades = async (el) =>", "The Upgrades screen is a view");
has('upgrades: ["Upgrades",', "It has a title");
has("if (b.custom) { const sh = HUBS.find((h) => h[0] === 'settings'); if (sh && !sh[3].some((x) => x[0] === 'upgrades')) sh[3].push(['upgrades', 'Upgrades']); }", "A client's Command adds Upgrades to the Settings menu");
has("if (!b.custom) { INST_OFF.add('setup'); INST_OFF.add('upgrades'); }", "Studio's own Command never shows it");
has("new Set(['upgrades', 'home',", "It's on the client's list of screens");
has('href="#/upgrades">See what your plan can add</a>', "A 'part of Growth' card links to Upgrades");
has("'</a>' + flAsksHtml(x) + '</div>'", "Each Client Commands card shows the client's asks");
has("if (!INST || !INST.custom) { el.innerHTML = '<div class=\"empty\">This Command already has everything.</div>'; return; }", "Opened on Studio's own Command, the screen calls nothing");
console.error = ce;
console.log("upgrades-screen-57b-v375 OK");
