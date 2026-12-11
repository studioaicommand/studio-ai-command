// v237 Changes by text (Ty, 10 Dec). The owner tells Command something changed ("closed 24 Dec to 2 Jan", "we've added
// Pilates on Saturdays", "consults are now $95"). Command writes it as one clear fact and asks the owner to approve it.
// Approved facts go into the business brief that the inbox, website receptionist, phone follow-ups and the AI team all
// read, with "these win over anything else". Temporary ones carry dates and stop applying by themselves.
var BIZ_UPD_MAX = 25;
// v256 "today" is the Command's own day: the client's time zone on a client copy, Brisbane on Studio's own Command.
function bizToday(now = new Date(), tz) { return new Intl.DateTimeFormat("en-CA", { timeZone: tz || "Australia/Brisbane" }).format(now); }
async function bizTz(env) { return typeof localTz === "function" ? await localTz(env).catch(() => undefined) : undefined; }
function bizDate(s) { return /^\d{4}-\d{2}-\d{2}$/.test(String(s || "")) ? String(s) : null; }
async function bizUpdates(env) { const x = await secGet(env, "biz_updates").catch(() => null); return Array.isArray(x?.items) ? x.items : []; }
function bizActive(items, now = new Date(), tz) {
  const d = bizToday(now, tz);
  return items.filter((u) => u && u.fact && !u.removed && (!u.ends || u.ends >= d));
}
async function bizUpdateApply(env, p) {
  const fact = String(p.fact || "").replace(/\s+/g, " ").trim().slice(0, 400);
  if (!fact) throw new Error("There's no update to save.");
  const items = await bizUpdates(env);
  const it = { id: crypto.randomUUID(), fact, kind: p.kind || "other", starts: bizDate(p.starts), ends: bizDate(p.ends), added_at: new Date().toISOString() };
  const keep = bizActive(items, new Date(), await bizTz(env)).filter((u) => u.fact.toLowerCase() !== fact.toLowerCase()).slice(-(BIZ_UPD_MAX - 1));
  await secPut(env, "biz_updates", { items: [...keep, it] });
  globalThis.__sfBriefBust = Date.now();
  return { ok: true, note: "Saved. Customers are told this from now on" + (it.ends ? ", until " + it.ends : "") + ". If your phone receptionist runs on GoHighLevel, add it to its knowledge base there too." };
}
async function bizUpdateRemove(env, id) {
  const items = await bizUpdates(env);
  await secPut(env, "biz_updates", { items: items.map((u) => u.id === id ? { ...u, removed: true } : u).filter((u) => !u.removed) });
  globalThis.__sfBriefBust = Date.now();
  return { ok: true };
}
// The block that goes into every AI's brief. Future-dated items are told as "from <date>", so a receptionist can warn early.
function bizBriefBlock(items, now = new Date(), tz) {
  const act = bizActive(items, now, tz);
  if (!act.length) return "";
  const d = bizToday(now, tz);
  return "\nLATEST UPDATES FROM THE OWNER (newest first. These are current and win over anything else, including the website)\n" + act.slice().reverse().map((u) => "- " + u.fact + (u.starts && u.starts > d ? " (applies from " + u.starts + ")" : "") + (u.ends ? " (until " + u.ends + ")" : "")).join("\n");
}
async function bizRoute(p, m, body, env) {
  if (p === "/biz-updates" && m === "GET") return { ok: true, items: bizActive(await bizUpdates(env), new Date(), await bizTz(env)) };
  if (p === "/biz-updates/remove" && m === "POST") return bizUpdateRemove(env, String(body?.id || ""));
  if (p === "/biz-updates" && m === "POST") {
    if (!String(body?.fact || "").trim()) return { error: "Write the update first." };
    return bizUpdateApply(env, { fact: body.fact, kind: body.kind, starts: body.starts, ends: body.ends });
  }
  return null;
}
