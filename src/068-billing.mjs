// v209 Monthly billing for client Commands through Stripe subscriptions.
// Studio (Clients › Client Commands › a client › Set up monthly billing) makes a Stripe Payment Link for that client:
// their monthly plan, plus a one-off setup fee if there is one, in AUD with no GST. Ty sends the link. Every hour Command
// checks Stripe: the first payment marks them paid (and ends a free trial as converted); a failed or missed payment
// tells Ty and the client's owner, and gives the owner Stripe's own pay-now link; after 7 days unpaid (or 7 days after
// they cancel) their background AI work pauses. Website chat, inbox and phone keep answering customers, nothing is
// deleted, and paying switches everything straight back on. Every change is logged on both sides.
var BILLING_GRACE_DAYS = 7;
function billingMoney(n) { return "$" + Number(n || 0).toLocaleString("en-AU", { maximumFractionDigits: 2 }); }
function billingPublic(b) {
  if (!b) return null;
  return { status: b.status || "waiting", link_url: b.link_url || null, monthly_aud: b.monthly_aud || 0, setup_aud: b.setup_aud || 0, paid_since: b.paid_since || null, overdue_since: b.overdue_since || null, paused: !!b.paused, pay_url: b.pay_url || null, created: b.created || null, push_waiting: Array.isArray(b.pushes) && b.pushes.length ? (b.push_error || "waiting") : null };
}
// Studio side: make the Stripe Payment Link for one client.
async function billingSetup(env, it, items, body) {
  if (!env.STRIPE_SECRET_KEY) return { ok: false, error: "Connect Stripe in Get set up first." };
  const monthly = Math.round(Number(body.monthly_aud) * 100) / 100, setup = Math.round(Math.max(0, Number(body.setup_aud) || 0) * 100) / 100;
  if (!(monthly >= 1 && monthly <= 1e5)) return { ok: false, error: "Enter what they pay per month, in dollars." };
  if (!(setup <= 2e5)) return { ok: false, error: "That setup fee looks too big." };
  if (it.billing && it.billing.sub_id && ["paid", "overdue"].includes(it.billing.status)) return { ok: false, error: "They already have a monthly plan running. Change or cancel it in Stripe." };
  const name = String(it.business || it.host || "Client").replace(/[^\p{L}\p{N} &'.,()-]/gu, "").slice(0, 60) || "Client";
  const price = await req2(env, "POST", "/prices", { currency: "aud", unit_amount: Math.round(monthly * 100), "recurring[interval]": "month", "product_data[name]": name + ": Studio AI Command (monthly)", "metadata[fleet_id]": it.id });
  let setupPrice = null;
  if (setup > 0) setupPrice = await req2(env, "POST", "/prices", { currency: "aud", unit_amount: Math.round(setup * 100), "product_data[name]": name + ": Studio AI Command setup", "metadata[fleet_id]": it.id });
  const p = { "line_items[0][price]": price.id, "line_items[0][quantity]": 1, "metadata[fleet_id]": it.id, "subscription_data[metadata][fleet_id]": it.id, "subscription_data[description]": name + " Studio AI Command", "after_completion[type]": "hosted_confirmation", "after_completion[hosted_confirmation][custom_message]": "Thank you. Your Command plan is active, and Studio Flow & Systems has been told." };
  if (setupPrice) { p["line_items[1][price]"] = setupPrice.id; p["line_items[1][quantity]"] = 1; }
  const link = await req2(env, "POST", "/payment_links", p);
  const billing = { status: "waiting", link_url: link.url, link_id: link.id, price_id: price.id, setup_price_id: setupPrice ? setupPrice.id : null, monthly_aud: monthly, setup_aud: setup, created: new Date().toISOString() };
  // v250 if their Command doesn't confirm the new plan now, the hourly billing check keeps trying until it does
  const planErr = await billingSend(env, it, { path: "plan", body: { plan_aud: monthly } });
  if (planErr) { billing.pushes = [{ path: "plan", body: { plan_aud: monthly } }]; billing.push_error = planErr; billing.push_tries = 1; }
  await secPut(env, "fleet", { items: items.map((x) => x.id === it.id ? { ...x, billing, plan_aud: monthly } : x) });
  await secLog(env, { actor: "Ty", action: "fleet_billing_link", summary: `Monthly billing link made for ${it.business}: ${billingMoney(monthly)}/month` + (setup ? ` plus ${billingMoney(setup)} setup` : "") });
  return { ok: true, billing: billingPublic(billing) };
}
// v250 Studio side: a change only counts as reaching a client's Command once it answers ok. Until then it waits in
// b.pushes (oldest first, so the owner hears things in the right order) and the hourly check sends it again.
var BILLING_MAX_PUSHES = 10;
async function billingSend(env, it, p) {
  const r = await fleetCall(env, it, p.path, { method: "POST", body: JSON.stringify(p.body) }).catch((e) => ({ ok: false, error: String(e && e.message || e) }));
  if (r && r.ok === true) return "";
  return String((r && r.error) || ("HTTP " + (r && r.status))).slice(0, 120) || "no answer";
}
function billingQueue(b, path, body) { b.pushes = [...(Array.isArray(b.pushes) ? b.pushes : []), { path, body }].slice(-BILLING_MAX_PUSHES); }
async function billingFlush(env, it, b) {
  const q = Array.isArray(b.pushes) ? [...b.pushes] : [];
  while (q.length) {
    const e = await billingSend(env, it, q[0]);
    if (e) { b.pushes = q; b.push_error = e; b.push_tries = (b.push_tries || 0) + 1; return e; }
    q.shift();
  }
  delete b.pushes; delete b.push_error; delete b.push_tries;
  return "";
}
// Studio side, hourly: read each client's subscription from Stripe and act on any change.
async function billingTick(env) {
  if (!env.STRIPE_SECRET_KEY) return CRON_NOT_DUE;
  const i = await instGet(env).catch(() => ({}));
  if (i.custom) return CRON_NOT_DUE;
  const items = await fleetList(env).catch(() => []);
  const todo = items.filter((x) => x.billing && x.billing.link_id && x.billing.status !== "stopped");
  if (!todo.length) return CRON_NOT_DUE;
  const now = Date.now(), iso = new Date(now).toISOString(), out = [], errs = [];
  const next = items.map((x) => ({ ...x }));
  for (const it0 of todo) {
    const it = next.find((x) => x.id === it0.id), b = { ...it.billing }, name = String(it.business || "").replace(/[<>&]/g, "");
    try {
      if (!b.sub_id) {
        const s = await req2(env, "GET", "/checkout/sessions", { payment_link: b.link_id, limit: 10 });
        const done = (s.data || []).find((x) => x.status === "complete" && x.subscription);
        if (done) { b.sub_id = done.subscription; b.customer = done.customer || null; }
      }
      if (b.sub_id) {
        const sub = await req2(env, "GET", "/subscriptions/" + encodeURIComponent(b.sub_id), { "expand[]": "latest_invoice" });
        const st = String(sub.status || ""), pay = sub.latest_invoice && sub.latest_invoice.hosted_invoice_url || b.pay_url || null;
        if (st === "active" || st === "trialing") {
          if (b.status !== "paid") {
            const wasPaused = !!b.paused;
            b.status = "paid"; b.paid_since = b.paid_since && !b.overdue_since ? b.paid_since : iso; b.overdue_since = null; b.paused = false; b.pay_url = null;
            billingQueue(b, "billing", { status: "paid", paused: false });
            if (!b.welcomed) {
              b.welcomed = iso;
              billingQueue(b, "trial", { action: "convert" });
            }
            await notify(env, "💳 <b>" + name + " " + (wasPaused || b.was_overdue ? "has paid again" : "is now paying") + "</b>\n" + billingMoney(b.monthly_aud) + " a month through Stripe." + (wasPaused ? " Their background AI work is back on." : ""));
            b.was_overdue = false;
            out.push(name + ": paid");
          }
        } else if (["past_due", "unpaid", "incomplete", "canceled", "incomplete_expired", "paused"].includes(st)) {
          const cancelled = st === "canceled" || st === "incomplete_expired";
          if (b.status !== (cancelled ? "cancelled" : "overdue")) {
            b.status = cancelled ? "cancelled" : "overdue"; b.overdue_since = b.overdue_since || iso; b.was_overdue = true; b.pay_url = cancelled ? null : pay;
            billingQueue(b, "billing", { status: b.status, paused: !!b.paused, pay_url: b.pay_url, grace_days: BILLING_GRACE_DAYS });
            await notify(env, (cancelled ? "🛑 <b>" + name + " has cancelled their Command plan</b>\n" : "⚠️ <b>" + name + "'s payment didn't go through</b>\nStripe will retry it, and their owner has been sent the pay-now link.\n") + "Their background AI work pauses in " + BILLING_GRACE_DAYS + " days unless it's sorted. Worth a call.");
            out.push(name + ": " + b.status);
          }
          if (!b.paused && now - Date.parse(b.overdue_since) > BILLING_GRACE_DAYS * 864e5) {
            b.paused = true;
            billingQueue(b, "billing", { status: b.status, paused: true, pay_url: b.pay_url });
            await notify(env, "🌙 <b>" + name + "'s background AI work is now paused</b>\n" + BILLING_GRACE_DAYS + " days without payment. Their chat, inbox and phone keep answering customers, nothing is deleted, and paying switches it straight back on.");
            out.push(name + ": paused");
          }
        }
      }
      delete b.last_error;
    } catch (e) {
      // v250 a Stripe error for one client fails the hourly step (streak and alert), not just a note on the record
      b.last_error = String(e.message || e).slice(0, 160);
      errs.push(name + ": Stripe " + b.last_error);
    }
    // v250 anything waiting for their Command (this hour's change or an earlier one it never confirmed) is sent now
    const pe = await billingFlush(env, it, b);
    if (pe) errs.push(name + ": their Command didn't confirm the billing change (" + pe + "), trying again next hour");
    b.checked = iso;
    it.billing = b;
  }
  await secPut(env, "fleet", { items: next });
  if (errs.length) return { error: errs.join("; ").slice(0, 400), changes: out };
  return out.length ? { changes: out } : CRON_NOT_DUE;
}
// Client side: Studio tells this Command its billing state over the sealed fleet link.
async function billingFleet(env, body) {
  const i = await instGet(env).catch(() => ({}));
  if (!i.custom) return { ok: false, error: "Only a client's own Command has a Studio plan." };
  const prev = (await secGet(env, "billing").catch(() => null)) || {};
  const status = ["paid", "overdue", "cancelled"].includes(body.status) ? body.status : "paid";
  const paused = !!body.paused, pay = typeof body.pay_url === "string" && /^https:\/\//.test(body.pay_url) ? body.pay_url : null;
  const b = { status, paused, pay_url: pay, at: new Date().toISOString() };
  await secPut(env, "billing", b);
  const product = memEsc(i.product_name || "Command");
  if (status === "paid" && (prev.status === "overdue" || prev.status === "cancelled" || prev.paused)) {
    await secLog(env, { actor: "Studio Flow", action: "billing_paid", summary: "Payment received. Everything is running as normal." + (prev.paused ? " Background AI work switched back on." : "") });
    await secTg(env, "✅ <b>Thank you, your payment has come through</b>\nYour " + product + " is running as normal" + (prev.paused ? ", and your AI team's background work is back on." : ".")).catch(() => {});
  } else if (status !== "paid" && paused && !prev.paused) {
    await secLog(env, { actor: "Studio Flow", action: "billing_paused", summary: "Background AI work paused after " + BILLING_GRACE_DAYS + " days without payment. Chat, inbox and phone keep running; nothing deleted." });
    await secTg(env, "🌙 <b>Your AI team's background work is paused</b>\nWe haven't received payment for " + product + " for " + BILLING_GRACE_DAYS + " days. Your website chat, inbox and phone keep answering customers, and nothing has been deleted." + (pay ? "\nPay here and it switches straight back on: " + pay : "\nReply here or call Studio Flow to sort it out.")).catch(() => {});
  } else if (status !== "paid" && status !== prev.status) {
    await secLog(env, { actor: "Studio Flow", action: "billing_" + status, summary: status === "cancelled" ? "Command plan cancelled." : "A payment didn't go through." });
    await secTg(env, status === "cancelled" ? "Your " + product + " plan has been cancelled. Your AI team keeps working for " + BILLING_GRACE_DAYS + " more days. Reply here or call Studio Flow if that wasn't meant to happen." : "💳 <b>Your last payment for " + product + " didn't go through</b>\nNothing has changed yet, and your AI team keeps working." + (pay ? "\nPay here: " + pay : "") + "\nIf it isn't sorted within " + BILLING_GRACE_DAYS + " days, the background AI work pauses (chat, inbox and phone keep running).").catch(() => {});
  }
  return { ok: true, billing: b };
}
async function billingPaused(env) {
  const b = await secGet(env, "billing").catch(() => null);
  return !!(b && b.paused);
}
