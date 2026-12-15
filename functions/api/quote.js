// POST /api/quote: the 3D product model quote form at /models/quote/ (multipart/form-data, with files).
// Checks every field and file, runs the spam test (Cloudflare Turnstile, action "quote"), then emails the lot to 34 with the files attached (reply-to = the visitor)
// and, if site.config.json > quote.acknowledge is true (off until it's approved), sends the visitor a short acknowledgement without files. Nothing is stored here: the files only pass through on their way into that one email.
// Nothing a visitor sends (words, names, addresses, file names or contents) is ever written to the log.
//
// Limits, accepted types and field lengths: public/js/quote-rules.js, shared with the page. On/off switch: site.config.json > quote.enabled.
// Environment: the same settings as /api/enquiry (Cloudflare Pages > Settings > Variables and secrets), nothing new:
//   RESEND_API_KEY / RESEND_KEY  secret   Resend API key (RESEND_KEY wins, as in enquiry.js)
//   TURNSTILE_SECRET_KEY         secret   Turnstile secret key
//   ENQUIRY_TO, ENQUIRY_FROM     text     where requests land, and the sender
//   SEND_ACK                     text     "0" switches off every form's acknowledgement, this one's included
//   ALLOW_NO_TURNSTILE           text     "1" only for local testing
//   RESEND_API_URL, TURNSTILE_VERIFY_URL  local testing only (stand-ins), never set in Cloudflare
import site from "../../site.config.json";
import { LIMITS, TEXT, REQUIRED, SHOW, USE, EMAIL, HEAD, realType, unwritten } from "../../public/js/quote-rules.js";

const MAX_BODY = LIMITS.totalBytes + 256 * 1024; // the files, plus room for the words and the form's own packaging
const MIME = { jpg: "image/jpeg", png: "image/png", pdf: "application/pdf", dwg: "application/acad", dxf: "application/dxf", step: "model/step" };
const json = (body, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json", "Cache-Control": "no-store" } });
const bad = (code, field, extra) => json({ ok: false, code, field, ...extra }, 400);
const clean = (v) => v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, "").trim();
const esc = (s) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const oneLine = (s) => s.replace(/\s+/g, " ");
const local = (u) => typeof u === "string" && /^http:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(u); // test stand-ins only ever point at this machine
const size = (n) => (n < 1024 * 1024 ? Math.max(1, Math.round(n / 1024)) + " KB" : (n / 1024 / 1024).toFixed(1) + " MB");

