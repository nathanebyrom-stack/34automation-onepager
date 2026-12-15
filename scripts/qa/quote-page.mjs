// QA only (not shipped). The quote form in a real browser, with the real headers (so the real CSP) and the real functions: every theme at phone and desktop width,
// axe, a whole request by keyboard alone, the error paths, scripts off, and that /models/ and the home enquiry form still work. Saves screenshots to look at.
// Usage: node scripts/build.mjs && CHROME_PATH=... node scripts/qa/quote-page.mjs <outdir>   (needs playwright-core and axe-core)
import { chromium } from "playwright-core";
import { readFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { rig, png, bulk, HEADS } from "./quote-rig.mjs";
const out = process.argv[2] || "quote-shots"; mkdirSync(out, { recursive: true });
const axe = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");
const { base, mock, stop } = await rig({ port: 8792, mockPort: 8797 });
const b = await chromium.launch({ executablePath: process.env.CHROME_PATH || "/usr/bin/google-chrome", args: ["--no-sandbox", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let bad = 0, n = 0; const row = (what, ok, got = "") => { n++; if (!ok) bad++; console.log(`${ok ? "  ok   " : "  FAIL "}${what}${got !== "" ? "  →  " + got : ""}`); };
const file = (name, buffer, mimeType = "image/png") => ({ name, mimeType, buffer });
const P1 = file("Valve front.png", png()), P2 = file("Valve side.png", png(240, 320, [190, 160, 90])), D = file("GA-drawing.pdf", bulk(HEADS.pdf, 1400000), "application/pdf");
// Turnstile's own script can't run here, so a stand-in gives the token a test asks for (window.__ts) and records the action the page asked for
const TS = "window.turnstile={render:(e,o)=>{window.__act=o.action;window.__opt=o;return 'w1'},getResponse:()=>window.__ts===undefined?'ok:'+window.__act:window.__ts,reset:()=>{window.__resets=(window.__resets||0)+1}};window[new URL(document.currentScript.src).searchParams.get('onload')]()";
async function open(path, { w = 1440, h = 900, mode = "dark", js = true, block = false, gl = true, motion = "no-preference" } = {}) {
  const c = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: w < 700 ? 2 : 1, hasTouch: w < 700, isMobile: w < 700, colorScheme: mode === "light" ? "light" : "dark", javaScriptEnabled: js, reducedMotion: motion });
  if (js) await c.addInitScript((t) => { try { localStorage.setItem("34-theme", t); } catch (e) {} document.addEventListener("securitypolicyviolation", (e) => console.error("CSP " + e.violatedDirective + " " + e.blockedURI)); }, mode);
  await c.route("https://challenges.cloudflare.com/**", (r) => (block ? r.abort() : r.fulfill({ contentType: "text/javascript", body: TS })));
  await c.route(/cloudflareinsights/, (r) => r.abort());
  const p = await c.newPage(); p.log = []; p.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/GL Driver Message|GPU stall/.test(m.text())) p.log.push(m.text()); }); p.on("pageerror", (e) => p.log.push("pageerror " + e.message));
  await p.goto(base + path, { waitUntil: "networkidle" }); await p.evaluate(() => document.fonts.ready); return p;
}
const over = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const audit = async (p) => { await p.evaluate(axe); const r = await p.evaluate(() => axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"] })); return r.violations.map((v) => `${v.id} (${v.impact}) ${v.nodes.map((x) => x.target.join(" ")).slice(0, 3).join(" ; ")}`); };
const shot = (p, name, full = true) => p.screenshot({ path: `${out}/${name}.png`, fullPage: full });
async function fill(p, x = {}) {
  const v = { product: "Four-way valve 34A-0100", does: "Sends a flow one of four ways", parts: "Body, 1, 316L stainless\nBall, 1, 316L stainless\nSeat ring, 4, PTFE", measurements: "Bore 50 mm\nFace to face 230 mm", threads: "M8", materials: "316L stainless, bead blasted", name: "Sam Tester", company: "Test Valves", email: "sam@tester.example", ...x };
  for (const [k, t] of Object.entries(v)) await p.fill("#q-" + k, t);
  await p.setInputFiles("#q-photos", [P1, P2]); await p.setInputFiles("#q-drawing", D); await p.waitForFunction(() => document.querySelectorAll(".q-files li").length === 3 && document.querySelectorAll(".q-th canvas").length === 2);
  await p.check('input[value="Dimensions"]'); await p.check('input[value="Parts list"]'); await p.check('input[name=use][value="Website"]');
}
try {
  for (const mode of ["dark", "light", "starlight"]) for (const [w, h] of [[375, 812], [1440, 900]]) {
    const t = `${{ dark: "Night", light: "Day", starlight: "Starlight" }[mode]} ${w}`, p = await open("/models/quote/", { w, h, mode });
    if (w > 999) await p.waitForSelector(".m-d.on", { timeout: 20000 }).then(() => p.waitForTimeout(1200)).catch(() => row(t + " live valve", false));
    const ov = [await over(p)], h1 = await p.textContent("h1"); row(t + " headline shows without its [CONFIRM] note", h1.startsWith("Ever been on a 10-minute call") && (await p.getAttribute(".q-priv a", "href")) === "/privacy/#quote"); await shot(p, `${mode}-${w}-1-empty`); const a1 = await audit(p);
    await p.click("#qBtn"); await p.waitForSelector("#qSum:not([hidden])"); await p.waitForTimeout(250); ov.push(await over(p)); await shot(p, `${mode}-${w}-2-errors`); const a2 = await audit(p);
    row(t + " errors: summary lists all six, in order, and has focus", (await p.$$eval("#qSum li", (l) => l.map((x) => x.textContent).join("|"))) === "Add the product name.|Add a line on what it does.|Add at least one photo.|Add your name.|Add your company name.|Add your email address." && (await p.evaluate(() => document.activeElement.id)) === "qSum");
    await fill(p); row(t + " errors tick off as they're fixed", (await p.textContent("#qSumT")) === "All fixed" && !(await p.$(".q-f.bad"))); await p.waitForTimeout(350); ov.push(await over(p)); await shot(p, `${mode}-${w}-3-filled`); const a3 = await audit(p);
    const k = mock.mails.length; await p.click("#qBtn"); await p.waitForSelector(".q-done"); await p.waitForTimeout(250); ov.push(await over(p)); await shot(p, `${mode}-${w}-4-done`, false); const a4 = await audit(p), m = mock.mails[k];
    row(t + " sends: files arrive whole, focus on the thank-you", m.attachments.length === 3 && [P1, P2, D].every((f, i) => Buffer.from(m.attachments[i].content, "base64").equals(f.buffer)) && mock.verified.at(-1) === "ok:quote" && (await p.evaluate(() => document.activeElement.className)) === "q-done", m.attachments.map((x) => x.filename).join(", "));
    row(t + " no sideways scroll in any state", ov.every((x) => x <= 0), ov.join(","));
    const ax = [...new Set([...a1, ...a2, ...a3, ...a4])]; row(t + " axe, four states", !ax.length, ax.join(" | ") || "0 violations");
    row(t + " console and CSP clean", !p.log.length, p.log.join(" | ") || "nothing logged"); await p.context().close();
  }
  for (const w of [320, 768, 1024, 1920]) { const p = await open("/models/quote/", { w, h: 900 }); await fill(p); row(`width ${w}: no sideways scroll`, (await over(p)) <= 0); await shot(p, `dark-${w}-filled`); await p.context().close(); }

  { // keyboard alone: from the top of the page to the thank-you, no mouse
    const p = await open("/models/quote/"), seen = []; p.on("filechooser", () => {}); /* keeps Playwright listening between picks */ let guard = 0; const at = () => p.evaluate(() => { const a = document.activeElement; return a.id || a.value || a.getAttribute("aria-label") || a.className || a.textContent.trim(); });
    const to = async (id) => { for (;;) { if ((await at()) === id) return; await p.keyboard.press("Tab"); const x = await at(); seen.push(x); if (x.startsWith("q")) await p.waitForTimeout(700); /* the page scrolls smoothly */ if (++guard > 90) throw new Error("never reached " + id + ": " + seen.join(" > ")); const r = await p.evaluate(() => { const e = document.activeElement, t = e.matches(".q-drop input") ? e.parentNode : e.matches(".q-opts input") ? e.nextElementSibling : e.matches(".q-tick input") ? e.nextElementSibling : e, s = getComputedStyle(t), q = t.getBoundingClientRect(); return { ring: s.outlineStyle !== "none" || s.boxShadow !== "none" || s.backgroundColor !== "rgba(0, 0, 0, 0)", on: q.bottom > 0 && q.top < innerHeight }; }); if (x.startsWith("q") && (!r.ring || !r.on)) row("focus visible on " + x, false, JSON.stringify(r)); } };
    const type = async (id, t) => { await to(id); await p.keyboard.type(t); }, pick = async (id, f) => { await to(id); const c = p.waitForEvent("filechooser"); await p.keyboard.press("Space"); await (await c).setFiles(f); await p.waitForFunction((l) => document.querySelector(l + " li"), `#${id}-l`); };
    await type("q-product", "Valve"); await type("q-does", "Opens and closes"); await pick("q-photos", [P1, P2]); await shot(p, "keyboard-files", false);
    await to("Remove Valve front.png"); await p.keyboard.press("Enter"); row("keyboard: removing a photo moves focus to the next Remove", (await at()) === "Remove Valve side.png"); await p.keyboard.press("Enter"); row("keyboard: removing the last one goes back to the file box", (await at()) === "q-photos");
    { const c = p.waitForEvent("filechooser"); await p.keyboard.press("Space"); await (await c).setFiles([P1]); await p.waitForSelector("#q-photos-l li"); }
    await pick("q-drawing", D); await type("q-parts", "Body"); await to("Turn and zoom"); await p.keyboard.press("Space"); await to("Website"); await p.keyboard.press("Space"); await p.keyboard.press("ArrowRight");
    await type("q-name", "Sam Tester"); await type("q-company", "Test"); await type("q-email", "sam@tester"); await to("qBtn"); await p.keyboard.press("Enter"); await p.waitForSelector("#qSum:not([hidden])");
    await p.keyboard.press("Tab"); await p.keyboard.press("Enter"); row("keyboard: the link in the summary goes to the field", (await at()) === "q-email"); await p.keyboard.press("End"); await p.keyboard.type(".example"); row("keyboard: the mark clears once it's right", !(await p.getAttribute("#q-email", "aria-invalid")));
    const k = mock.mails.length; await to("qBtn"); await p.keyboard.press("Enter"); await p.waitForSelector(".q-done"); const m = mock.mails[k]; row("keyboard: sent, with the picks made", /Model to show: Turn and zoom\nUsed on: Social media/.test(m.text) && m.attachments.length === 2, `${guard} tab stops`); row("keyboard: honeypot never focused", !seen.includes("q-web")); await p.context().close();
  }
  { // file checks in the page
    const p = await open("/models/quote/"), e = (f) => p.textContent(`#q-${f}-e`), put = async (f, x) => { const was = await e(f); await p.setInputFiles("#q-" + f, x); await p.waitForFunction(([f, t]) => { const n = document.getElementById(`q-${f}-e`).textContent; return n && n !== t; }, [f, was]); return e(f); }, M = 1048576;
    row("page: program renamed .jpg is refused", /isn’t a JPG or PNG file we can open/.test(await put("photos", file("valve.jpg", bulk(HEADS.exe, 4000)))), await e("photos"));
    row("page: HEIC is refused", /isn’t a JPG or PNG file\./.test(await put("photos", file("IMG_1.HEIC", bulk("\0\0\0\x18ftypheic", 4000)))), await e("photos"));
    row("page: over 8 MB is refused", /8.5 MB\. The most/.test(await put("photos", file("big.jpg", bulk(HEADS.jpg, 8.5 * M)))), await e("photos"));
    row("page: a sixth photo is left out", /up to 5 photos/.test(await put("photos", [1, 2, 3, 4, 5, 6].map((i) => file(i + ".png", png(40 + i, 40))))) && (await p.$$("#q-photos-l li")).length === 5, await e("photos")); await p.locator("#q-photos").scrollIntoViewIfNeeded(); await p.waitForTimeout(700); await shot(p, "files-too-many", false);
    await p.context().close();
    const q = await open("/models/quote/", { w: 375, h: 812 }); await fill(q); await q.setInputFiles("#q-photos", ["a", "b"].map((x) => file(x + ".jpg", bulk(HEADS.jpg, 7.8 * M), "image/jpeg"))); await q.waitForTimeout(400); const k = mock.mails.length; await q.click("#qBtn"); await q.waitForTimeout(300);
    row("page: over 15 MB in all is held back, with the reason", (await q.isVisible("#qSum")) && mock.mails.length === k, await q.textContent("#qSum li")); await shot(q, "total-over-375"); row("page: long messages don't push it sideways", (await over(q)) <= 0); await q.context().close();
  }
  { // when the sending goes wrong
    const p = await open("/models/quote/"); await fill(p); const msg = () => p.textContent("#qMsg"), go = async () => { await p.click("#qBtn"); await p.waitForFunction(() => !document.getElementById("qBtn").disabled && document.querySelector("#qMsg.err"), null, { timeout: 25000 }); return msg(); };
    mock.resend = 500; row("Resend down: says so, offers email, keeps everything", /didn’t send.*nathan@34automation/.test(await go()) && (await p.inputValue("#q-parts")).startsWith("Body") && (await p.$$(".q-files li")).length === 3 && (await p.evaluate(() => window.__resets)) === 1, await msg()); await shot(p, "send-failed", false);
    await p.route("**/api/quote", (r) => r.fulfill({ status: 503, contentType: "text/html", body: "<html>error code: 1102</html>" })); row("Cloudflare error page instead of an answer", /didn’t send/.test(await go())); await p.unroute("**/api/quote");
    await p.evaluate(() => { window.__ts = "ok:enquiry"; }); mock.resend = 200; row("wrong Turnstile action is turned away", /didn’t send/.test(await go()));
    await p.evaluate(() => { window.__ts = ""; window.__opt["before-interactive-callback"](); }); row("Turnstile wants a tick", /Complete the spam check above/.test(await go()), await msg());
    await p.evaluate(() => { window.__ts = undefined; }); const k = mock.mails.length; await p.click("#qBtn"); await p.waitForSelector(".q-done"); row("then it sends on the next try", mock.mails.length === k + 1); await p.context().close();
    const q = await open("/models/quote/", { block: true }); await fill(q); await q.click("#qBtn"); await q.waitForSelector("#qMsg.err"); row("Turnstile blocked: offers email, and warns before a reload", /spam check can’t load.*Copy what you’ve typed before you reload.*attached\.$/.test(await q.textContent("#qMsg")), await q.textContent("#qMsg")); await q.context().close();
  }
  { const p = await open("/models/quote/", { js: false, w: 375, h: 812 }); row("scripts off: form gone, email address shown", !(await p.isVisible("#q")) && (await p.isVisible("#qOff")), (await p.textContent("#qOff")).trim()); await shot(p, "nojs-375"); await p.context().close(); }
  { const p = await open("/models/quote/", { mode: "dark" }); await p.click("#mDay"); row("theme switch works here", (await p.evaluate(() => getComputedStyle(document.body).backgroundColor)) === "rgb(236, 238, 240)"); await p.context().close(); }
  // the neighbours
  for (const [w, h, mode] of [[375, 812, "dark"], [1440, 900, "dark"], [1440, 900, "light"]]) { const p = await open("/models/", { w, h, mode }); await p.waitForFunction(() => document.querySelectorAll(".m-card.on").length === 4, null, { timeout: 30000 }); const l = p.locator('.m-close a[href="/models/quote/"]'); await l.scrollIntoViewIfNeeded(); await p.waitForTimeout(500); await shot(p, `models-${mode}-${w}-close`, false); row(`/models/ ${mode} ${w}: four models start, link to the form, no overflow, console clean`, (await l.isVisible()) && (await over(p)) <= 0 && !p.log.length, p.log.join(" | ")); await l.click(); await p.waitForURL("**/models/quote/"); await p.context().close(); }
  { const p = await open("/", { motion: "reduce" }); await p.locator("#enq").scrollIntoViewIfNeeded(); await p.fill("#e-name", "Sam"); await p.fill("#e-email", "sam@tester.example"); await p.fill("#e-msg", "Hello"); await p.waitForTimeout(800); const k = mock.mails.length; await p.click("#enqBtn"); await p.waitForSelector("#enqWrap .enq-done"); row("home enquiry form still sends", mock.mails.length === k + 2 && mock.verified.at(-1) === "ok:enquiry", mock.mails[k].subject); await p.context().close(); }
} catch (e) { bad++; console.error(e); }
await b.close(); stop(); console.log(bad ? `\n${bad} FAILED of ${n}` : `\nall ${n} checks passed`); process.exit(bad ? 1 : 0);
