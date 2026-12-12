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
        if (change.length) who.push({ id, name: gcName(c), tags: change });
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
    } else throw new Error("I can change contacts, tags and calendar hours in GoHighLevel. Pages and funnels have to be changed by Studio Flow.");
  }
  if (!ops.length) throw new Error("Nothing to change: it's already like that.");
  return { ops, lines };
}
// Approved: apply in order, remember each applied step (with its before) so it can be undone.
async function gcApply(env, p) {
  const log = await gcLog(env);
  if (log.changes.some((x) => x.action_id && x.action_id === p.action_id)) return { ok: true, already: true };
  const rec = { id: "gc" + Date.now().toString(36), action_id: p.action_id || null, at: new Date().toISOString(), summary: String(p.summary || "").slice(0, 200), applied: [] };
  let err = null;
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
        for (const w of o.people) { if (o.action === "add") await addTags(env, w.id, w.tags); else await removeTags(env, w.id, w.tags); done.push(w); }
        rec.applied.push({ ...o, people: done });
      } else if (o.op === "calendar_hours") {
        await req(env, "PUT", "/calendars/" + encodeURIComponent(o.calendar_id), { openHours: o.after }, "2021-04-15");
        rec.applied.push(o);
      }
    } catch (e) { err = String(e && e.message || e).slice(0, 160); break; }
  }
  if (rec.applied.length) { log.changes.push(rec); await gcSave(env, log); }
  await audit(env, { actor: "Owner", action: "ghl_care_applied", target_type: "ghl", target_id: rec.id, summary: (rec.summary || "GoHighLevel change") + (err ? " (stopped part way: " + err + ")" : "") }).catch(() => {});
  if (err) throw new Error("Changed " + rec.applied.length + " of " + (p.ops || []).length + " steps, then GoHighLevel said: " + err + ". What changed can be undone in Settings.");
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
      for (const w of o.people) { if (o.action === "add") await removeTags(env, w.id, w.tags); else await addTags(env, w.id, w.tags); }
      undone++;
    } else if (o.op === "calendar_hours") {
      const d = await req(env, "GET", "/calendars/" + encodeURIComponent(o.calendar_id), void 0, "2021-04-15");
      const now = ((d && (d.calendar || d)) || {}).openHours || [];
      if (gcHoursText(now) !== gcHoursText(o.after)) { skipped.push(o.calendar + " hours (changed since)"); continue; }
      await req(env, "PUT", "/calendars/" + encodeURIComponent(o.calendar_id), { openHours: o.before }, "2021-04-15");
      undone++;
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