export async function onRequestPost({ request, env: rawEnv }) {
  if (!site.quote || site.quote.enabled !== true) return json({ ok: false, code: "off" }, 404);
  // trim pasted settings: a stray space or newline in a dashboard secret breaks verification
  const env = Object.fromEntries(Object.entries(rawEnv || {}).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]));
  if (env.RESEND_KEY) env.RESEND_API_KEY = env.RESEND_KEY;
  const missing = ["RESEND_API_KEY", "ENQUIRY_TO", "ENQUIRY_FROM"].filter((k) => !env[k]);
  if (!env.TURNSTILE_SECRET_KEY && env.ALLOW_NO_TURNSTILE !== "1") missing.push("TURNSTILE_SECRET_KEY");
  if (missing.length) return json({ ok: false, code: "not_configured", missing }, 500); // names only, never values

  // size first, from the header, so an oversized body is refused before any of it is read. Browsers always send the length
  const len = Number(request.headers.get("Content-Length"));
  if (!Number.isInteger(len) || len <= 0) return json({ ok: false, code: "length_required" }, 411);
  if (len > MAX_BODY) return json({ ok: false, code: "too_large" }, 413);
  if (!/^multipart\/form-data\s*;/i.test(request.headers.get("Content-Type") || "")) return json({ ok: false, code: "bad_form" }, 415);
  let d;
  try { d = await request.formData(); } catch { return json({ ok: false, code: "bad_form" }, 400); }
  const word = (k) => { const v = d.get(k); return typeof v === "string" ? clean(v) : ""; };

  // honeypot: bots fill the hidden "website" field. Pretend it worked, send nothing.
  if (word("website")) return json({ ok: true });

  const f = {};
  for (const [k, max] of Object.entries(TEXT)) {
    f[k] = word(k);
    if (["product", "name", "company", "phone"].includes(k)) f[k] = oneLine(f[k]);
    if (f[k].length > max) return bad("too_long", k);
    if (!f[k] && REQUIRED.includes(k)) return bad("invalid", k);
  }
  if (!EMAIL.test(f.email)) return bad("invalid", "email");
  f.show = SHOW.filter((s) => d.getAll("show").includes(s));
  f.use = USE.includes(word("use")) ? word("use") : "";

  // files: right field, right number, right size, then the contents have to match the name
  const files = [];
  let total = 0;
  for (const [k, v] of d.entries()) {
    if (typeof v === "string") continue;
    if (!v.size && !v.name) continue; // an empty file box, as a browser sends it
    if (k !== "photos" && k !== "drawing") return bad("file_type", "files");
    files.push({ field: k, file: v });
    total += v.size;
  }
  for (const [field, max, least] of [["photos", LIMITS.photos, 1], ["drawing", LIMITS.drawings, 0]]) {
    const n = files.filter((x) => x.field === field).length;
    if (n < least) return bad("invalid", field);
    if (n > max) return bad("too_many_files", field, { max });
  }
  const at = { photos: 0, drawing: 0 };
  for (const x of files) {
    x.n = ++at[x.field]; // which one it was, so the page can point at it without us repeating its name
    if (x.file.size > LIMITS.fileBytes) return json({ ok: false, code: "file_too_large", field: x.field, file: x.n }, 413);
    if (!x.file.size) return bad("file_empty", x.field, { file: x.n });
    x.type = realType(x.field, x.file.name, new Uint8Array(await x.file.slice(0, HEAD).arrayBuffer()));
    if (!x.type) return bad("file_type", x.field, { file: x.n });
    x.name = safeName(x);
  }
  if (total > LIMITS.totalBytes) return json({ ok: false, code: "files_too_large", field: "photos" }, 413);

  if (env.TURNSTILE_SECRET_KEY) {
    const token = word("turnstile").slice(0, 2048);
    if (!token) return json({ ok: false, code: "spam_check" }, 400);
    const form = new FormData();
    form.append("secret", env.TURNSTILE_SECRET_KEY);
    form.append("response", token);
    const ip = request.headers.get("CF-Connecting-IP");
    if (ip) form.append("remoteip", ip);
    let ok = false, detail = [];
    try {
      const r = await fetch(local(env.TURNSTILE_VERIFY_URL) ? env.TURNSTILE_VERIFY_URL : "https://challenges.cloudflare.com/turnstile/v0/siteverify", { method: "POST", body: form }); // TURNSTILE_VERIFY_URL: local testing only
      const v = await r.json();
      ok = !!v.success && v.action === "quote"; // a token made for another form, or for none, doesn't count here
      detail = Array.isArray(v["error-codes"]) ? v["error-codes"] : [];
      if (v.success && !ok) detail = ["wrong_action"];
    } catch { ok = false; detail = ["siteverify_unreachable"]; }
    if (!ok) { console.error("turnstile", detail.join(",")); return json({ ok: false, code: "spam_check", detail }, 400); }
  }

  const first = f.name.split(" ")[0];
  const when = new Date().toLocaleString("en-GB", { timeZone: "Europe/London", dateStyle: "medium", timeStyle: "short" });
  const asked = site.quote.galleryOptIn; // "" = the box isn't on the page. The wording they ticked goes in the email, as the record of it
  const gallery = !asked ? "Not asked" : word("gallery") === "yes" ? `Yes, ticked: "${unwritten(asked) ? "placeholder wording, not valid permission" : asked}"` : "No, not ticked";
  const rows = [
    ["Name", f.name], ["Company", f.company], ["Email", f.email], ["Phone", f.phone || "—"],
    ["Model to show", f.show.join(", ") || "—"], ["Used on", f.use || "—"], ["Gallery", gallery],
    ["Files", `${files.length} attached, ${size(total)}`], ["Sent", when + " (UK)"],
  ];
  const blocks = [
    ["Product", f.product], ["What it does", f.does], ["Full parts list", f.parts], ["Key measurements", f.measurements],
    ["Thread sizes", f.threads], ["Materials and finish", f.materials], ["Attached", files.map((x) => `${x.name} (${size(x.file.size)})`).join("\n")],
  ].map(([k, v]) => [k, v || "Left blank"]);

  const sent = await send(env, {
    from: env.ENQUIRY_FROM,
    to: env.ENQUIRY_TO.split(",").map((s) => s.trim()).filter(Boolean),
    reply_to: f.email,
    subject: `3D model quote request: ${f.product.slice(0, 80)}, ${f.company}`,
    text: rows.map(([k, v]) => `${k}: ${v}`).join("\n") + "\n\n" + blocks.map(([k, v]) => `${k}:\n${v}`).join("\n\n") + `\n\nReply to this email to answer ${first} directly.`,
    html:
      `<div style="font:15px/1.55 Arial,sans-serif;color:#1a1c20">` +
      `<p style="margin:0 0 14px;font:600 12px Arial;letter-spacing:.12em;text-transform:uppercase;color:#6b7178">34automation.co.uk 3D model quote request</p>` +
      `<table style="border-collapse:collapse;margin:0 0 18px">` +
      rows.map(([k, v]) => `<tr><td style="padding:4px 18px 4px 0;color:#6b7178;white-space:nowrap;vertical-align:top">${esc(k)}</td><td style="padding:4px 0">${esc(v)}</td></tr>`).join("") +
      `</table>` +
      blocks.map(([k, v]) => `<p style="margin:0 0 4px;color:#6b7178">${esc(k)}:</p><p style="margin:0 0 16px;white-space:pre-wrap">${esc(v)}</p>`).join("") +
      `<p style="margin:0;color:#6b7178">Reply to this email to answer ${esc(first)} directly.</p></div>`,
  }, files);
  if (!sent.ok) return json({ ok: false, code: "send_failed", status: sent.status }, 502);

  if (site.quote.acknowledge === true && env.SEND_ACK !== "0") {
    // This goes to whatever address was typed in, so nothing typed in may ride along: no files, no answers, and a first name only if it is plainly one
    // (letters, with an apostrophe or hyphen, 40 at most). Anything else, a web address above all, gets a plain "Hi".
    const hello = /^\p{L}[\p{L}\p{M}'’-]{0,39}$/u.test(first) ? `Hi ${first}` : "Hi";
    const lines = ["Thanks for getting in touch.. your product details and files have landed with me, and a quote will follow.", "If there's anything to add, just reply to this email."];
    await send(env, {
      from: env.ENQUIRY_FROM,
      to: [f.email],
      reply_to: env.ENQUIRY_TO.split(",")[0].trim(),
      subject: "Got your 3D model details",
      text: `${hello},\n\n${lines.join("\n\n")}\n\nThanks, Nathan\n34 Automation`,
      html:
        `<div style="font:15px/1.6 Arial,sans-serif;color:#1a1c20;max-width:560px"><p>${esc(hello)},</p>` +
        lines.map((l) => `<p>${esc(l)}</p>`).join("") + `<p>Thanks, Nathan<br>34 Automation</p></div>`,
    }); // a failed acknowledgement doesn't fail the request: 34 already has it
  }
  return json({ ok: true });
}

