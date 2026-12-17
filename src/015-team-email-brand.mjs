// src/team/email-brand.js
var DEFAULT_ORIGIN = "https://studio-intelligence-core-cb9c.studioflowandsystems.workers.dev";
var esc3 = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
var link = (s) => s.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" style="color:#0b7fc2;text-decoration:underline">$1</a>');
function stripSignoff(text) {
  const lines = String(text || "").replace(/\r\n/g, "\n").trimEnd().split("\n");
  const isName = (l) => /^\s*(—|-|–)?\s*ty( brazel)?\s*[,.]?\s*$/i.test(l) || /^\s*(founder|studio flow( & systems)?)[^\n]{0,40}$/i.test(l);
  const isClose = (l) => /^\s*(cheers|thanks|thank you|many thanks|kind regards|regards|best|best regards|warm regards|talk soon|speak soon|all the best)[,!.]?\s*(ty)?[,.]?\s*$/i.test(l);
  const trim2 = () => {
    while (lines.length && !lines.at(-1).trim()) lines.pop();
  };
  trim2();
  for (let i = 0; i < 6 && lines.length; i++) {
    if (isName(lines.at(-1)) || isClose(lines.at(-1))) {
      lines.pop();
      trim2();
    } else break;
  }
  return lines.join("\n").trimEnd();
}
// v156 A client's own Command sends email in the CLIENT's name and colours, never Studio Flow's (no Studio logo, links,
// booking calendar or socials). Light, simple and readable in every inbox: their name as the header, the message,
// a sign-off from the owner, their website, a button only when the message is about a link (e.g. a payment link),
// and for a first email to a business, who it's from and an easy way to say no.
function brandedEmailClient(opts, i) {
  const font = "font-family:Arial,Helvetica,sans-serif";
  const col = /^#[0-9a-f]{6}$/i.test(i.colours && i.colours.primary || "") ? i.colours.primary : "#1f3a5f";
  const biz = esc3(i.business_name || ""), owner = String(i.owner_name || i.owner_first || "").trim();
  const names = [owner, i.owner_first, i.business_name].filter(Boolean).map((x) => String(x).toLowerCase());
  const lines = stripSignoff(opts.body).split("\n");
  for (let k = 0; k < 4 && lines.length; k++) { const l = lines.at(-1).trim().replace(/[,.!]$/, "").toLowerCase(); if (!l || names.includes(l) || /^(cheers|thanks|thank you|kind regards|regards|warm regards|best|best regards|talk soon|speak soon|all the best)(,?\s+\S+)?$/.test(l) && (l.split(/\s+/).length <= 3)) lines.pop(); else break; }
  const text = lines.join("\n").trim();
  const lk = (t) => t.replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)])/g, '<a href="$1" target="_blank" style="color:' + col + ';text-decoration:underline">$1</a>');
  const paras = text.split(/\n{2,}/).map((x) => `<p style="margin:0 0 16px 0;${font};color:#1f2933;font-size:16px;line-height:1.7">${lk(esc3(x)).replace(/\n/g, "<br>")}</p>`).join("");
  const site = /^https?:\/\//.test(String(i.website || "")) ? String(i.website).replace(/"/g, "%22") : "";
  const ctaUrl = opts.cta && /^https:\/\//.test(String(opts.cta.url || "")) ? String(opts.cta.url).replace(/"/g, "%22") : "";
  const ctaLabel = esc3(String((opts.cta && opts.cta.btn) || "Open").replace(/&#8594;|→/g, "").trim());
  const btn = ctaUrl ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin:6px 0 20px 0"><tr><td style="background:${col};border-radius:8px"><a href="${ctaUrl}" target="_blank" style="display:inline-block;padding:12px 22px;${font};font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none">${ctaLabel}</a></td></tr></table>` : "";
  const close = opts.closing === "" ? "" : esc3(opts.closing || "Cheers,");
  const sign = `<p style="margin:4px 0 0 0;${font};color:#1f2933;font-size:16px;line-height:1.6">${close ? close + "<br>" : ""}<b>${esc3(owner || i.business_name || "")}</b>${owner ? "<br>" + biz : ""}${site ? `<br><a href="${site}" target="_blank" style="color:${col};text-decoration:none">${esc3(site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, ""))}</a>` : ""}</p>`;
  const why = opts.cold ? `<p style="margin:20px 0 0 0;${font};color:#6b7785;font-size:12px;line-height:1.6">You're getting this from ${biz} because ${opts.businessName ? esc3(opts.businessName) + " publishes" : "your organisation publishes"} this email address. Not for you? Just reply "no thanks" and we won't email again.</p>` : `<p style="margin:20px 0 0 0;${font};color:#6b7785;font-size:12px;line-height:1.6">Prefer not to hear from us? Just reply "no thanks".</p>`;
  const preview = esc3(text.replace(/\s+/g, " ").slice(0, 110));
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${biz}</title></head><body style="margin:0;padding:0;background:#f3f5f8">
<div style="display:none;font-size:1px;color:#f3f5f8;line-height:1px;max-height:0;max-width:0;opacity:0;overflow:hidden">${preview}</div>
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background:#f3f5f8"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:600px;background:#ffffff;border-radius:12px;border:1px solid #e3e8ee;border-collapse:separate;overflow:hidden">
<tr><td style="background:${col};padding:16px 26px;${font};color:#ffffff;font-size:17px;font-weight:bold;letter-spacing:.3px">${biz}</td></tr>
<tr><td style="padding:26px 26px 22px 26px">${paras}${btn}${sign}${why}</td></tr>
</table></td></tr></table></body></html>`;
}
function brandedEmail(opts = {}) {
  { const cv = (typeof INST_CACHE !== "undefined" && INST_CACHE.v) || (typeof INST_LAST !== "undefined" && INST_LAST) || null; if (cv && cv.custom) return brandedEmailClient(opts, cv); }
  // v193 a client's copy whose profile isn't loaded yet gets a plain, unbranded email: never Studio's signature or links
  { const me = globalThis.__sfMeterEnv; let h = ""; try { h = new URL((me && me.PUBLIC_ORIGIN) || "").hostname; } catch {} if (me && me.FLEET_TOKEN && h && !/(^|\.)studioflowandsystems\.app$/.test(h)) return brandedEmailClient(opts, { custom: true, business_name: "", colours: {} }); }
  const style = String((typeof globalThis !== "undefined" && globalThis.__SF_EMAIL_STYLE) || "").toLowerCase();
  // v344 (58b8b6) Studio's own designs (the dark Studio Flow email and the classic signature card) live in the Studio-only
  // module 015b-studio-email-brand. A client's build has only stubs there (they return "" or no string), so a client's email is
  // always its own plain, branded one and never carries Studio's name, logo, links or signature.
  if (style === "classic" || opts.style === "classic") { const c = brandedEmailClassic(opts); if (typeof c === "string" && c) return c; }
  const sf = brandedEmailStudio(opts);
  if (typeof sf === "string" && sf) return sf;
  return brandedEmailClient(opts, { custom: true, business_name: "", colours: {} });
}
