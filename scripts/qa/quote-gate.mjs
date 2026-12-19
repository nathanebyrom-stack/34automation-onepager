// QA only (not shipped). The production gate on the quote form: runs the strict build on temporary copies of the repo with the wording, the privacy page and the switch changed,
// and checks which ones it lets through. Usage: node scripts/qa/quote-gate.mjs   (exits 1 if anything is wrong)
import { cpSync, mkdtempSync, readFileSync, writeFileSync, rmSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join } from "node:path";
const dir = mkdtempSync(join(tmpdir(), "quote-gate-")), at = (p) => join(dir, p);
for (const p of ["content", "public", "scripts", "templates", "site.config.json"]) cpSync(p, at(p), { recursive: true });
const cfg = readFileSync("site.config.json", "utf8"), asIs = readFileSync("public/privacy/index.html", "utf8"), priv = asIs.replace(/ id="quote"/g, ""), SECTION = '<h2 class="h3" id="quote">Stand-in</h2><p>Stand-in notice words.</p>';
const DONE = { enabled: true, signedOff: true, headline: "Stand-in headline", privacyLine: "Stand-in privacy line.", galleryOptIn: "Stand-in gallery words.", priceLine: "" };
let bad = 0, n = 0;
function run(what, quote, passes, names, { section = SECTION, strict = true } = {}) {
  const c = JSON.parse(cfg); c.quote = quote; if (!/^\d/.test(c.privacyUpdated)) c.privacyUpdated = "1 January 2026"; // another check's business, not this one's
  writeFileSync(at("site.config.json"), JSON.stringify(c)); writeFileSync(at("public/privacy/index.html"), section === null ? asIs : priv.replace("</main>", section + "</main>")); // null: the notice as committed
  const r = spawnSync("node", ["scripts/build.mjs"], { cwd: dir, encoding: "utf8", env: { ...process.env, CF_PAGES_BRANCH: "", STRICT: strict ? "1" : "" } }), html = existsSync(at("dist/models/quote/index.html")) ? readFileSync(at("dist/models/quote/index.html"), "utf8") : "";
  const said = (/aren't finished: (.*?)\. (?:Production|Fine)/.exec(r.stderr) || [])[1] || ""; n++;
  const ok = (r.status === 0) === passes && said === names; if (!ok) bad++;
  console.log(`${ok ? "  ok   " : "  FAIL "}${what}  →  exit ${r.status}${said ? ", names " + said : ""}`); return html;
}
const SEC = 'the quote section of /privacy/ (id="quote")', was = JSON.parse(cfg).quote;
console.log("as committed: " + JSON.stringify({ signedOff: was.signedOff, headline: was.headline, privacyLine: was.privacyLine, galleryOptIn: was.galleryOptIn }));
run("everything finished", DONE, true, "");
run("as committed: the wording and the notice are in, the release switch and the headline hold it", was, false, "quote.signedOff, quote.headline", { section: null });
run("as committed, with a final headline: still held", { ...was, headline: "Stand-in headline" }, false, "quote.signedOff", { section: null });
run("as committed, in a preview", was, true, "quote.signedOff, quote.headline", { section: null, strict: false });
for (const v of [false, undefined, null, "true", 1]) run(`everything finished but signedOff is ${JSON.stringify(v)}`, { ...DONE, signedOff: v }, false, "quote.signedOff");
for (const w of ["", "   ", "TBC", "tbd", "TBA", "TODO: ask legal", "[legal to write]", "PLACEHOLDER: privacy", "[PLACEHOLDER: x]", "Words, then [one gap].", "Half a bracket]", "Placeholders", "XXX", "To be confirmed", "Draft wording, v2"]) run(`privacy line ${JSON.stringify(w)}`, { ...DONE, privacyLine: w }, false, "quote.privacyLine");
run("headline still to confirm", { ...DONE, headline: "[CONFIRM: Nathan] Stand-in" }, false, "quote.headline");
run("gallery words TBC", { ...DONE, galleryOptIn: "TBC" }, false, "quote.galleryOptIn");
run("gallery words empty (no box)", { ...DONE, galleryOptIn: "" }, true, "");
run("price line TODO", { ...DONE, priceLine: "TODO" }, false, "quote.priceLine");
run("privacy notice has no quote section", DONE, false, SEC, { section: "" });
run("quote section only inside an HTML comment", DONE, false, SEC, { section: `<!-- ${SECTION} -->` });
run("privacy notice only mentions it (id of another name)", DONE, false, SEC, { section: '<h2 id="quotes">x</h2><a href="#quote">x</a>' });
run("quote section with a heading and nothing under it", DONE, false, SEC, { section: '<h2 id="quote">Stand-in</h2> <p> </p>' });
run("the same, with another section after it", DONE, false, SEC, { section: '<h2 id="quote">Stand-in</h2><h2>Next</h2><p>Words.</p>' });
run("quote section as a wrapper round its heading", DONE, true, "", { section: '<section id="quote"><h2>Stand-in</h2><ul><li>Words.</li></ul></section>' });
for (const [w, hit] of [["[PLACEHOLDER: legal to write]", "[PLACEHOLDER: legal to write]"], ["Kept for TBC months.", "TBC"], ["Kept for <b>to be&nbsp;confirmed</b>.", "to be confirmed"], ["DRAFT WORDING: we keep", "DRAFT WORDING"], ["TODO", "TODO"]]) run(`quote section says ${JSON.stringify(w)}`, DONE, false, `the wording of /privacy/ ("${hit}")`, { section: `<h2 id="quote">Stand-in</h2><p>${w}</p>` });
run("unfinished words elsewhere in the notice", DONE, false, 'the wording of /privacy/ ("[date]")', { section: "<h2>Other</h2><p>Since [date].</p>" + SECTION });
run("ordinary notice words that come close", DONE, true, "", { section: SECTION + "<p>We draft our emails and check your browser to confirm you're a person. Once your order is confirmed, we write to you.</p><!-- TODO: tidy -->" });
run("enabled in quotation marks", { ...DONE, enabled: "true" }, false, "", { strict: false });
run("form off, nothing finished", { enabled: false, privacyLine: "[x]" }, true, "", { section: "" });
{ const h = run("preview, headline to confirm", { ...DONE, headline: "[CONFIRM: Nathan] Stand-in headline" }, true, "quote.headline", { strict: false }), ok = h.includes('<h1 class="h2">Stand-in headline</h1>') && h.includes('content="noindex"'); n++; if (!ok) bad++; console.log(`${ok ? "  ok   " : "  FAIL "}preview shows the headline without the note, and is noindex`); }
rmSync(dir, { recursive: true, force: true }); console.log(bad ? `\n${bad} FAILED of ${n}` : `\nall ${n} checks passed`); process.exit(bad ? 1 : 0);
