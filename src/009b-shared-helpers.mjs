// v328 (58b1) Helpers shared by client features and Studio's leak report: the value of a new customer by trade, words
// that fit the business, the trade scale, the usual missed-enquiry ranges, a site's key, and the small text helpers (esc, cap, money). They lived in the
// leak report module (010), which Studio keeps to itself; they live here so the leak report can leave a client's build.
var VALUE = {
  allied: { value: 95, unit: "new patient (first visit)", who: "patients" },
  dental: { value: 250, unit: "new patient (first visit)", who: "patients" },
  aesthetics: { value: 350, unit: "new client (first treatment)", who: "clients" },
  psychology: { value: 200, unit: "new client (first session)", who: "clients" },
  medical: { value: 80, unit: "new patient (first visit)", who: "patients" },
  property: { value: 1500, unit: "new landlord (first-year fees)", who: "landlords" },
  trades: { value: 450, unit: "new customer (first job)", who: "customers" },
  coaching: { value: 1200, unit: "new client (first program)", who: "clients" },
  realestate: { value: 5000, unit: "new vendor (one listing)", who: "vendors" },
  fitness: { value: 400, unit: "new member (first 3 months)", who: "members" },
  beauty: { value: 150, unit: "new client (first visit)", who: "clients" },
  accounting: { value: 1500, unit: "new client (first year)", who: "clients" },
  legal: { value: 3000, unit: "new client (first matter)", who: "clients" },
  hospitality: { value: 300, unit: "new function or group booking", who: "guests" },
  multi: { value: 200, unit: "new customer (first visit)", who: "customers" },
  other: { value: 150, unit: "new customer (first job)", who: "customers" }
};
// v140 words that fit the business: an agency is not a clinic, a landlord is not a patient.
var BIZ_WORDS = {
  allied: ["clinic", "patient", "bookings"], dental: ["practice", "patient", "bookings"], medical: ["practice", "patient", "bookings"],
  aesthetics: ["clinic", "client", "bookings"], psychology: ["practice", "client", "bookings"], property: ["agency", "landlord", "enquiries"],
  realestate: ["agency", "vendor", "enquiries"], fitness: ["studio", "member", "bookings"], beauty: ["salon", "client", "bookings"],
  accounting: ["firm", "client", "enquiries"], legal: ["firm", "client", "enquiries"], hospitality: ["venue", "guest", "bookings"],
  trades: ["business", "customer", "jobs"], coaching: ["business", "client", "enquiries"], multi: ["business", "customer", "bookings"], other: ["business", "customer", "enquiries"]
};
var LOSS = { booking: [2, 5], after_hours: [2, 5], mobile: [1, 3], capture: [2, 5], reviews: [1, 3], stale: [0, 1] };
var SCALE = { property: 0.25, realestate: 0.2, accounting: 0.3, legal: 0.3, coaching: 0.3, trades: 0.5, other: 0.6 };
var siteKey = (u) => {
  try {
    const x = new URL(/^https?:/i.test(u) ? u : "https://" + u);
    return x.origin.replace(/^http:/, "https:").replace("://www.", "://");
  } catch {
    return null;
  }
};
var esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
var cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
var money = (n) => "$" + Math.round(n).toLocaleString("en-AU");
