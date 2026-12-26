// src/lib/db.js
var db_exports = {};
__export(db_exports, {
  enc: () => enc,
  hoursAgo: () => hoursAgo,
  insert: () => insert,
  insertIgnore: () => insertIgnore,
  now: () => now,
  remove: () => remove,
  select: () => select,
  update: () => update,
  upsert: () => upsert
});
var enc = encodeURIComponent;
var shortName = (n) => { const v = String(n || "").replace(/\s*\([^)]*\)\s*/g, " ").replace(/\s+(Pty\.?\s*Ltd\.?|Pty|Ltd)\.?$/i, "").replace(/\s+/g, " ").trim(); return v.length >= 3 ? v : String(n || "").trim(); };
// Keep ONE callable number: "(07) 3839 8228 (CBD); (07) 3207 9000" -> "(07) 3839 8228".
function onePhone(v) {
  if (v == null) return v;
  const raw = String(v).trim();
  if (!raw) return null;
  for (const part of raw.split(/\s*(?:;|,|\/|\||\bor\b|&|\band\b|\n)\s*/i)) {
    const clean = part.replace(/\([^)]*[a-z][^)]*\)/gi, " ").replace(/[a-z:]+/gi, " ").replace(/[^\d+()\s-]/g, " ").replace(/\s+/g, " ").trim();
    if (clean.replace(/\D/g, "").length >= 8) return clean.replace(/^[-\s]+|[-\s(]+$/g, "");
  }
  return raw.slice(0, 40);
}
const phoneRows = (b) => Array.isArray(b) ? b.map((r) => r && typeof r === "object" && "phone" in r ? { ...r, phone: onePhone(r.phone) } : r) : b && typeof b === "object" && "phone" in b ? { ...b, phone: onePhone(b.phone) } : b;
// v208: every Supabase call has a time limit, and short-lived trouble is retried.
// Reads (GET) retry once on a timeout, a network error or a 5xx, and up to twice on 429.
// Writes retry only on 429 (the request was turned away, so nothing was saved twice).
// When a database keeps failing, retries pause for 60 seconds for that database only, so a
// down database doesn't make the hourly run wait three times as long on every call.
var DB_TROUBLE = {};
var DB_TROUBLE_MS = 6e4;
var dbWait = (ms) => new Promise((r) => setTimeout(r, ms));
function dbRetryDelay(res, attempt) {
  const ra = Number(res && res.headers && res.headers.get && res.headers.get("retry-after"));
  if (ra > 0) return Math.min(ra * 1000, 2000);
  return 250 * attempt;
}
async function call(env, method, path, body, prefer) {
  if (body && /^agent_prospects(\?|$)/.test(path) && (method === "POST" || method === "PATCH")) body = phoneRows(body);
  const headers = {
    apikey: env.SUPABASE_SERVICE_ROLE_KEY,
    Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
    "Content-Type": "application/json"
  };
  if (prefer) headers.Prefer = prefer;
  const table = path.split("?")[0];
  const read = method === "GET";
  const dbKey = String(env.SUPABASE_URL || "");
  const troubled = () => (DB_TROUBLE[dbKey] || 0) > Date.now();
  const payload = body === void 0 ? void 0 : JSON.stringify(body);
  for (let attempt = 1; ; attempt++) {
    const limitMs = dbLimit(env, !read), hung = dbHung(env); // v502 shorter once a webhook has met a database that never answers (045)
    const ac = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), limitMs) : null;
    let res, err;
    try {
      res = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, { method, headers, body: payload, ...ac ? { signal: ac.signal } : {} });
    } catch (x) {
      err = ac && ac.signal.aborted ? new Error(`Supabase ${method} ${table} timed out after ${Math.round(limitMs / 1000)}s`) : x;
    } finally { if (timer) clearTimeout(timer); }
    dbHeard(env, !!(ac && ac.signal.aborted), !!res);
    const busy = !!res && res.status === 429;
    const flaky = !!err || (!!res && res.status >= 500);
    const again = !troubled() && !(hung && err) && (busy ? attempt <= 2 : read && flaky && attempt <= 1);
    if (again) { await dbWait(dbRetryDelay(res, attempt)); continue; }
    if (err) { if (read || attempt > 1) DB_TROUBLE[dbKey] = Date.now() + DB_TROUBLE_MS; throw err; }
    if (!res.ok) {
      if (busy || flaky) DB_TROUBLE[dbKey] = Date.now() + DB_TROUBLE_MS;
      throw new Error(`Supabase ${method} ${table} ${res.status}: ${(await res.text()).slice(0, 300)}`);
    }
    if (attempt > 1) delete DB_TROUBLE[dbKey];
    const text = await res.text();
    return text ? JSON.parse(text) : [];
  }
}
var select = (env, table, query = "") => call(env, "GET", `${table}?${query}`);
var insert = async (env,table,rows) => {
  const saved=await call(env,"POST",table,rows,"return=representation");
  if(['team_messages','team_reports','team_audit','team_actions'].includes(table))await archiveExistingRows(env,table,saved).catch(e=>console.error('Archive copy needs backfill:',table,e.message));
  return saved;
};
var upsert = (env, table, rows, onConflict) => call(env, "POST", `${table}?on_conflict=${onConflict}`, rows, "resolution=merge-duplicates,return=representation");
var insertIgnore = async (env,table,rows,onConflict) => { const saved=await call(env,"POST",`${table}?on_conflict=${onConflict}`,rows,"resolution=ignore-duplicates,return=representation");if(table==="team_actions")await archiveExistingRows(env,table,saved).catch(e=>console.error("Action archive:",e.message));return saved; };
var update = async (env,table,query,patch) => { const saved=await call(env,"PATCH",`${table}?${query}`,patch,"return=representation");if(table==="team_actions")await archiveExistingRows(env,table,saved).catch(e=>console.error("Action archive:",e.message));return saved; };
var now = () => (/* @__PURE__ */ new Date()).toISOString();
var hoursAgo = (h) => new Date(Date.now() - h * 36e5).toISOString();
var remove = (env, table, query) => call(env, "DELETE", `${table}?${query}`);

