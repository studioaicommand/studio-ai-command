// src/config.js
var IDEAL_CLIENT = `
ESTABLISHED service businesses with real volume and a team, where missed enquiries, no-shows, manual admin and disconnected
software cost real money every week. NO MAIN NICHE: every industry Ty switches on in Growth gets equal attention. Typical fits:
trades and home services, salons, coaches and consultants, agencies (White-Label Command is aimed at agencies and coaches), property management agencies, health clinics (allied health such
as physio and chiro, dental, aesthetics; psychology and GP/medical only when Ty switches them on), beauty and fitness businesses,
and multi-location service businesses. Signals: a real team or 2+ locations, a strong Google review count, real enquiry volume,
software that isn't connected to follow-up and AI. Decision makers: owners, founders, practice and office managers, principals.
A strong fit thinks in return on investment (dollars recovered, jobs or appointments filled, hours saved), not design details.
Not a fit: start-ups with no customers, solo operators after cheap one-off tasks, people only after free advice.
Health clinics carry extra rules: AHPRA advertising (no testimonials, no guaranteed outcomes) and patient privacy.
`.trim();
var MODEL = "claude-sonnet-5-5";
// v184 Which booking calendars this Command reads. GHL_CALENDAR_ID (one or more, comma separated) wins. On a
// client's copy the calendars are discovered from the client's own GHL location (cached a day), and Studio's
// calendars are NEVER used. Studio's own Command keeps CALENDARS.
function calIsClient(env) { let h = ""; try { h = new URL(env.PUBLIC_ORIGIN || "").hostname.toLowerCase(); } catch {} return !!env.FLEET_TOKEN && h !== "studioflowandsystems.app" && h !== "www.studioflowandsystems.app"; }
async function calendarsFor(env) {
  if (env.GHL_CALENDAR_ID) return String(env.GHL_CALENDAR_ID).split(",").map((x) => x.trim()).filter(Boolean).map((id) => ({ id, name: "Calendar" }));
  if (!calIsClient(env)) return CALENDARS;
  const [row] = await select(env, "team_settings", "key=eq.ghl_calendars&select=value&limit=1").catch(() => []);
  const cached = row && row.value;
  if (cached && Array.isArray(cached.list) && Date.now() - Date.parse(cached.at || 0) < 864e5) return cached.list;
  if (!env.GHL_TOKEN || !env.GHL_LOCATION_ID) return (cached && cached.list) || [];
  try {
    const d = await req(env, "GET", "/calendars/?" + q({ locationId: env.GHL_LOCATION_ID }), void 0, "2021-04-15");
    const list = ((d && d.calendars) || []).filter((c) => c && c.id && c.isActive !== false).slice(0, 20).map((c) => ({ id: String(c.id), name: String(c.name || "Calendar").slice(0, 80) }));
    await saveSetting(env, "ghl_calendars", { at: new Date().toISOString(), list }).catch(() => {});
    return list;
  } catch (e) { return (cached && cached.list) || []; }
}
var CALENDARS = [
  { id: "tfzrthnax3Ldpncejghq", name: "Free 30-min call", link: "https://links.studioflowandsystems.com/widget/booking/tfzrthnax3Ldpncejghq" },
  { id: "letd3kiR8QpsaVL6SXkJ", name: "2-hr Systems Business Audit", link: "https://links.studioflowandsystems.com/widget/booking/letd3kiR8QpsaVL6SXkJ" },
  { id: "HIEyBHL0FJ5rzvGOpLA5", name: "Onboarding", link: "https://links.studioflowandsystems.com/widget/booking/HIEyBHL0FJ5rzvGOpLA5" }
];

