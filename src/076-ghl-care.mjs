// v270 GoHighLevel care (every plan). The owner asks in plain words ("change our Saturday hours to 9 to 1", "tag
// everyone who came to the winter workshop", "fix Jess's email"). Command reads what's there now, puts ONE card in
// front of the owner showing exactly what will change (before -> after), and changes it only when they approve.
// Every applied change is remembered with its "before", so the owner can undo it from Settings or Telegram. Undo puts
// back only what Command changed and skips anything someone has changed since. Funnel and website pages can't be
// edited through GoHighLevel's API, so those stay with Studio's care package.
var GC_KEY = "ghl_care";
var GC_FIELDS = { first_name: "firstName", last_name: "lastName", email: "email", phone: "phone", business_name: "companyName", website: "website", address: "address1", city: "city", state: "state", postcode: "postalCode" };
var GC_MAX_CONTACTS = 100;
const gcOk = (x) => /^[A-Za-z0-9_-]{2,64}$/.test(String(x || ""));
const gcTag = (t) => String(t || "").trim().toLowerCase().replace(/\s+/g, "-").slice(0, 40);
// v463 (SHOULD 98) undo of a tag change never takes an opt-out tag off, and leaves anyone whose tags changed since
var GC_OPTOUT_TAGS = ["unsubscribed", "do-not-contact", "opted-out", "outreach-opted-out", "dnd", "hold-do-not-send", "bounced", "email-bounced"];
const gcOptOut = (t) => GC_OPTOUT_TAGS.includes(String(t || "").toLowerCase());
const gcTagSet = (a) => [...new Set((a || []).map((t) => String(t).toLowerCase()))].sort().join("|");
const gcDayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
function gcHm(s) { const m = String(s || "").match(/^(\d{1,2}):(\d{2})$/); if (!m || +m[1] > 24 || +m[2] > 59) return null; return { h: +m[1], m: +m[2] }; }
function gcHoursText(openHours) {
  const by = {};
  for (const o of openHours || []) for (const d of o.daysOfTheWeek || []) by[d] = (o.hours || []).map((h) => String(h.openHour).padStart(2, "0") + ":" + String(h.openMinute || 0).padStart(2, "0") + "-" + String(h.closeHour).padStart(2, "0") + ":" + String(h.closeMinute || 0).padStart(2, "0")).join(", ");
  return [0, 1, 2, 3, 4, 5, 6].map((d) => gcDayNames[d] + " " + (by[d] || "closed")).join(", ");
}
async function gcLog(env) {
  const [r] = await select(env, "team_settings", `key=eq.${GC_KEY}&select=value&limit=1`);
  const v = (r && r.value) || {}; v.changes = Array.isArray(v.changes) ? v.changes : []; return v;
}
async function gcSave(env, v) { v.changes = v.changes.slice(-100); await upsert(env, "team_settings", [{ key: GC_KEY, value: v, updated_at: new Date().toISOString() }], "key"); }
const gcContactOf = async (env, id) => { const d = await getContact(env, id); return (d && (d.contact || d)) || {}; };
const gcName = (c) => [c.firstName, c.lastName].filter(Boolean).join(" ") || c.contactName || c.email || "a contact";
// v456 (15d2) products and prices: amounts are in the currency's main unit (99.5 = $99.50), as GoHighLevel keeps them
const gcEnc = encodeURIComponent;
function gcAmt(v) { if (v == null || String(v).trim() === "") return null; const n = Number(String(v).replace(/[^0-9.]/g, "")); if (!isFinite(n) || n <= 0 || n > 1000000 || !/\d/.test(String(v))) return NaN; return Math.round(n * 100) / 100; }
function gcMoney(n, cur, rec) {
  const c = String(cur || "AUD").toUpperCase(), sym = { AUD: "A$", USD: "US$", NZD: "NZ$", GBP: "£", EUR: "€", CAD: "C$" }[c] || c + " ";
  const iv = rec && rec.interval ? "/" + (Number(rec.intervalCount) > 1 ? rec.intervalCount + " " + rec.interval + "s" : rec.interval) : "";
  return n == null || n === "" ? "(none)" : sym + Number(n).toFixed(2) + iv;
}
const GC_PRODUCT_KEEP = ["name", "description", "productType", "image", "statementDescriptor", "availableInStore", "medias", "variants", "collectionIds", "isTaxesEnabled", "taxes", "automaticTaxCategoryId", "isLabelEnabled", "label", "slug", "seo", "taxInclusive"];
const GC_PRICE_KEEP = ["name", "type", "currency", "amount", "compareAtPrice", "recurring", "description", "membershipOffers", "trialPeriod", "totalCycles", "setupFee", "variantOptionIds", "sku", "trackInventory", "availableQuantity", "allowOutOfStockPurchases", "shippingOptions", "isDigitalProduct", "digitalDelivery"];
const gcKeep = (o, keys) => { const b = {}; for (const k of keys) if (o && o[k] !== undefined && o[k] !== null) b[k] = o[k]; return b; };
async function gcProduct(env, id) { try { const d = await req(env, "GET", "/products/" + gcEnc(id) + "?locationId=" + gcEnc(env.GHL_LOCATION_ID)); const pr = d && (d.product || d); return pr && String(pr._id || pr.id || "") === id ? pr : null; } catch { return null; } }
async function gcPrice(env, pid, id) { try { const d = await req(env, "GET", "/products/" + gcEnc(pid) + "/price/" + gcEnc(id) + "?locationId=" + gcEnc(env.GHL_LOCATION_ID)); const pc = d && (d.price || d); return pc && String(pc._id || pc.id || "") === id && (!pc.product || String(pc.product) === pid) ? pc : null; } catch { return null; } }
const gcNum = (v) => (v == null || v === "" ? null : Math.round(Number(v) * 100) / 100);
// v459 (15d3) calendar slot length, how often slots start and buffers before/after, all kept in minutes on the card
var GC_SLOT_FIELDS = [
  { k: "slot_minutes", f: "slotDuration", u: "slotDurationUnit", label: "appointment length", min: 5, max: 480 },
  { k: "interval_minutes", f: "slotInterval", u: "slotIntervalUnit", label: "slots start every", min: 5, max: 480 },
  { k: "buffer_before_minutes", f: "preBuffer", u: "preBufferUnit", label: "free time before each booking", min: 0, max: 240 },
  { k: "buffer_after_minutes", f: "slotBuffer", u: "slotBufferUnit", label: "free time after each booking", min: 0, max: 240 }
];
function gcMins(cal, x) {
  const v = cal && cal[x.f];
  if (v == null || v === "") return x.min === 0 ? 0 : null;
  const n = Number(v); if (!isFinite(n)) return null;
  const u = String((cal && cal[x.u]) || "mins").toLowerCase();
  return Math.round(n * (/^h/.test(u) ? 60 : /^d/.test(u) ? 1440 : 1));
}
const gcMinText = (n) => (n == null ? "(not set)" : n === 0 ? "none" : n % 60 === 0 && n >= 60 ? n / 60 + " hour" + (n === 60 ? "" : "s") : n + " min");
async function gcCalendar(env, id) { try { const d = await req(env, "GET", "/calendars/" + encodeURIComponent(id), void 0, "2021-04-15"); const c = d && (d.calendar || d); return c && String(c.id || c._id || "") === id ? c : null; } catch { return null; } }
// v460 (15d4) workflows: only where HighLevel's Workflows API is switched on for that sub-account. When GoHighLevel
// answers WORKFLOW_API_NOT_ENABLED_FOR_LOCATION the owner is told so plainly and nothing goes on a card.
var GC_WF_OFF = "GoHighLevel's Workflows API isn't switched on for this business's account, so I can't see or change workflows from here. Studio Flow can change them for you in GoHighLevel.";
const gcWfOff = (e) => /WORKFLOW_API_NOT_ENABLED_FOR_LOCATION|workflows? api (is )?not (enabled|switched on)/i.test(String(e && e.message || e));
async function gcWorkflowsAll(env) {
  try { const d = await req(env, "GET", "/workflows/?" + q({ locationId: env.GHL_LOCATION_ID })); return ((d && d.workflows) || []).filter((w) => w && (w.id || w._id)); }
  catch (e) { if (gcWfOff(e)) throw new Error(GC_WF_OFF); throw new Error("I couldn't read the workflows in GoHighLevel just now, so nothing was put on a card. Try again in a minute."); }
}
async function gcWorkflow(env, id) { return (await gcWorkflowsAll(env)).find((w) => String(w.id || w._id) === id) || null; }
const gcWfLive = (w) => String((w && w.status) || "").toLowerCase() === "published";
// a contact's own place in a workflow: start (POST) or stop (DELETE); the Workflows API being off is said plainly
async function gcWfReq(env, method, cid, wid) {
  try { return await req(env, method, "/contacts/" + gcEnc(cid) + "/workflow/" + gcEnc(wid), method === "POST" ? {} : void 0); }
  catch (e) { if (gcWfOff(e)) throw new Error(GC_WF_OFF); throw e; }
}
async function gcListWorkflows(env) {
  if (!enabled(env)) return { error: "GoHighLevel isn't connected to this Command yet." };
  let all;
  try { all = await gcWorkflowsAll(env); } catch (e) { return { error: String(e.message || e).replace(", so nothing was put on a card", "") }; }
  return { workflows: all.slice(0, 50).map((w) => ({ workflow_id: String(w.id || w._id), name: String(w.name || "").slice(0, 100), status: gcWfLive(w) ? "published" : "draft", updated: w.updatedAt || null })), total: all.length };
}
// what the owner sees: products with their prices, so the AI can find the ids
async function gcListProducts(env, search) {
  if (!enabled(env)) return { error: "GoHighLevel isn't connected to this Command yet." };
  const d = await req(env, "GET", "/products/?" + q({ locationId: env.GHL_LOCATION_ID, limit: 20, search: search ? String(search).slice(0, 60) : void 0 }));
  const out = [];
  for (const pr of ((d && d.products) || []).slice(0, 20)) {
    const id = String(pr._id || pr.id || "");
    let prices = [];
    try { const pd = await req(env, "GET", "/products/" + gcEnc(id) + "/price?" + q({ locationId: env.GHL_LOCATION_ID })); prices = (pd && (pd.prices || pd.data)) || []; } catch {}
    out.push({ product_id: id, name: pr.name, description: String(pr.description || "").replace(/<[^>]+>/g, " ").slice(0, 200), prices: prices.slice(0, 10).map((pc) => ({ price_id: String(pc._id || pc.id || ""), name: pc.name, amount: pc.amount, compare_at_amount: pc.compareAtPrice ?? null, currency: pc.currency, type: pc.type, shown: gcMoney(pc.amount, pc.currency, pc.recurring) })) });
  }
  return { products: out, total: d && d.total };
}
// Read what's there now and build the exact change set. Throws a plain error the AI can pass on.
async function gcPlan(env, changes) {
  if (!enabled(env)) throw new Error("GoHighLevel isn't connected to this Command yet.");
  if (!Array.isArray(changes) || !changes.length) throw new Error("Tell me what to change.");
  if (changes.length > 10) throw new Error("That's a lot at once: split it into a few smaller changes.");
  const ops = [], lines = [];
  for (const ch of changes) {
    const op = String(ch && ch.op || "");
    if (op === "contact") {
      if (!gcOk(ch.contact_id)) throw new Error("Find the contact first with ghl_search_contacts.");
      const c = await gcContactOf(env, ch.contact_id);
      const set = {}, before = {};
      for (const [k, f] of Object.entries(GC_FIELDS)) if (ch[k] != null && String(ch[k]).trim() !== "") { set[f] = String(ch[k]).trim().slice(0, 200); before[f] = c[f] == null ? "" : String(c[f]); }
      if (set.email) { set.email = set.email.toLowerCase(); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(set.email)) throw new Error("That email doesn't look right: " + set.email); }
      if (set.phone && typeof crmPhone === "function") set.phone = crmPhone(set.phone) || set.phone;
      const custom = [];
      for (const [id, val] of Object.entries(ch.custom_fields || {})) {
        if (!gcOk(id)) throw new Error("Use the custom field's id (from ghl_get_contact).");
        const cur = (c.customFields || c.customField || []).find((x) => x.id === id);
        custom.push({ id, value: String(val ?? "").slice(0, 500), before: cur ? String(cur.value ?? cur.field_value ?? "") : "" });
      }
      for (const f of Object.keys(set)) if (before[f] === set[f]) { delete set[f]; delete before[f]; }
      if (!Object.keys(set).length && !custom.some((x) => x.value !== x.before)) continue;
      ops.push({ op, contact_id: ch.contact_id, name: gcName(c), set, before, custom });
      for (const f of Object.keys(set)) lines.push(gcName(c) + ": " + f + " " + (before[f] ? "“" + before[f] + "”" : "(empty)") + " → “" + set[f] + "”");
      for (const x of custom) if (x.value !== x.before) lines.push(gcName(c) + ": custom field " + x.id + " " + (x.before ? "“" + x.before + "”" : "(empty)") + " → “" + x.value + "”");
    } else if (op === "tags") {
      const action = ch.action === "remove" ? "remove" : "add";
      const tags = [...new Set((ch.tags || []).map(gcTag).filter(Boolean))].slice(0, 5);
      const ids = [...new Set((ch.contact_ids || []).map(String).filter(gcOk))];
      if (!tags.length || !ids.length) throw new Error("Say which tag and which contacts (find them with ghl_search_contacts).");
      if (ids.length > GC_MAX_CONTACTS) throw new Error("That's more than " + GC_MAX_CONTACTS + " people: split it up.");
      const who = [];
      for (const id of ids) {
        const c = await gcContactOf(env, id);
        const have = (c.tags || []).map((t) => String(t).toLowerCase());
        const change = action === "add" ? tags.filter((t) => !have.includes(t)) : tags.filter((t) => have.includes(t));
        if (change.length) who.push({ id, name: gcName(c), tags: change, had: have.slice(0, 100) });
      }
      if (!who.length) continue;
      ops.push({ op, action, people: who });
      lines.push((action === "add" ? "Add " : "Remove ") + tags.join(", ") + (action === "add" ? " to " : " from ") + who.length + " contact" + (who.length > 1 ? "s" : "") + ": " + who.slice(0, 10).map((w) => w.name).join(", ") + (who.length > 10 ? " and " + (who.length - 10) + " more" : ""));
    } else if (op === "calendar_hours") {
      if (!gcOk(ch.calendar_id)) throw new Error("Find the calendar first with ghl_list_calendars.");
      const d = await req(env, "GET", "/calendars/" + encodeURIComponent(ch.calendar_id), void 0, "2021-04-15");
      const cal = (d && (d.calendar || d)) || {};
      const before = Array.isArray(cal.openHours) ? cal.openHours : [];
      // days the owner mentioned get their new hours (an empty list closes that day); other days stay as they are
      const touched = new Set(), add = [];
      for (const h of ch.hours || []) {
        const days = (h.days || []).map(Number).filter((x) => x >= 0 && x <= 6);
        if (!days.length) throw new Error("Say which days (0 Sunday to 6 Saturday).");
        days.forEach((x) => touched.add(x));
        if (h.closed) continue;
        const o = gcHm(h.open), c = gcHm(h.close);
        if (!o || !c || o.h * 60 + o.m >= c.h * 60 + c.m) throw new Error("Hours must look like 09:00 to 13:00.");
        add.push({ daysOfTheWeek: days, hours: [{ openHour: o.h, openMinute: o.m, closeHour: c.h, closeMinute: c.m }] });
      }
      const keep = before.map((o) => ({ ...o, daysOfTheWeek: (o.daysOfTheWeek || []).filter((x) => !touched.has(x)) })).filter((o) => o.daysOfTheWeek.length);
      const after = keep.concat(add);
      ops.push({ op, calendar_id: ch.calendar_id, calendar: String(cal.name || "calendar").slice(0, 80), before, after });
      lines.push((cal.name || "Calendar") + " hours: " + gcHoursText(before) + " → " + gcHoursText(after));
    } else if (op === "calendar_slots") {
      // v459 (15d3) appointment length, how often slots start, free time before and after each booking: ONE card,
      // before -> after, only what would change; bookings already made keep their times; undo unless changed since
      if (!gcOk(ch.calendar_id)) throw new Error("Find the calendar first with ghl_list_calendars.");
      const cal = await gcCalendar(env, ch.calendar_id);
      if (!cal) throw new Error("I couldn't read that calendar in GoHighLevel just now, so nothing was put on a card. Find it again with ghl_list_calendars.");
      const cname = String(cal.name || "Calendar").slice(0, 80), set = {}, before = {}, raw = {};
      for (const x of GC_SLOT_FIELDS) {
        if (ch[x.k] == null || String(ch[x.k]).trim() === "") continue;
        const n = Number(ch[x.k]);
        if (!Number.isInteger(n) || n < x.min || n > x.max) throw new Error("The " + x.label + " must be whole minutes from " + x.min + " to " + x.max + ".");
        const b = gcMins(cal, x);
        if (b === n) continue;
        set[x.f] = n; before[x.f] = b; raw[x.f] = { v: cal[x.f] ?? null, u: cal[x.u] ?? null };
      }
      if (!Object.keys(set).length) continue;
      ops.push({ op, calendar_id: ch.calendar_id, calendar: cname, set, before, raw });
      for (const x of GC_SLOT_FIELDS) if (x.f in set) lines.push(cname + ": " + x.label + " " + gcMinText(before[x.f]) + " → " + gcMinText(set[x.f]));
      const len = set.slotDuration ?? gcMins(cal, GC_SLOT_FIELDS[0]), every = set.slotInterval ?? gcMins(cal, GC_SLOT_FIELDS[1]);
      if ("slotDuration" in set && !("slotInterval" in set) && every && len > every) lines.push(cname + ": new slots still start every " + gcMinText(every) + ", so a " + gcMinText(len) + " appointment runs past the next start time");
      lines.push(cname + ": bookings already made keep their times");
    } else if (op === "deal_stage") {
      // v450 (15d1) move many deals (GoHighLevel opportunities) to one stage at once; the card lists only the deals that
      // would actually move, each with the stage it's in now; undo puts each back unless it has moved again since
      const ids = [...new Set((ch.opportunity_ids || []).map(String).filter(gcOk))];
      if (!ids.length || !gcOk(ch.pipeline_id) || !gcOk(ch.stage_id)) throw new Error("Say which deals and which stage (find them with ghl_search_opportunities and ghl_list_pipelines).");
      if (ids.length > GC_MAX_CONTACTS) throw new Error("That's more than " + GC_MAX_CONTACTS + " deals: split it up.");
      const pipes = ((await listPipelines(env)) || {}).pipelines || [];
      const pipe = pipes.find((x) => x.id === ch.pipeline_id);
      const stage = pipe && (pipe.stages || []).find((x) => x.id === ch.stage_id);
      if (!stage) throw new Error("I can't find that stage in that pipeline: check them with ghl_list_pipelines.");
      const stageName = (sid, pid) => { const pp = pipes.find((x) => x.id === pid) || pipe; const sg = pp && (pp.stages || []).find((x) => x.id === sid); return sg ? String(sg.name || "a stage").slice(0, 60) : "another stage"; };
      const deals = []; let unread = 0;
      for (const id of ids) {
        let o = null;
        try { const d = await req(env, "GET", "/opportunities/" + encodeURIComponent(id)); o = d && (d.opportunity || d); } catch {}
        if (!o || String(o.id || "") !== id) { unread++; continue; }
        if (o.pipelineStageId === stage.id && (!o.pipelineId || o.pipelineId === pipe.id)) continue;
        deals.push({ id, name: String(o.name || (o.contact && o.contact.name) || "a deal").slice(0, 80), from_pipeline: String(o.pipelineId || pipe.id), from_stage: String(o.pipelineStageId || ""), from_name: stageName(o.pipelineStageId, o.pipelineId) });
      }
      if (unread && !deals.length) throw new Error("I couldn't read " + (unread > 1 ? "those deals" : "that deal") + " in GoHighLevel just now, so nothing was put on a card. Find " + (unread > 1 ? "them" : "it") + " again with ghl_search_opportunities.");
      if (!deals.length) continue;
      const to = String(stage.name || "the new stage").slice(0, 60), pname = String(pipe.name || "pipeline").slice(0, 60);
      ops.push({ op, pipeline_id: pipe.id, stage_id: stage.id, stage: to, pipeline: pname, deals });
      lines.push("Move " + deals.length + " deal" + (deals.length > 1 ? "s" : "") + " to " + to + " (" + pname + "): " + deals.slice(0, 10).map((x) => x.name + " (now " + x.from_name + ")").join(", ") + (deals.length > 10 ? " and " + (deals.length - 10) + " more" : ""));
      if (unread) lines.push("Left out " + unread + " deal" + (unread > 1 ? "s" : "") + " I couldn't read in GoHighLevel just now.");
    } else if (op === "product") {
      // v456 (15d2) a product's name or description and its prices (amount, compare-at amount) on ONE card, before ->
      // after, only what would change; a big jump in a price is called out; undo puts each back unless changed since
      if (!gcOk(ch.product_id)) throw new Error("Find the product first with ghl_list_products.");
      const pr = await gcProduct(env, ch.product_id);
      if (!pr) throw new Error("I couldn't read that product in GoHighLevel just now, so nothing was put on a card. Find it again with ghl_list_products.");
      const pname = String(pr.name || "a product").slice(0, 80), set = {}, before = {};
      for (const [k, max] of [["name", 120], ["description", 2000]]) if (ch[k] != null && String(ch[k]).trim() !== "") { const v = String(ch[k]).trim().slice(0, max), b = pr[k] == null ? "" : String(pr[k]); if (v !== b) { set[k] = v; before[k] = b; } }
      if (set.name === "") throw new Error("A product needs a name.");
      for (const f of Object.keys(set)) lines.push(pname + ": " + f + " " + (before[f] ? "“" + before[f].slice(0, 200) + "”" : "(empty)") + " → “" + set[f].slice(0, 200) + "”");
      const prices = [];
      if ((ch.prices || []).length > 20) throw new Error("That's a lot of prices at once: split it up.");
      for (const x of ch.prices || []) {
        if (!gcOk(x && x.price_id)) throw new Error("Use the price's id (from ghl_list_products).");
        const pc = await gcPrice(env, ch.product_id, x.price_id);
        if (!pc) throw new Error("I couldn't read that price of " + pname + " in GoHighLevel just now, so nothing was put on a card. Check it with ghl_list_products.");
        const amt = gcAmt(x.amount), cmp = gcAmt(x.compare_at_amount);
        if (Number.isNaN(amt) || Number.isNaN(cmp)) throw new Error("A price must be a number more than 0, like 99 or 149.50.");
        const b = { amount: gcNum(pc.amount), compareAtPrice: gcNum(pc.compareAtPrice) }, s2 = {};
        if (amt != null && amt !== b.amount) s2.amount = amt;
        if (cmp != null && cmp !== b.compareAtPrice) s2.compareAtPrice = cmp;
        if (!Object.keys(s2).length) continue;
        const label = String(pc.name || "price").slice(0, 60), cur = pc.currency, rec = pc.type === "recurring" ? pc.recurring : null;
        prices.push({ price_id: x.price_id, label, currency: cur, recurring: rec, set: s2, before: b });
        if (s2.amount != null) { const big = b.amount > 0 && (s2.amount >= b.amount * 3 || s2.amount <= b.amount / 3); lines.push(pname + ": price “" + label + "” " + gcMoney(b.amount, cur, rec) + " → " + gcMoney(s2.amount, cur, rec) + (big ? " (a big change: check the amount before you approve)" : "")); }
        if (s2.compareAtPrice != null) lines.push(pname + ": “" + label + "” compare-at price " + gcMoney(b.compareAtPrice, cur, rec) + " → " + gcMoney(s2.compareAtPrice, cur, rec));
      }
      if (!Object.keys(set).length && !prices.length) continue;
      ops.push({ op, product_id: ch.product_id, name: pname, set, before, prices });
    } else if (op === "workflow") {
      // v460 (15d4) start or stop one workflow for up to 100 contacts on ONE card. Starting runs the workflow's own
      // steps (texts, emails) for them, so people who asked not to be contacted are left out and the card says what
      // undo can and can't do. Only where the Workflows API is switched on for this sub-account.
      const action = ch.action === "remove" ? "remove" : "add";
      if (!gcOk(ch.workflow_id)) throw new Error("Find the workflow first with ghl_list_workflows.");
      const ids = [...new Set((ch.contact_ids || []).map(String).filter(gcOk))];
      if (!ids.length) throw new Error("Say which contacts (find them with ghl_search_contacts).");
      if (ids.length > GC_MAX_CONTACTS) throw new Error("That's more than " + GC_MAX_CONTACTS + " people: split it up.");
      const wf = await gcWorkflow(env, ch.workflow_id);
      if (!wf) throw new Error("I can't find that workflow in GoHighLevel: check it with ghl_list_workflows.");
      const wname = String(wf.name || "workflow").slice(0, 80);
      if (action === "add" && !gcWfLive(wf)) throw new Error("“" + wname + "” is a draft in GoHighLevel, so adding people to it does nothing. It has to be published there first.");
      const who = []; let unread = 0, dnd = 0;
      for (const id of ids) {
        let c = null;
        try { c = await gcContactOf(env, id); } catch {}
        if (!c || String(c.id || "") !== id) { unread++; continue; }
        if (action === "add" && c.dnd === true) { dnd++; continue; }
        who.push({ id, name: gcName(c) });
      }
      if (!who.length && unread && !dnd) throw new Error("I couldn't read " + (unread > 1 ? "those contacts" : "that contact") + " in GoHighLevel just now, so nothing was put on a card. Find " + (unread > 1 ? "them" : "it") + " again with ghl_search_contacts.");
      if (!who.length) throw new Error("Everyone you named has asked not to be contacted" + (unread ? " or couldn't be read" : "") + ", so nobody was put on a card.");
      ops.push({ op, action, workflow_id: String(wf.id || wf._id), workflow: wname, people: who });
      const n = who.length + " contact" + (who.length > 1 ? "s" : "") + ": " + who.slice(0, 10).map((w) => w.name).join(", ") + (who.length > 10 ? " and " + (who.length - 10) + " more" : "");
      if (action === "add") {
        lines.push("Start the “" + wname + "” workflow for " + n);
        lines.push("This starts “" + wname + "” for them now, including any texts or emails it sends. Undo stops the rest of its steps; anything already sent stays sent.");
      } else {
        lines.push("Stop the “" + wname + "” workflow for " + n);
        lines.push("Undo can't put them back: adding them again would start “" + wname + "” from its first step.");
      }
      if (dnd) lines.push("Left out " + dnd + " who asked not to be contacted.");
      if (unread) lines.push("Left out " + unread + " contact" + (unread > 1 ? "s" : "") + " I couldn't read in GoHighLevel just now.");
    } else throw new Error("I can change contacts, tags, deal stages, products and prices, a calendar's hours, appointment length and buffers, and who is in a workflow in GoHighLevel. Pages and funnels have to be changed by Studio Flow.");
  }
  if (!ops.length) throw new Error("Nothing to change: it's already like that.");
  return { ops, lines };
}
// Approved: apply in order, remember each applied step (with its before) so it can be undone.
async function gcApply(env, p) {
  const log = await gcLog(env);
  if (log.changes.some((x) => x.action_id && x.action_id === p.action_id)) return { ok: true, already: true };
  const rec = { id: "gc" + Date.now().toString(36), action_id: p.action_id || null, at: new Date().toISOString(), summary: String(p.summary || "").slice(0, 200), applied: [] };
  let err = null, stale = false;
  for (const o of p.ops || []) {
    try {
      if (o.op === "contact") {
        const body = { ...o.set };
        const cf = (o.custom || []).filter((x) => x.value !== x.before).map((x) => ({ id: x.id, field_value: x.value }));
        if (cf.length) body.customFields = cf;
        if (Object.keys(body).length) await updateContact(env, o.contact_id, body);
        rec.applied.push(o);
      } else if (o.op === "tags") {
        const done = [];
        try {
          for (const w of o.people) {
            if (o.action === "add") await addTags(env, w.id, w.tags); else await removeTags(env, w.id, w.tags);
            // what their tags should read just after this change, so undo can tell if anyone changed them since
            const after = Array.isArray(w.had) ? (o.action === "add" ? [...w.had, ...w.tags] : w.had.filter((t) => !w.tags.includes(t))) : null;
            const { had, ...keep } = w; done.push(after ? { ...keep, after: [...new Set(after)] } : keep);
          }
        } finally { if (done.length) rec.applied.push({ ...o, people: done }); }
      } else if (o.op === "calendar_hours") {
        await req(env, "PUT", "/calendars/" + encodeURIComponent(o.calendar_id), { openHours: o.after }, "2021-04-15");
        rec.applied.push(o);
      } else if (o.op === "calendar_slots") {
        // re-read first: a setting someone changed by hand since the card was made is never overwritten
        const cal = await gcCalendar(env, o.calendar_id);
        if (!cal) throw new Error("couldn't read the " + o.calendar + " calendar just now");
        const body = {};
        for (const x of GC_SLOT_FIELDS) {
          if (!(x.f in o.set)) continue;
          const now = gcMins(cal, x);
          if (now !== o.before[x.f] && now !== o.set[x.f]) throw Object.assign(new Error("the " + o.calendar + " calendar's " + x.label + " has changed since this card was made (now " + gcMinText(now) + "), so I left it: ask again for a fresh card"), { stale: true });
          if (now !== o.set[x.f]) { body[x.f] = o.set[x.f]; body[x.u] = "mins"; }
        }
        if (Object.keys(body).length) await req(env, "PUT", "/calendars/" + encodeURIComponent(o.calendar_id), body, "2021-04-15");
        rec.applied.push(o);
      } else if (o.op === "deal_stage") {
        const done = [];
        try { for (const d of o.deals) { await req(env, "PUT", "/opportunities/" + encodeURIComponent(d.id), { pipelineId: o.pipeline_id, pipelineStageId: o.stage_id }); done.push(d); } }
        finally { if (done.length) rec.applied.push({ ...o, deals: done }); }
      } else if (o.op === "workflow") {
        // re-read first: a workflow taken back to draft since the card was made gets nobody added
        const wf = await gcWorkflow(env, o.workflow_id);
        if (!wf) throw new Error("couldn't find the “" + o.workflow + "” workflow just now");
        if (o.action === "add" && !gcWfLive(wf)) throw Object.assign(new Error("the “" + o.workflow + "” workflow isn't published any more, so I didn't add anyone: ask again once it's published"), { stale: true });
        const done = [], late = [];
        try {
          for (const w of o.people) {
            if (o.action === "add") { let c = null; try { c = await gcContactOf(env, w.id); } catch {} if (!c || String(c.id || "") !== w.id || c.dnd === true) { late.push(w); continue; } }
            await gcWfReq(env, o.action === "add" ? "POST" : "DELETE", w.id, o.workflow_id); done.push(w);
          }
        } finally { if (done.length) rec.applied.push({ ...o, people: done, left_out: late.map((w) => w.name) }); }
      } else if (o.op === "product") {
        // re-read first: a price someone changed since the card was made is never overwritten
        const pr = await gcProduct(env, o.product_id);
        if (!pr) throw new Error("couldn't read " + o.name + " just now");
        const cur = [];
        for (const x of o.prices || []) {
          const pc = await gcPrice(env, o.product_id, x.price_id);
          if (!pc) throw new Error("couldn't read the price “" + x.label + "” of " + o.name + " just now");
          for (const k of Object.keys(x.set)) if (gcNum(pc[k]) !== x.before[k] && gcNum(pc[k]) !== x.set[k]) throw Object.assign(new Error("the price “" + x.label + "” of " + o.name + " has changed since this card was made (now " + gcMoney(pc.amount, pc.currency, x.recurring) + "), so I left it: ask again for a fresh card"), { stale: true });
          cur.push([x, pc]);
        }
        for (const f of Object.keys(o.set)) if (String(pr[f] ?? "") !== o.before[f] && String(pr[f] ?? "") !== o.set[f]) throw Object.assign(new Error(o.name + "'s " + f + " has changed since this card was made, so I left it: ask again for a fresh card"), { stale: true });
        const done = { ...o, prices: [], set: {} };
        try {
          if (Object.keys(o.set).length) { await req(env, "PUT", "/products/" + gcEnc(o.product_id), { ...gcKeep(pr, GC_PRODUCT_KEEP), ...o.set, locationId: env.GHL_LOCATION_ID }); done.set = o.set; }
          for (const [x, pc] of cur) { await req(env, "PUT", "/products/" + gcEnc(o.product_id) + "/price/" + gcEnc(x.price_id), { ...gcKeep(pc, GC_PRICE_KEEP), ...x.set, locationId: env.GHL_LOCATION_ID }); done.prices.push(x); }
        } finally { if (Object.keys(done.set).length || done.prices.length) rec.applied.push(done); }
      }
    } catch (e) { err = String(e && e.message || e).slice(0, 200); stale = Boolean(e && e.stale); break; }
  }
  if (rec.applied.length) { log.changes.push(rec); await gcSave(env, log); }
  await audit(env, { actor: "Owner", action: "ghl_care_applied", target_type: "ghl", target_id: rec.id, summary: (rec.summary || "GoHighLevel change") + (err ? " (stopped part way: " + err + ")" : "") }).catch(() => {});
  if (err) throw new Error("Changed " + rec.applied.length + " of " + (p.ops || []).length + " steps, then " + (stale ? "stopped: " : "GoHighLevel said: ") + err + ". What changed can be undone in Settings.");
  return { ok: true, change_id: rec.id, steps: rec.applied.length };
}
// Undo: put back what Command changed, skipping anything changed by someone else since.
async function gcUndo(env, id) {
  const log = await gcLog(env);
  const rec = log.changes.find((x) => x.id === id);
  if (!rec) return { ok: false, error: "I can't find that change." };
  if (rec.undone) return { ok: true, already: true };
  const skipped = []; let undone = 0;
  for (const o of [...rec.applied].reverse()) {
    if (o.op === "contact") {
      const c = await gcContactOf(env, o.contact_id);
      const body = {};
      for (const [f, v] of Object.entries(o.set)) { if (String(c[f] ?? "") === v) body[f] = o.before[f]; else skipped.push(o.name + " " + f + " (changed since)"); }
      const cf = [];
      for (const x of o.custom || []) { if (x.value === x.before) continue; const cur = (c.customFields || []).find((y) => y.id === x.id); if (String(cur ? cur.value ?? cur.field_value ?? "" : "") === x.value) cf.push({ id: x.id, field_value: x.before }); else skipped.push(o.name + " custom field (changed since)"); }
      if (cf.length) body.customFields = cf;
      if (Object.keys(body).length) { await updateContact(env, o.contact_id, body); undone++; }
    } else if (o.op === "tags") {
      // re-read each person first: anyone whose tags changed since is left alone, and an opt-out tag never comes off
      let back = 0;
      for (const w of o.people) {
        let c = null; try { c = await gcContactOf(env, w.id); } catch {}
        if (!c || String(c.id || c._id || "") !== w.id) { skipped.push(w.name + " tags (couldn't read them)"); continue; }
        const now = (c.tags || []).map((t) => String(t).toLowerCase());
        const same = Array.isArray(w.after) ? gcTagSet(now) === gcTagSet(w.after) : o.action === "add" ? w.tags.every((t) => now.includes(t)) : !w.tags.some((t) => now.includes(t));
        if (!same) { skipped.push(w.name + " tags (changed since)"); continue; }
        let tags = w.tags;
        if (o.action === "add") {
          const opt = tags.filter(gcOptOut);
          if (opt.length) skipped.push(w.name + " " + opt.join(", ") + " (an opt-out tag, so I left it on)");
          tags = tags.filter((t) => !gcOptOut(t));
        }
        if (!tags.length) continue;
        try { if (o.action === "add") await removeTags(env, w.id, tags); else await addTags(env, w.id, tags); back++; }
        catch { skipped.push(w.name + " tags (GoHighLevel said no)"); }
      }
      if (back) undone++;
    } else if (o.op === "calendar_hours") {
      const d = await req(env, "GET", "/calendars/" + encodeURIComponent(o.calendar_id), void 0, "2021-04-15");
      const now = ((d && (d.calendar || d)) || {}).openHours || [];
      if (gcHoursText(now) !== gcHoursText(o.after)) { skipped.push(o.calendar + " hours (changed since)"); continue; }
      await req(env, "PUT", "/calendars/" + encodeURIComponent(o.calendar_id), { openHours: o.before }, "2021-04-15");
      undone++;
    } else if (o.op === "calendar_slots") {
      const cal = await gcCalendar(env, o.calendar_id);
      const body = {};
      for (const x of GC_SLOT_FIELDS) {
        if (!(x.f in o.set)) continue;
        const r = (o.raw || {})[x.f] || {};
        if (!cal || gcMins(cal, x) !== o.set[x.f]) { skipped.push(o.calendar + " " + x.label + " (" + (cal ? "changed since" : "couldn't read it") + ")"); continue; }
        if (o.before[x.f] == null) { skipped.push(o.calendar + " " + x.label + " (it had no earlier setting)"); continue; }
        if (r.v != null && r.v !== "") { body[x.f] = r.v; body[x.u] = r.u || "mins"; } else { body[x.f] = 0; body[x.u] = "mins"; }
      }
      if (Object.keys(body).length) { await req(env, "PUT", "/calendars/" + encodeURIComponent(o.calendar_id), body, "2021-04-15"); undone++; }
    } else if (o.op === "deal_stage") {
      let back = 0;
      for (const d of o.deals) {
        let cur = null;
        try { const r = await req(env, "GET", "/opportunities/" + encodeURIComponent(d.id)); cur = r && (r.opportunity || r); } catch {}
        if (!cur || cur.pipelineStageId !== o.stage_id || !d.from_stage) { skipped.push(d.name + " deal (" + (cur ? "moved since" : "couldn't read it") + ")"); continue; }
        await req(env, "PUT", "/opportunities/" + encodeURIComponent(d.id), { pipelineId: d.from_pipeline, pipelineStageId: d.from_stage });
        back++;
      }
      if (back) undone++;
    } else if (o.op === "workflow") {
      if (o.action === "remove") { skipped.push(o.people.length + " stopped in the “" + o.workflow + "” workflow (adding them back would start it again from its first step)"); continue; }
      let back = 0;
      for (const w of o.people) {
        try { await gcWfReq(env, "DELETE", w.id, o.workflow_id); back++; }
        catch (e) { skipped.push(w.name + " in the “" + o.workflow + "” workflow (" + (String(e.message) === GC_WF_OFF ? "the Workflows API is off now" : "GoHighLevel said no") + ")"); }
      }
      if (back) undone++;
    } else if (o.op === "product") {
      let back = 0;
      for (const x of [...(o.prices || [])].reverse()) {
        const pc = await gcPrice(env, o.product_id, x.price_id);
        if (!pc || Object.keys(x.set).some((k) => gcNum(pc[k]) !== x.set[k])) { skipped.push(o.name + " price “" + x.label + "” (" + (pc ? "changed since" : "couldn't read it") + ")"); continue; }
        const body = { ...gcKeep(pc, GC_PRICE_KEEP), locationId: env.GHL_LOCATION_ID };
        for (const k of Object.keys(x.set)) { if (x.before[k] == null) delete body[k]; else body[k] = x.before[k]; }
        await req(env, "PUT", "/products/" + gcEnc(o.product_id) + "/price/" + gcEnc(x.price_id), body);
        back++;
      }
      if (Object.keys(o.set || {}).length) {
        const pr = await gcProduct(env, o.product_id);
        const body = {};
        for (const [f, v] of Object.entries(o.set)) { if (pr && String(pr[f] ?? "") === v) body[f] = o.before[f]; else skipped.push(o.name + " " + f + " (" + (pr ? "changed since" : "couldn't read it") + ")"); }
        if (Object.keys(body).length) { await req(env, "PUT", "/products/" + gcEnc(o.product_id), { ...gcKeep(pr, GC_PRODUCT_KEEP), ...body, locationId: env.GHL_LOCATION_ID }); back++; }
      }
      if (back) undone++;
    }
  }
  rec.undone = new Date().toISOString(); rec.undo_skipped = skipped;
  await gcSave(env, log);
  await audit(env, { actor: "Owner", action: "ghl_care_undone", target_type: "ghl", target_id: rec.id, summary: "Undid: " + (rec.summary || "a GoHighLevel change") + (skipped.length ? " (left " + skipped.length + " that changed since)" : "") }).catch(() => {});
  return { ok: true, undone, skipped };
}
async function gcRoute(p, m, body, env) {
  if (p === "/ghl-care" && m === "GET") { const l = await gcLog(env); return json({ ok: true, changes: l.changes.slice(-30).reverse().map((c) => ({ id: c.id, at: c.at, summary: c.summary, steps: c.applied.length, undone: c.undone || null, skipped: c.undo_skipped || [] })) }); }
  const u = p.match(/^\/ghl-care\/([a-z0-9]+)\/undo$/);
  if (u && m === "POST") return json(await gcUndo(env, u[1]));
  return null;
}
