// Build: copy public/ to dist/ and fill the {{PLACEHOLDERS}} from site.config.json.
// Production (Cloudflare branch "main", or STRICT=1) refuses to build while the company details are missing.
import { readFileSync, writeFileSync, rmSync, cpSync, readdirSync, statSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, extname } from "node:path";
import { mkdirSync } from "node:fs";
import { loadPosts, homeStrip, listPage, postPage, fill } from "./news.mjs";
import { LIMITS, EXT, unwritten, unfinished } from "../public/js/quote-rules.js";

const c = JSON.parse(readFileSync("site.config.json", "utf8"));
const prod = process.env.CF_PAGES_BRANCH === "main" || process.env.STRICT === "1";
const missing = ["legalName", "address"].filter((k) => !String(c[k] || "").trim());
if (missing.length && prod) {
  console.error(`\n✖ site.config.json is missing: ${missing.join(", ")}. Production build stopped.\n`);
  process.exit(1);
}
// 3D model quote form (/models/quote/): it takes clients' drawings, so it can't go live while its wording is unfinished or the privacy notice has no section for it
// (an element with id="quote", where the form's own link goes, with words under its heading) or any of the notice still reads as unfinished. Commented-out HTML doesn't count.
// Finished wording isn't enough by itself: quote.signedOff has to be turned to true on purpose, so a word check can never put the form live.
// An empty galleryOptIn is fine (no box on the page); one that still holds placeholder text is not.
const quote = { enabled: false, signedOff: false, headline: "", priceLine: "", privacyLine: "", galleryOptIn: "", ...c.quote };
if (typeof quote.enabled !== "boolean") { console.error(`\n✖ site.config.json: quote.enabled must be true or false, without quotation marks.\n`); process.exit(1); } // the page and /api/quote must agree on it
const notice = (() => {
  const words = (h) => h.replace(/<[^>]+>/g, " ").replace(/&nbsp;/g, " ").trim();
  const html = readFileSync("public/privacy/index.html", "utf8").replace(/<!--[\s\S]*?-->|<(script|style|head)\b[\s\S]*?<\/\1>/gi, ""), at = /<([a-z][a-z0-9]*)\b[^>]*\sid=["']quote["'][^>]*>/i.exec(html);
  const after = at ? (/^h\d$/i.test(at[1]) ? at[0] : "") + html.slice(at.index + at[0].length) : "", body = after.replace(/^\s*<h\d[^>]*>[\s\S]*?<\/h\d>/i, "").split(/<h[12]\b|<\/main>/i)[0]; // from its heading to the next one
  return { section: !!words(body), gap: unfinished(words(html)) };
})();
const quoteGaps = !quote.enabled ? [] : [quote.signedOff !== true && "quote.signedOff", unwritten(quote.headline) && "quote.headline", unwritten(quote.privacyLine) && "quote.privacyLine",
  quote.galleryOptIn.trim() && unwritten(quote.galleryOptIn) && "quote.galleryOptIn", quote.priceLine.trim() && unwritten(quote.priceLine) && "quote.priceLine",
  !notice.section && 'the quote section of /privacy/ (id="quote")', notice.gap && `the wording of /privacy/ ("${notice.gap}")`].filter(Boolean);
if (quoteGaps.length) {
  console.error(`\n${prod ? "✖" : "⚠"} The 3D model quote form is switched on, but these aren't finished: ${quoteGaps.join(", ")}.` +
    (prod ? ` Production build stopped. Finish them, or set quote.enabled to false in site.config.json to leave the form off the site.\n` : ` Fine for a preview (the page is marked noindex); the production build will refuse to run.\n`));
  if (prod) process.exit(1);
}
// social profile links (every footer, JSON-LD sameAs): a handle change is a one-line edit in site.config.json
const badSocial = ["linkedinUrl", "instagramUrl"].filter((k) => !/^https:\/\/[^\s"<>]+$/.test(String(c[k] || "")));
if (badSocial.length) {
  console.error(`\n${prod ? "✖" : "⚠"} site.config.json: ${badSocial.join(", ")} must be a full https:// address.${prod ? " Production build stopped." : ""}\n`);
  if (prod) process.exit(1);
}
// business mobile (footer, 08 Contact, privacy notice, JSON-LD telephone): a UK number, shown and international forms must agree
{
  const shown = String(c.publicPhone || "").replace(/\s+/g, ""), intl = String(c.publicPhoneIntl || "").replace(/\s+/g, "");
  if (!/^0\d{10}$/.test(shown) || intl !== "+44" + shown.slice(1)) {
    console.error(`\n✖ site.config.json: publicPhone ("${c.publicPhone || ""}") and publicPhoneIntl ("${c.publicPhoneIntl || ""}") must be the same UK number, e.g. "07944 329668" and "+44 7944 329668".\n`);
    process.exit(1);
  }
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const name = c.legalName || "⚠ COMPANY NAME MISSING";
const addr = c.address || "⚠ ADDRESS MISSING";
let legal = c.companyNumber
  ? `${name} is registered in ${c.registeredIn || "England and Wales"}, company number ${c.companyNumber}. Registered office: ${addr}.`
  : `${name}, ${addr}.`;
if (c.vatNumber) legal += ` VAT number ${c.vatNumber}.`;

const vals = {
  SITE_URL: c.siteUrl.replace(/\/$/, ""),
  PUBLIC_EMAIL: c.publicEmail,
  PUBLIC_PHONE: c.publicPhone,
  PUBLIC_PHONE_INTL: c.publicPhoneIntl,
  PUBLIC_PHONE_TEL: String(c.publicPhoneIntl || "").replace(/\s+/g, ""), // tel:+447944329668
  CLIENTS_URL: c.clientsUrl,
  LINKEDIN_URL: c.linkedinUrl || "",
  INSTAGRAM_URL: c.instagramUrl || "",
  LEGAL_NAME: name,
  ADDRESS: addr,
  LEGAL_LINE: legal,
  ICO_LINE: c.icoRegistration ? ` ICO registration number: ${c.icoRegistration}.` : "",
  YEAR: String(new Date().getFullYear()),
  BUILD: Date.now().toString(36), // cache-buster on css/js links: a new value every build, so a deploy never pairs new HTML with an hour-old stylesheet
  UPDATED: c.privacyUpdated,
  REPORT_EMAIL: c.reportEmail || c.publicEmail,
  SIGNIN_API: c.signInApi,
  QUOTE_HEADLINE: quote.headline.replace(/^\s*\[confirm[^\]]*\]\s*/i, ""), // a [CONFIRM: ...] in front holds back production; a preview shows the headline without it
  QUOTE_PRIVACY: quote.privacyLine,
  QUOTE_PHOTOS: String(LIMITS.photos),
  QUOTE_FILE_MB: String(LIMITS.fileBytes / 1024 / 1024),
  QUOTE_TOTAL_MB: String(LIMITS.totalBytes / 1024 / 1024),
  QUOTE_PHOTO_TYPES: EXT.photos.map((x) => "." + x).join(",") + ",image/jpeg,image/png", // with the image types named, an iPhone hands over a JPG rather than HEIC
  QUOTE_DRAWING_TYPES: EXT.drawing.map((x) => "." + x).join(","),
};
// The quote form's switchable pieces: each marker in the HTML becomes its piece, or nothing.
const ARROW = '<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><path d="M2 8h11M9 4l4 4-4 4"/></svg>';
const quoteBits = {
  "<!--QUOTE_LINK-->": quote.enabled ? `<a class="btn" href="/models/quote/">Get a quote ${ARROW}</a>` : "",
  "<!--QUOTE_ROBOTS-->": quoteGaps.length ? '<meta name="robots" content="noindex">' : "",
  "<!--QUOTE_PRICE-->": quote.priceLine.trim() ? `<p class="q-price">${esc(quote.priceLine.trim())}</p>` : "",
  "<!--QUOTE_GALLERY-->": quote.galleryOptIn.trim() ? `<label class="q-tick"><input type="checkbox" name="gallery" value="yes"><i aria-hidden="true"></i><span>${esc(quote.galleryOptIn.trim())}</span></label>` : "",
};

// Published reviews: public/reviews.json, rendered into the home page at build time (no layout shift, works without JS).
// A malformed entry stops the build, so a bad edit never goes live.
const reviews = (() => {
  let list;
  try { list = JSON.parse(readFileSync("public/reviews.json", "utf8")); } catch (e) { console.error(`\n✖ public/reviews.json is not valid JSON: ${e.message}\n`); process.exit(1); }
  if (!Array.isArray(list)) { console.error("\n✖ public/reviews.json must be a list: [ ... ]\n"); process.exit(1); }
  const bad = [];
  list.forEach((r, i) => {
    const why = [];
    if (!r || typeof r !== "object") why.push("not an object");
    else {
      if (typeof r.business !== "string" || !r.business.trim() || r.business.trim().length > 80) why.push("business: 1 to 80 characters");
      if (!Number.isInteger(r.rating) || r.rating < 1 || r.rating > 5) why.push("rating: a whole number 1 to 5");
      if (r.comment != null && (typeof r.comment !== "string" || r.comment.length > 280)) why.push("comment: text up to 280 characters");
      if (r.reviewer !== "client" && r.reviewer !== "visitor") why.push('reviewer: "client" or "visitor"');
      if (typeof r.date !== "string" || !/^\d{4}-(0[1-9]|1[0-2])(-\d{2})?$/.test(r.date)) why.push('date: "YYYY-MM-DD"');
    }
    if (why.length) bad.push(`  #${i + 1}: ${why.join("; ")}`);
  });
  if (bad.length) { console.error("\n✖ public/reviews.json has entries that can't be published:\n" + bad.join("\n") + "\n"); process.exit(1); }
  return list.slice().sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
})();
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
function reviewsHtml() {
  if (!reviews.length)
    return `<div class="empty"><span class="lbl">Published reviews</span><p>No reviews yet. The site's new, so there's nothing to show. Yours can be the first, good or bad.</p></div>`;
  const meter = (n) => `<i class="m" aria-hidden="true">${[1, 2, 3, 4, 5].map((k) => `<i${k <= n ? ' class="on"' : ""}></i>`).join("")}</i>`;
  let out = "";
  if (c.reviewsSummary !== false) {
    const avg = reviews.reduce((t, r) => t + r.rating, 0) / reviews.length;
    const a1 = (Math.round(avg * 10) / 10).toFixed(1).replace(/\.0$/, "");
    out += `<div class="rsum"><span>Published</span><span>${reviews.length} review${reviews.length === 1 ? "" : "s"}</span><span>Average</span><span>${a1} out of 5</span></div>`;
  }
  out += `<div class="revs">` + reviews.map((r) => {
    const [y, m] = r.date.split("-");
    const comment = (r.comment || "").trim();
    return `<article class="rev"><div class="rh"><h3 class="h3">${esc(r.business.trim())}</h3><span class="score" role="img" aria-label="Rated ${r.rating} out of 5"><b>${r.rating}</b>/5${meter(r.rating)}</span></div>` +
      (comment ? `<p>${esc(comment)}</p>` : "") + `<span class="lbl">${r.reviewer === "client" ? "Client" : "Site visitor"} <b>·</b> ${MONTHS[+m - 1]} ${y}</span></article>`;
  }).join("") + `</div>`;
  return out;
}

const posts = loadPosts(); // content/news/*.md (scripts/news.mjs); a broken post stops the build

rmSync("dist", { recursive: true, force: true });
cpSync("public", "dist", { recursive: true });
if (!quote.enabled) for (const p of ["models/quote", "js/quote.js", "js/quote-rules.js", "css/quote.css"]) rmSync(join("dist", p), { recursive: true, force: true });
const TEXT = new Set([".html", ".xml", ".txt", ".webmanifest", ".json"]);
let left = [];
(function walk(dir) {
  for (const n of readdirSync(dir)) {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) { walk(p); continue; }
    if (!TEXT.has(extname(n)) && n !== "_headers" && n !== "_redirects") continue;
    if (n === "reviews.json") continue; // visitors' words: never run them through the placeholders
    let s = readFileSync(p, "utf8");
    s = s.replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in vals ? esc(vals[k]) : m));
    const rest = s.match(/\{\{[A-Z_]+\}\}/g);
    if (rest) left.push(`${p}: ${[...new Set(rest)].join(" ")}`);
    if (s.includes("<!--REVIEWS-->")) s = s.replace("<!--REVIEWS-->", reviewsHtml()); // after the placeholders, so a review can't inject one
    if (s.includes("<!--NEWS-->")) s = s.replace("<!--NEWS-->", () => homeStrip(posts)); // same reason: after the placeholders
    for (const [k, v] of Object.entries(quoteBits)) if (s.includes(k)) s = s.replace(k, () => v);
    writeFileSync(p, s);
  }
})("dist");
if (left.length) { console.error("✖ Unfilled placeholders:\n" + left.join("\n")); process.exit(1); }
// News pages: the shared template gets its placeholders first, then each page's own words go in (so a post can't fill a placeholder).
{
  const site = vals.SITE_URL;
  const tpl = readFileSync("templates/news.html", "utf8").replace(/\{\{([A-Z_]+)\}\}/g, (m, k) => (k in vals ? esc(vals[k]) : m));
  const rest = tpl.match(/\{\{[A-Z_]+\}\}/g);
  if (rest) { console.error("✖ Unfilled placeholders in templates/news.html: " + [...new Set(rest)].join(" ")); process.exit(1); }
  const write = (pg) => { mkdirSync(join("dist", pg.path), { recursive: true }); writeFileSync(join("dist", pg.path, "index.html"), fill(tpl, pg)); };
  write(listPage(posts, site));
  for (const p of posts) write(postPage(p, posts, site));
  const urls = [`  <url><loc>${site}/news/</loc>${posts[0] ? `<lastmod>${posts[0].date}</lastmod>` : ""}</url>`, ...posts.map((p) => `  <url><loc>${site}/news/${p.slug}/</loc><lastmod>${p.date}</lastmod></url>`)];
  if (quote.enabled && !quoteGaps.length) urls.unshift(`  <url><loc>${site}/models/quote/</loc></url>`); // not while it's noindex
  const sm = readFileSync("dist/sitemap.xml", "utf8");
  writeFileSync("dist/sitemap.xml", sm.replace("</urlset>", urls.join("\n") + "\n</urlset>"));
}
// CSP guard: every inline <script> must have its sha256 in _headers, or the browser blocks it on the live site
// (no pre-paint theme, no film class). A change to an inline script without the matching hash stops the build.
{
  const csp = readFileSync("dist/_headers", "utf8"), bad = [];
  (function scan(dir) {
    for (const n of readdirSync(dir)) {
      const p = join(dir, n);
      if (statSync(p).isDirectory()) { scan(p); continue; }
      if (extname(n) !== ".html") continue;
      for (const m of readFileSync(p, "utf8").matchAll(/<script(?![^>]*\bsrc=)(?![^>]*application\/(?:ld\+)?json)[^>]*>([\s\S]*?)<\/script>/g)) {
        const h = "sha256-" + createHash("sha256").update(m[1], "utf8").digest("base64");
        if (!csp.includes(`'${h}'`)) bad.push(`${p}: '${h}'`);
      }
    }
  })("dist");
  if (bad.length) { console.error("✖ Inline script not allowed by the CSP in public/_headers. Add its hash to script-src:\n" + [...new Set(bad)].join("\n")); process.exit(1); }
}
console.log(`✓ Built dist/ (${prod ? "production" : "preview"})${missing.length ? " — company details still missing" : ""} · ${reviews.length} published review${reviews.length === 1 ? "" : "s"} · ${posts.length} news post${posts.length === 1 ? "" : "s"}`);
