// src/app/serve.js
var b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
var BIN = null;
var bin = () => BIN ||= { "/app/logo.webp": b64(APP.logo), "/app/mark.webp": b64(APP.mark), "/app/icon.png": b64(APP.icon), "/app/email-logo.png": b64(APP.emailLogo) };
var TYPES = {
  "/app/app.js": ["text/javascript; charset=utf-8", () => APP.js],
  "/app/orb.js": ["text/javascript; charset=utf-8", () => APP.orb],
  "/app/app.css": ["text/css; charset=utf-8", () => APP.css + "\n" + THEMES_CSS],
  "/app/manifest.webmanifest": ["application/manifest+json", () => APP.manifest],
  "/app/demo.js": ["text/javascript; charset=utf-8", () => COMMAND_DEMO_JS],
  "/app/logo.webp": ["image/webp", () => bin()["/app/logo.webp"]],
  "/app/mark.webp": ["image/webp", () => bin()["/app/mark.webp"]],
  "/app/icon.png": ["image/png", () => bin()["/app/icon.png"]],
  "/app/email-logo.png": ["image/png", () => bin()["/app/email-logo.png"]]
};
// v157 the real logos of the services a client connects (Gmail, Outlook, Google Calendar, Google Business Profile,
// GoHighLevel, Telegram, Stripe), fetched from each service's own site icon and served from Command's own address
// (so the app's strict security policy stays as it is). Cached for a week.
var BRAND_ICONS = { gmail: "mail.google.com", outlook: "outlook.live.com", gcal: "calendar.google.com", gbp: "business.google.com", google: "google.com", ghl: "gohighlevel.com", telegram: "telegram.org", stripe: "stripe.com", whatsapp: "whatsapp.com", facebook: "facebook.com", instagram: "instagram.com" };
async function brandIcon(name) {
  const host = BRAND_ICONS[name];
  if (!host) return new Response("Not found", { status: 404 });
  const key = new Request("https://brand-icons.internal/" + name + "-v1.png");
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const hit = cache && await cache.match(key).catch(() => null);
  if (hit) return hit;
  const r = await fetch("https://www.google.com/s2/favicons?domain=" + host + "&sz=64").catch(() => null);
  const type = (r && r.headers.get("content-type")) || "";
  if (!r || !r.ok || !/^image\//.test(type)) return new Response("Not found", { status: 404 });
  const out = new Response(await r.arrayBuffer(), { headers: { "Content-Type": type, "Cache-Control": "public, max-age=604800", "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": "same-origin" } });
  if (cache) await cache.put(key, out.clone()).catch(() => {});
  return out;
}
var isAppAsset = (pathname) => Object.prototype.hasOwnProperty.call(TYPES, pathname) || /^\/app\/brand\/[a-z]+\.png$/.test(pathname);
function appAsset(request) {
  const url = new URL(request.url);
  const bm = url.pathname.match(/^\/app\/brand\/([a-z]+)\.png$/);
  if (bm && ["GET", "HEAD"].includes(request.method)) return brandIcon(bm[1]);
  const t = TYPES[url.pathname];
  if (!t || !["GET", "HEAD"].includes(request.method)) return new Response("Not found", { status: 404 });
  const etag = '"' + APP.v + '"';
  const cache2 = url.searchParams.get("v") === APP.v ? "public, max-age=31536000, immutable" : url.pathname === "/app/email-logo.png" ? "public, max-age=2592000" : "public, max-age=300, must-revalidate";
  const corp = url.pathname === "/app/email-logo.png" ? "cross-origin" : "same-origin";
  const headers = { "Content-Type": t[0], "Cache-Control": cache2, ETag: etag, "X-Content-Type-Options": "nosniff", "Cross-Origin-Resource-Policy": corp };
  if (request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
  return new Response(request.method === "HEAD" ? null : t[1](), { headers });
}
var CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src https://fonts.gstatic.com",
  "img-src 'self' data: https://assets.cdn.filesafe.space",
  "connect-src 'self'",
  "media-src 'self' blob: mediastream:",
  "manifest-src 'self'",
  "frame-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'"
].join("; ");
function appShell(request) {
  const etag = '"shell-' + APP.v + '"';
  const headers = {
    "Content-Type": "text/html; charset=utf-8",
    // The shell holds no data; revalidate each visit so a new deploy shows straight away.
    "Cache-Control": "no-cache",
    ETag: etag,
    "Content-Security-Policy": CSP,
    "Referrer-Policy": "no-referrer",
    "X-Content-Type-Options": "nosniff",
    "X-Frame-Options": "DENY",
    "X-Robots-Tag": "noindex, nofollow",
    "Permissions-Policy": "microphone=(self), camera=(), geolocation=()"
  };
  if (request && request.headers.get("If-None-Match") === etag) return new Response(null, { status: 304, headers });
  return new Response(APP.html, { headers });
}

