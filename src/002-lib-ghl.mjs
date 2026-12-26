// src/lib/ghl.js
var ghl_exports = {};
__export(ghl_exports, {
  addNote: () => addNote,
  addTags: () => addTags,
  addToWorkflow: () => addToWorkflow,
  countByTag: () => countByTag,
  createTask: () => createTask,
  enabled: () => enabled,
  findByEmail: () => findByEmail,
  getContact: () => getContact,
  getMessages: () => getMessages,
  listCustomFields: () => listCustomFields,
  listEvents: () => listEvents,
  listLocationTags: () => listLocationTags,
  listPipelines: () => listPipelines,
  listWorkflows: () => listWorkflows,
  removeTags: () => removeTags,
  searchByTag: () => searchByTag,
  searchContacts: () => searchContacts,
  searchConversations: () => searchConversations,
  searchOpportunities: () => searchOpportunities,
  sendEmail: () => sendEmail,
  sendSms: () => sendSms,
  setOpportunityStatus: () => setOpportunityStatus,
  updateContact: () => updateContact,
  upsertContact: () => upsertContact,
  upsertFields: () => upsertFields
});
// v255 optional tz: a client's own time zone (from localTz), Brisbane when none or not a real zone
var fmtBne = (iso, tz) => { const t = Date.parse(iso || ""); return t ? new Date(t).toLocaleString("en-AU", { timeZone: tz && typeof tzValid === "function" && tzValid(tz) ? tz : "Australia/Brisbane", weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : String(iso || "?"); };
var GHL = "https://services.leadconnectorhq.com";
// v215: every GoHighLevel call has a time limit, and short-lived trouble is retried (SHOULD 5b).
// A 429 means GHL turned the request away (nothing was done), so any call is retried up to twice,
// honouring Retry-After (max 2s). Timeouts, network errors and 5xx are retried once for reads only
// (GET and contact searches): a message send or any other write that may have gone through is never
// repeated, so nobody gets a message twice. When one GHL account keeps failing, retries pause for 60
// seconds for that account only (another client's account still gets its retry).
var GHL_TROUBLE = {};
var GHL_TROUBLE_MS = 6e4;
var ghlWait = (ms) => new Promise((r) => setTimeout(r, ms));
function ghlRetryDelay(res, attempt) {
  const ra = Number(res && res.headers && res.headers.get && res.headers.get("retry-after"));
  if (ra > 0) return Math.min(ra * 1000, 2000);
  return 250 * attempt;
}
// v503 (SHOULD 129) Cloudflare ends a webhook's work about 30 seconds after its answer, so when GoHighLevel takes calls and
// never answers, a job marked done can't give it 20 seconds a read, twice: the job was lost before it was noted to try later.
// For a job marked done (ghlQuick, on the webhook's env.__quick from dbQuick in 045) a read may take 8 seconds, and once one
// has gone unanswered the next ones get 2, with no second try, until one is answered (then 4, then 2). Putting the review tag
// on gets what's left of the webhook's first 14 seconds, 2 at least: a tag that timed out is noted as one that may have been
// taken, and the contact is read before it's tried again. A message to a customer keeps the full time, and so does everything
// else in Command, a customer's own message coming in included: its conversation is needed whole, and the hourly sweep is
// there for one that was cut off.
var GHL_QUICK_MS = 8e3, GHL_QUICK_HUNG_MS = 2e3, GHL_QUICK_TAG_MS = 2e3, GHL_QUICK_TAG_END_MS = 14e3;
function ghlQuick(env) { if (env.__quick) env.__quick.ghlMs = GHL_QUICK_MS; }
function ghlLimit(env, read, tagging) {
  const full = Math.max(1, Number(env.GHL_TIMEOUT_MS) || 2e4), Q = env.__quick;
  if (!Q || !Q.ghlMs) return full;
  if (read) return Math.min(full, Q.ghlHung ? GHL_QUICK_HUNG_MS : Q.ghlMs);
  return tagging ? Math.min(full, Math.max(GHL_QUICK_TAG_MS, Q.at + GHL_QUICK_TAG_END_MS - Date.now())) : full;
}
function ghlHeard(env, timedOut, answered) {
  const Q = env.__quick;
  if (!Q || !Q.ghlMs) return;
  if (timedOut) { if (!Q.ghlHung) Q.ghlMs = Math.max(GHL_QUICK_HUNG_MS, Q.ghlMs / 2); Q.ghlHung = true; } else if (answered) Q.ghlHung = false;
}
async function req(env, method, path, body, version = "2021-07-28") {
  body = tyStrip(body);
  if (path === "/conversations/messages" && body && typeof body === "object" && typeof instGet === "function") { const i128 = await instGet(env).catch(() => null);
    // v299 (R23d) a client copy whose profile can't be read right now never sends Studio's names: hold the message
    if ((!i128 || i128.unread) && !(typeof sfStudioHost === "function" && sfStudioHost(env)) && ["subject", "html", "message"].some((k) => typeof body[k] === "string" && /Studio Flow|Studio AI|\bTy\b/.test(body[k]))) throw Object.assign(new Error("Not sent: Command couldn't read this business's profile just now, so the message could have gone out with the wrong business name. Try again in a minute."), { ghlSend: "held" });
    if (i128 && i128.custom) { body = { ...body }; for (const k of ["subject", "html", "message"]) if (typeof body[k] === "string") body[k] = instRewriteOut(body[k], i128); } }
  const where = path.split("?")[0];
  const read = method === "GET" || (method === "POST" && /^\/contacts\/search(\/|$)/.test(where));
  const key = String(env.GHL_LOCATION_ID || "") + "|" + String(env.GHL_TOKEN || "").slice(-6);
  const tagging = method === "POST" && /^\/contacts\/[^/]+\/tags$/.test(where);
  const troubled = () => (GHL_TROUBLE[key] || 0) > Date.now();
  const headers = {
    Authorization: `Bearer ${env.GHL_TOKEN}`,
    Version: version,
    "Content-Type": "application/json",
    Accept: "application/json"
  };
  const payload = body ? JSON.stringify(body) : void 0;
  for (let attempt = 1; ; attempt++) {
    const limitMs = ghlLimit(env, read, tagging), hung = !!(env.__quick && env.__quick.ghlHung);
    const ac = typeof AbortController === "function" ? new AbortController() : null;
    const timer = ac ? setTimeout(() => ac.abort(), limitMs) : null;
    let res, err;
    try {
      res = await fetch(`${GHL}${path}`, { method, headers, body: payload, ...ac ? { signal: ac.signal } : {} });
    } catch (x) {
      err = ac && ac.signal.aborted ? new Error(`GHL ${method} ${where} timed out after ${Math.round(limitMs / 1000)}s`) : x;
    } finally { if (timer) clearTimeout(timer); }
    ghlHeard(env, !res && !!(ac && ac.signal.aborted), !!res);
    const busy = !!res && res.status === 429;
    const flaky = !!err || (!!res && res.status >= 500);
    const again = !troubled() && !(hung && err) && (busy ? attempt <= 2 : read && flaky && attempt <= 1);
    if (again) { await ghlWait(ghlRetryDelay(res, attempt)); continue; }
    if (err) { if (read || attempt > 1) GHL_TROUBLE[key] = Date.now() + GHL_TROUBLE_MS; throw ghlSendTag(err, method, where, 0); }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (busy || flaky) GHL_TROUBLE[key] = Date.now() + GHL_TROUBLE_MS;
      throw ghlSendTag(new Error(`GHL ${method} ${where} ${res.status}: ${JSON.stringify(data).slice(0, 300)}`), method, where, res.status, data);
    }
    if (attempt > 1) delete GHL_TROUBLE[key];
    return data;
  }
}
// v482 (SHOULD 105) what a failed message send means, so the owner is told in plain words: "refused" GoHighLevel answered no
// (nothing went), "busy" it turned every try away (429, nothing went), anything else (a 5xx, a timeout, no answer) is
// "unsure": it may have gone. "held" is Command's own check above, before anything was asked of GoHighLevel.
var GHL_REFUSED = new Set([400, 401, 402, 403, 404, 410, 422]);
function ghlSendTag(err, method, where, status, data) {
  if (method !== "POST" || where !== "/conversations/messages") return err;
  const e = err && typeof err === "object" ? err : new Error(String(err));
  try { e.ghlSend = status === 429 ? "busy" : GHL_REFUSED.has(status) ? "refused" : "unsure"; e.ghlStatus = status; e.ghlSaid = data && typeof data.message === "string" ? data.message : ""; } catch { return Object.assign(new Error(String((err && err.message) || err)), { ghlSend: "unsure" }); }
  return e;
}
var enabled = (env) => Boolean(env.GHL_TOKEN && env.GHL_LOCATION_ID);
// v481 (R46) a check before an approved message goes that GoHighLevel couldn't answer: nothing was sent, so approveAction
// keeps the card waiting (retryable) and "try again" is true. Never used once a send has been tried: that might have gone.
var checkLater = (msg) => Object.assign(new Error(msg), { retryable: true });
// GoHighLevel answered, and the thing asked for isn't there any more: trying again would never help
var ghlGone = (err) => { const m = String((err && err.message) || err || ""); return / (404|410): /.test(m) || / (400|422): .*not ?found/i.test(m); };
var q = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== void 0 && v !== null && v !== "")).toString();
async function upsertContact(env, { email, firstName, tags = [], source = "Instagram DM agent" }) {
  const data = await req(env, "POST", "/contacts/upsert", {
    locationId: env.GHL_LOCATION_ID,
    email,
    firstName: firstName || void 0,
    source,
    tags
  });
  return data?.contact?.id;
}
var addTags = (env, contactId2, tags) => req(env, "POST", `/contacts/${contactId2}/tags`, { tags });
var removeTags = (env, contactId2, tags) => req(env, "DELETE", `/contacts/${contactId2}/tags`, { tags });
var addNote = (env, contactId2, body) => req(env, "POST", `/contacts/${contactId2}/notes`, { body });
var getContact = (env, contactId2) => req(env, "GET", `/contacts/${contactId2}`);
var searchContacts = (env, query, limit = 20) => req(env, "POST", "/contacts/search", { locationId: env.GHL_LOCATION_ID, pageLimit: limit, query: query || void 0 });
var createTask = (env, contactId2, { title, body, dueDate }) => req(env, "POST", `/contacts/${contactId2}/tasks`, { title, body: body || "", dueDate, completed: false });
var listPipelines = (env) => req(env, "GET", `/opportunities/pipelines?${q({ locationId: env.GHL_LOCATION_ID })}`);
var searchOpportunities = (env, { pipeline_id, status, query, limit = 50 } = {}) => req(env, "GET", `/opportunities/search?${q({ location_id: env.GHL_LOCATION_ID, pipeline_id, status, q: query, limit })}`);
var setOpportunityStatus = (env, id, status) => req(env, "PUT", `/opportunities/${id}/status`, { status });
var listEvents = (env, startMs, endMs, calendarId) => req(env, "GET", `/calendars/events?${q({ locationId: env.GHL_LOCATION_ID, calendarId: calendarId || env.GHL_CALENDAR_ID, startTime: startMs, endTime: endMs })}`);
var sendEmail = (env, contactId2, subject, html) => req(env, "POST", "/conversations/messages", { type: "Email", contactId: contactId2, subject, html }, "2021-04-15");
var sendSms = (env, contactId2, message) => req(env, "POST", "/conversations/messages", { type: "SMS", contactId: contactId2, message }, "2021-04-15");
var searchConversations = (env, { limit = 15, unreadOnly = false } = {}) => req(env, "GET", `/conversations/search?${q({ locationId: env.GHL_LOCATION_ID, limit, sortBy: "last_message_date", sort: "desc", status: unreadOnly ? "unread" : void 0 })}`, void 0, "2021-04-15");
var getMessages = (env, conversationId, limit = 10) => req(env, "GET", `/conversations/${conversationId}/messages?${q({ limit })}`, void 0, "2021-04-15");
var listCustomFields = (env) => req(env, "GET", `/locations/${env.GHL_LOCATION_ID}/customFields`);
var listLocationTags = (env) => req(env, "GET", `/locations/${env.GHL_LOCATION_ID}/tags`);
var listWorkflows = (env) => req(env, "GET", `/workflows/?${q({ locationId: env.GHL_LOCATION_ID })}`);
var addToWorkflow = (env, contactId2, workflowId) => req(env, "POST", `/contacts/${contactId2}/workflow/${workflowId}`, {});
var findByEmail = (env, email) => req(env, "GET", `/contacts/search/duplicate?${q({ locationId: env.GHL_LOCATION_ID, email })}`).then((d) => d?.contact || null);
async function upsertFields(env, fields) {
  const data = await req(env, "POST", "/contacts/upsert", { locationId: env.GHL_LOCATION_ID, ...fields });
  return data?.contact || null;
}
var updateContact = (env, contactId2, fields) => req(env, "PUT", `/contacts/${contactId2}`, fields);
async function countByTag(env, tag) {
  const d = await req(env, "POST", "/contacts/search", { locationId: env.GHL_LOCATION_ID, pageLimit: 1, filters: [{ field: "tags", operator: "contains", value: tag }] });
  return d?.total ?? d?.meta?.total ?? (d?.contacts || []).length;
}
async function searchByTag(env, tag, limit = 5) {
  const d = await req(env, "POST", "/contacts/search", { locationId: env.GHL_LOCATION_ID, pageLimit: limit, filters: [{ field: "tags", operator: "contains", value: tag }] });
  return d?.contacts || [];
}

