// QA only (not shipped). Sends the quote form's server every case that matters and checks what comes back and what would have been emailed, byte for byte.
// Usage: node scripts/build.mjs && node scripts/qa/quote-api.mjs   (exits 1 if anything is wrong)
import { rig, png, bulk, HEADS } from "./quote-rig.mjs";
const MB = 1024 * 1024; let { base, mock, stop } = await rig();
const WORDS = { product: "Test valve", does: "Opens & <closes>", parts: "Body, 1, 316L\nBall, 1, 316L", measurements: "Bore 50 mm", threads: "M8", materials: "316L, bead blasted", use: "Both", name: "Sam Tester", company: "Test & Co", email: "sam@tester.example", phone: "01234 567890", turnstile: "ok:quote", website: "" };
const jpg = (n = 2000) => bulk(HEADS.jpg, n);
let bad = 0, rows = 0;
const row = (what, ok, got) => { rows++; if (!ok) bad++; console.log(`${ok ? "  ok   " : "  FAIL "}${what}${got ? "  →  " + got : ""}`); };
async function post(words = {}, files = [["photos", "a.jpg", jpg()]], show = ["Dimensions", "Parts list", "Made up"]) {
  const f = new FormData(); for (const [k, v] of Object.entries({ ...WORDS, ...words })) if (v !== null) f.append(k, v);
  show.forEach((s) => f.append("show", s)); files.forEach(([k, n, b]) => f.append(k, new File([b], n)));
  const before = mock.mails.length, seen = mock.verified.length, t = Date.now(), r = await fetch(base + "/api/quote", { method: "POST", body: f });
  return { s: r.status, j: await r.json(), mails: mock.mails.slice(before), checks: mock.verified.length - seen, ms: Date.now() - t };
}
async function refused(what, words, files, status, code, field, spam = 0) {
  const r = await post(words, files); row(what, r.s === status && r.j.code === code && (field === undefined || r.j.field === field) && !r.mails.length && r.checks === spam, `${r.s} ${JSON.stringify(r.j)}, ${r.mails.length} emails`);
}
try {
  // a full, valid request: six files, every field
  const sentFiles = [["photos", "../../Main valve (1).JPG", jpg(3 * MB + 1)], ["photos", "Side.png", png()], ["photos", "invoice.exe.jpeg", jpg(50001)], ["photos", "Ångström ü.png", png(64, 64)], ["photos", "really-a-png.jpg", png(40, 40)], ["drawing", "34A-0100.stp", bulk(HEADS.step, 2 * MB + 2)]];
  let r = await post({}, sentFiles); const [m] = r.mails;
  row("valid request with 5 photos and a drawing is accepted", r.s === 200 && r.j.ok && r.mails.length === 1, `${r.s} ${JSON.stringify(r.j)}, ${r.mails.length} email, ${r.ms} ms`);
  const got = m.attachments.map((a) => Buffer.from(a.content, "base64"));
  row("every attachment is byte for byte what was sent", got.length === 6 && got.every((b, i) => b.equals(sentFiles[i][2])), got.map((b) => b.length).join(", "));
  row("file names are safe and end in the real type", m.attachments.map((a) => a.filename).join("|") === "photo-1_Main-valve-1.jpg|photo-2_Side.png|photo-3_invoice-exe.jpg|photo-4_Angstrom-u.png|photo-5_really-a-png.png|drawing_34A-0100.step", m.attachments.map((a) => a.filename).join(", "));
  row("the email goes to 34, replies go to the visitor", m.to.join() === "nathan@34automation.co.uk" && m.reply_to === WORDS.email && m.subject === "3D model quote request: Test valve, Test & Co", m.subject);
  row("every answer is in it, HTML escaped, made-up options dropped", ["Opens & <closes>", "Ball, 1, 316L", "Bore 50 mm", "M8", "bead blasted", "Dimensions, Parts list", "Both", "01234 567890"].every((x) => m.text.includes(x)) && m.html.includes("Opens &amp; &lt;closes&gt;") && !m.text.includes("Made up"));
  row("declared length matches the body", +m.length === m.bytes, m.length + " bytes");
  row("as committed, the visitor is sent nothing", r.mails.every((x) => !x.to.includes(WORDS.email)));
  for (const [n, h] of [["a.pdf", "pdf"], ["a.dwg", "dwg"], ["a.dxf", "dxf"], ["a.step", "step"], ["A.STP", "step"]]) { r = await post({}, [["photos", "a.jpg", jpg()], ["drawing", n, bulk(HEADS[h], 9000)]]); row(`drawing ${n} is taken`, r.s === 200 && r.mails[0]?.attachments.length === 2, String(r.s)); }
  r = await post({ parts: "", measurements: "", threads: "", materials: "", use: null, phone: "" }, undefined, []); row("sections 02 and 03 and the phone number can be left blank", r.s === 200 && r.mails.length === 1, String(r.s));
  r = await post({ gallery: "yes" }); row("gallery box: a tick is reported in the email", /Gallery: Yes, ticked/.test(r.mails[0].text), /Gallery: .*/.exec(r.mails[0].text)[0]);
  // biggest allowed
  r = await post({}, [["photos", "a.jpg", jpg(8 * MB)], ["photos", "b.jpg", jpg(7 * MB)]]); row("exactly 8 MB a file and 15 MB in all is accepted, intact", r.s === 200 && Buffer.from(r.mails[0].attachments[0].content, "base64").equals(jpg(8 * MB)), `${r.s}, email ${(r.mails[0]?.bytes / MB).toFixed(1)} MB encoded, ${r.ms} ms`);
  // refusals: none may send an email, and none may use up a spam check
  for (const k of ["product", "does", "name", "company", "email"]) await refused(`no ${k}`, { [k]: " " }, undefined, 400, "invalid", k);
  await refused("email that isn't one", { email: "sam@tester" }, undefined, 400, "invalid", "email");
  await refused("no photo", {}, [], 400, "invalid", "photos");
  await refused("parts list over its limit", { parts: "x".repeat(6001) }, undefined, 400, "too_long", "parts");
  await refused("program renamed .jpg", {}, [["photos", "valve.jpg", bulk(HEADS.exe, 5000)]], 400, "file_type", "photos");
  await refused("program renamed .pdf", {}, [["photos", "a.jpg", jpg()], ["drawing", "d.pdf", bulk(HEADS.exe, 5000)]], 400, "file_type", "drawing");
  await refused("PDF renamed .dwg", {}, [["photos", "a.jpg", jpg()], ["drawing", "d.dwg", bulk(HEADS.pdf, 5000)]], 400, "file_type", "drawing");
  await refused("real JPG named .svg", {}, [["photos", "a.svg", jpg()]], 400, "file_type", "photos");
  await refused("PDF offered as a photo", {}, [["photos", "a.pdf", bulk(HEADS.pdf, 5000)]], 400, "file_type", "photos");
  await refused("empty file", {}, [["photos", "a.jpg", Buffer.alloc(0)]], 400, "file_empty", "photos");
  await refused("one byte over 8 MB", {}, [["photos", "a.jpg", jpg(8 * MB + 1)]], 413, "file_too_large", "photos");
  await refused("one byte over 15 MB in all", {}, [["photos", "a.jpg", jpg(8 * MB)], ["photos", "b.jpg", jpg(7 * MB + 1)]], 413, "files_too_large", "photos");
  await refused("far over, refused on its header", {}, [1, 2, 3].map((n) => ["photos", n + ".jpg", jpg(7 * MB)]), 413, "too_large");
  await refused("six photos", {}, [1, 2, 3, 4, 5, 6].map((n) => ["photos", n + ".jpg", jpg()]), 400, "too_many_files", "photos");
  await refused("two drawings", {}, [["photos", "a.jpg", jpg()], ["drawing", "a.pdf", bulk(HEADS.pdf, 99)], ["drawing", "b.pdf", bulk(HEADS.pdf, 99)]], 400, "too_many_files", "drawing");
  await refused("file under an unknown name", {}, [["photos", "a.jpg", jpg()], ["other", "a.jpg", jpg()]], 400, "file_type", "files");
  r = await post({ website: "http://spam.example" }); row("honeypot filled: says yes, sends nothing", r.s === 200 && r.j.ok && !r.mails.length && !r.checks, `${r.s} ${JSON.stringify(r.j)}, ${r.mails.length} emails`);
  await refused("no Turnstile token", { turnstile: "" }, undefined, 400, "spam_check");
  await refused("Turnstile says no", { turnstile: "forged" }, undefined, 400, "spam_check", undefined, 1);
  await refused("Turnstile token from the enquiry form", { turnstile: "ok:enquiry" }, undefined, 400, "spam_check", undefined, 1);
  await refused("Turnstile pass that names no form", { turnstile: "ok:" }, undefined, 400, "spam_check", undefined, 1);
  mock.resend = 422; await refused("Resend refuses", {}, undefined, 502, "send_failed", undefined, 1); mock.resend = 200;
  for (const how of ["GET", "PUT", "DELETE"]) { const x = await fetch(base + "/api/quote", { method: how }); row(how + " is refused", x.status === 405 && (await x.json()).code === "method", String(x.status)); }
  { const x = await fetch(base + "/api/quote", { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" }), j = await x.json(); row("JSON instead of a form", x.status === 415 && j.code === "bad_form", x.status + " " + j.code); }
  { const x = await fetch(base + "/api/quote", { method: "POST", headers: { "Content-Type": "multipart/form-data; boundary=x" }, body: "rubbish" }), j = await x.json(); row("broken form data", x.status === 400 && j.code === "bad_form", x.status + " " + j.code); }
  // the home page's enquiry form still works beside it
  { const n = mock.mails.length, x = await fetch(base + "/api/enquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Sam", email: WORDS.email, message: "Hello", turnstile: "ok:enquiry" }) }); row("enquiry form unchanged: sends, with its acknowledgement", x.status === 200 && mock.mails.length === n + 2, String(x.status)); }
  { const x = await fetch(base + "/api/enquiry", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: "Sam", email: WORDS.email, message: "Hello", turnstile: "ok:quote" }) }); row("a quote token doesn't work on the enquiry form", x.status === 400, String(x.status)); }
  await new Promise((r) => setTimeout(r, 500));
  const leak = ["Sam", "tester.example", "Test valve", "valve.jpg", "secret.example", "316L"].filter((x) => mock.log.includes(x));
  row("nothing personal in the server log", !leak.length, leak.join(", ") || (mock.log.match(/^.*(turnstile|resend) .*$/gm) || []).join(" | "));

  // the acknowledgement, switched on for this part only. It goes to whatever address was typed, so nothing typed may come out in it but a plain first name
  stop(); ({ base, mock, stop } = await rig({ port: 8794, mockPort: 8796, quote: { acknowledge: true } }));
  r = await post({}, sentFiles); const ack = r.mails[1];
  row("acknowledgement on: to the visitor, no files, no timescale, signed", r.mails.length === 2 && ack.to.join() === WORDS.email && !ack.attachments && /^Hi Sam,\n/.test(ack.text) && /a quote will follow/.test(ack.text) && !/day|hour|week/i.test(ack.text) && /Thanks, Nathan\n34 Automation$/.test(ack.text));
  const plain = async (name) => { const a = (await post({ name })).mails[1]; return [a.text.split("\n")[0], /<p>(.*?)<\/p>/.exec(a.html)[1].replace("&#39;", "'")]; };
  for (const n of ["Siân", "O'Neill", "Anne-Marie", "José", "Łukasz", "李雷"]) row(`greeting uses a real name: ${n}`, (await plain(n + " Tester")).every((x) => x === `Hi ${n},`));
  const BAD = ["www.evil.example/claim?id=1", "https://evil.example", "evil.example", "evil。example", "evil[.]example", "<a href=//evil.example>", "x@evil.example", "07000000000", "Sam!", "J.", "-Sam", "A".repeat(41), "\u202emas", "Sam\u200b.evil"];
  for (const n of BAD) { const g = await plain(n + " Tester"); row(`greeting falls back to plain "Hi": ${JSON.stringify(n).slice(0, 34)}`, g.every((x) => x === "Hi,"), g[0]); }
  { const url = "https://evil.example/claim", x = Object.fromEntries(Object.keys(WORDS).filter((k) => !["email", "turnstile", "website", "use", "phone"].includes(k)).map((k) => [k, url])), a = (await post({ ...x, phone: "evil.example" }, [["photos", "evil.example.jpg", jpg()]])).mails[1];
    row("a link in every box (product, company and the rest, and a file name) never reaches the visitor's email", !/evil|claim/i.test(JSON.stringify(a)) && a.subject === "Got your 3D model details"); }
} catch (e) { bad++; console.error(e, mock.log.slice(-1500)); }
stop(); console.log(bad ? `\n${bad} FAILED of ${rows}` : `\nall ${rows} checks passed`); process.exit(bad ? 1 : 0);