export async function onRequest() {
  return json({ ok: false, code: "method" }, 405);
}

// photo-2_main-valve.jpg: plain letters, digits and dashes, no path, no second extension, and the ending that matches the contents
function safeName(x) {
  const stem = x.file.name.replace(/^.*[\\/]/, "").replace(/\.[^.]*$/, "").normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9_-]+/g, "-").replace(/-{2,}/g, "-").replace(/^[-_]+|[-_]+$/g, "").slice(0, 60);
  return `${x.field === "photos" ? "photo-" + x.n : "drawing"}${stem ? "_" + stem : ""}.${x.type}`;
}

// The message as JSON bytes. The files are encoded one at a time straight into the finished body, rather than through one big JSON.stringify, to stay light on the Worker's memory and time.
async function body(msg, files) {
  const enc = new TextEncoder(), head = JSON.stringify(msg).slice(0, -1) + (files.length ? ',"attachments":[' : "");
  const parts = [enc.encode(head)];
  files.forEach((x, i) => {
    parts.push(enc.encode(`${i ? "," : ""}{"filename":${JSON.stringify(x.name)},"content_type":"${MIME[x.type]}","content":"`), x.file, enc.encode('"}'));
  });
  parts.push(enc.encode(files.length ? "]}" : "}"));
  const out = new Uint8Array(parts.reduce((n, p) => n + (p instanceof Uint8Array ? p.length : Math.ceil(p.size / 3) * 4), 0));
  let o = 0;
  for (const p of parts) {
    if (p instanceof Uint8Array) { out.set(p, o); o += p.length; }
    else o += enc.encodeInto(base64(new Uint8Array(await p.arrayBuffer())), out.subarray(o)).written;
  }
  return out;
}
function base64(u) {
  if (typeof u.toBase64 === "function") return u.toBase64(); // built in on Cloudflare; the rest is for an older runtime
  let s = "";
  for (let i = 0; i < u.length; i += 24573) s += btoa(String.fromCharCode.apply(null, u.subarray(i, i + 24573))); // a multiple of 3, so the pieces join up
  return s;
}

async function send(env, msg, files = []) {
  try {
    const r = await fetch(local(env.RESEND_API_URL) ? env.RESEND_API_URL : "https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, "Content-Type": "application/json" },
      body: await body(msg, files),
    });
    if (!r.ok) { const e = await r.json().catch(() => ({})); console.error("resend", r.status, /^[a-z_]{1,60}$/.test(e.name) ? e.name : ""); } // Resend's error name only: its message can repeat an address
    return { ok: r.ok, status: r.status };
  } catch {
    console.error("resend", "unreachable");
    return { ok: false, status: 0 };
  }
}
