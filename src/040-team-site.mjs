// src/team/site.js
var SITE_PATHS = /* @__PURE__ */ new Set(["/experience", "/experience-next", "/command", "/command-next", "/command-classic"]);
var cache = { at: 0, site: {} };
async function siteFlags(env) {
  if (Date.now() - cache.at < 3e4) return cache.site;
  let site = {};
  try {
    site = (await getSettings(env)).site || {};
  } catch {
  }
  cache = { at: Date.now(), site };
  return site;
}
function clearSiteCache() {
  cache = { at: 0, site: {} };
}
function injectBeforeBody(html, layer) {
  const body = html.lastIndexOf("</body>");
  return body < 0 ? html + layer : html.slice(0, body) + layer + html.slice(body);
}
function upgradeCommandHtml(html) {
  return injectBeforeBody(html, SITE_COMMAND);
}

async function siteFetch(request, env, pages) {
  const url = new URL(request.url);
  const isCommand = url.pathname.startsWith("/command");
  if (isCommand && url.pathname !== "/command-classic") {
    if (url.pathname === "/command-next") return appShell(request);
    const f = await siteFlags(env);
    if (f.command_classic !== true) return appShell(request);
  }
  const render = isCommand ? pages.command : pages.public;
  const base = render();
  if (request.method !== "GET") return base;
  const preview2 = url.pathname === "/experience-next";
  const flags = preview2 ? {} : await siteFlags(env);
  const upgrade = preview2 || (isCommand ? flags.command_v2 === true : flags.public_v2 === true);
  if (!upgrade) return base;
  // v347 (58b8b7) Studio's public page layer lives in the Studio-only module 037a; a client build has only its stub
  // (SITE_PUBLIC is ""), so the page is served as it is, with nothing of Studio's added
  if (!isCommand && (typeof SITE_PUBLIC !== "string" || !SITE_PUBLIC)) return base;
  try {
    const html = await base.text();
    const headers = new Headers(base.headers);
    if (preview2) headers.set("X-Robots-Tag", "noindex");
    if (isCommand) return new Response(upgradeCommandHtml(html), { status: base.status, headers });
    headers.set("Content-Security-Policy", widenCsp(headers.get("Content-Security-Policy") || ""));
    return new Response(upgradePublicHtml(frontDeskPage(html), url.origin), { status: base.status, headers });
  } catch (e) {
    console.error("site upgrade:", e.message);
    return render();
  }
}

