// QA only (not shipped). Sends the home page's enquiry form and the reviews form to the real functions in Cloudflare's own local runtime (wrangler), with stand-ins on this machine
// for Turnstile's check and for Resend, so no email leaves the building. Checks that 34 gets the whole enquiry and the visitor gets a plain acknowledgement.
// The live site has the acknowledgement switched off (SEND_ACK in wrangler.toml), so this switches it on to check its wording. With LIVE=1 it uses the live setting and checks only 34 is emailed.
// Usage: npm install && node scripts/build.mjs && node scripts/qa/enquiry-api.mjs   (exits 1 if anything is wrong)
import http from "node:http";
import { spawn } from "node:child_process";
const PORT = 8821, MOCK = 8822, base = `http://127.0.0.1:${PORT}`, m = `http://127.0.0.1:${MOCK}`;
let mails = [], resend = 200, log = "", bad = 0, n = 0;
const LIVE = process.env.LIVE === "1";
const mock = http.createServer((req, res) => {
  const c = []; req.on("data", (x) => c.push(x)).on("end", () => {
    const raw = Buffer.concat(c).toString("utf8"), out = (s, b) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(b)); };
    if (req.url === "/siteverify") { const t = /name="response"\r\n\r\n([^\r]*)/.exec(raw)?.[1] || ""; return out(200, t.startsWith("ok:") ? { success: true, action: t.slice(3) } : { success: false, "error-codes": ["invalid-input-response"] }); } // "ok:enquiry" passes as that form
    if (resend !== 200) return out(resend, { name: "validation_error" });
    mails.push(JSON.parse(raw)); out(200, { id: "test" });
  });
}).listen(MOCK, "127.0.0.1");
const w = spawn("npx", ["wrangler", "pages", "dev", "dist", "--port", String(PORT), "--ip", "127.0.0.1", ...Object.entries({ RESEND_API_KEY: "test-key", TURNSTILE_SECRET_KEY: "test-secret", RESEND_API_URL: m + "/emails", TURNSTILE_VERIFY_URL: m + "/siteverify", ...(LIVE ? {} : { SEND_ACK: "1" }) }).flatMap(([k, v]) => ["--binding", `${k}=${v}`])], { env: { ...process.env, NO_PROXY: "127.0.0.1,localhost", WRANGLER_SEND_METRICS: "false" }, detached: true });
for (const s of [w.stdout, w.stderr]) s.on("data", (d) => { log += d; });
const row = (what, ok, got) => { n++; if (!ok) bad++; console.log(`${ok ? "  ok   " : "  FAIL "}${what}${got ? "  →  " + got : ""}`); };
const IN = { name: "Sam Tester", company: "Test & Co", email: "sam@tester.example", phone: "01234 567890", interest: ["Website", "Automation"], message: "We make <valves>.\nThe site is from 2012.", website: "", turnstile: "ok:enquiry" };
async function post(path, body) { mails = []; const r = await fetch(base + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); return { s: r.status, j: await r.json(), mails }; }
const BODY = "Thanks for getting in touch.. your message has landed with me and I'll come back to you the same working day.\n\nIf you've got a drawing, your current site or anything else that would help, just reply to this email and add it.\n\nThanks, Nathan\n34 Automation";
const words = (html) => html.replace(/<\/p>\s*<p>/g, "\n\n").replace(/<br>/g, "\n").replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").trim(); // the HTML version, read as text
try {
  for (let i = 0; ; i++) { try { if ((await fetch(base + "/api/config")).ok) break; } catch {} if (i > 120) throw new Error("wrangler did not start\n" + log); await new Promise((r) => setTimeout(r, 500)); }
  if (LIVE) { const l = await post("/api/enquiry", IN); row("live setting: one email, to 34 only", l.s === 200 && l.j.ok && l.mails.length === 1 && l.mails[0].to.join() === "nathan@34automation.co.uk", `${l.s}, ${l.mails.length} email(s)`); }
  else {
  let r = await post("/api/enquiry", IN), [to34, ack] = r.mails;
  row("a normal enquiry is sent, with its acknowledgement", r.s === 200 && r.j.ok && r.mails.length === 2, `${r.s}, ${r.mails.length} emails`);
  row("34's email: right address, subject, and replies go to the visitor", to34.to.join() === "nathan@34automation.co.uk" && to34.reply_to === IN.email && to34.subject === "New enquiry: Sam Tester, Test & Co", to34.subject);
  row("34's email: every answer and the whole message, text and HTML", ["Name: Sam Tester", "Company: Test & Co", "Email: sam@tester.example", "Phone: 01234 567890", "Interested in: Website, Automation", IN.message, "Reply to this email to answer Sam directly."].every((x) => to34.text.includes(x)) && to34.html.includes("We make &lt;valves&gt;.\nThe site is from 2012."));
  row("acknowledgement: to the visitor, replies go to 34", ack.to.join() === IN.email && ack.reply_to === "nathan@34automation.co.uk" && ack.subject === "Got your message, Sam", ack.subject);
  row("acknowledgement: the agreed words and nothing else, text and HTML alike", ack.text === "Hi Sam,\n\n" + BODY && words(ack.html) === ack.text);
  for (const name of ["Siân Tester", "O'Neill", "Anne-Marie Tester", "José Tester", "Łukasz Tester", "李雷"]) { const a = (await post("/api/enquiry", { ...IN, name })).mails[1], f = name.split(" ")[0]; row(`greets by name: ${f}`, a.subject === `Got your message, ${f}` && a.text === `Hi ${f},\n\n` + BODY && words(a.html) === a.text); }
  for (const name of ["J. Tester", "Sam! Tester", "Test.Co", "Sam/Alex Tester", "<b>Sam</b>", "sam@tester.example", "01234567890", "-Sam", "A".repeat(41)]) {
    r = await post("/api/enquiry", { ...IN, name }); const a = r.mails[1];
    row(`not plainly a first name, so a plain "Hi": ${name.slice(0, 30)}`, a.subject === "Got your message" && a.text === "Hi,\n\n" + BODY && words(a.html) === a.text && r.mails[0].text.includes("Name: " + name)); // 34 still sees it as typed
  }
  r = await post("/api/enquiry", { ...IN, name: "Sam Marker1", company: "Marker2", phone: "Marker3", message: "Marker4" }); row("acknowledgement holds no other answer", !/Marker/.test(JSON.stringify(r.mails[1])) && [1, 2, 3, 4].every((k) => r.mails[0].text.includes("Marker" + k)));
  for (const [what, x] of [["no name", { name: " " }], ["no message", { message: "" }], ["email that isn't one", { email: "sam@tester" }]]) { r = await post("/api/enquiry", { ...IN, ...x }); row(`${what}: refused, nothing sent`, r.s === 400 && r.j.code === "invalid" && !r.mails.length); }
  r = await post("/api/enquiry", { ...IN, turnstile: "ok:review" }); row("another form's spam check pass: refused", r.s === 400 && r.j.code === "spam_check" && !r.mails.length);
  r = await post("/api/enquiry", { ...IN, website: "x" }); row("honeypot: says yes, sends nothing", r.s === 200 && !r.mails.length);
  resend = 500; r = await post("/api/enquiry", IN); row("Resend down: the visitor is told", r.s === 502 && r.j.code === "send_failed"); resend = 200;
  r = await post("/api/review", { business: "Test & Co", rating: 4, reviewer: "client", comment: "Good work", website: "", turnstile: "ok:review" }); row("reviews form: one email, to 34 only", r.s === 200 && r.mails.length === 1 && r.mails[0].to.join() === "nathan@34automation.co.uk" && !r.mails[0].reply_to, r.mails[0]?.subject);
  }
} catch (e) { bad++; console.error(e); }
try { process.kill(-w.pid); } catch {} mock.close(); mock.closeAllConnections();
console.log(bad ? `\n${bad} FAILED of ${n}` : `\nall ${n} checks passed`); process.exit(bad ? 1 : 0);
