// The 3D model quote form at /models/quote/. Keeps the visitor's photos and drawing in a list they can see and take things off, checks everything before it goes
// (the same rules as the server: js/quote-rules.js), then sends it in one go to /api/quote on this same domain. Nothing leaves the page until the button is pressed.
// On wide screens the live valve from /models/ sits beside the heading; phones skip it, and its download.
const V = new URL(import.meta.url).search; // the build's ?v=, passed on so this file and the rules are always the same age
const { LIMITS, TEXT, REQUIRED, EXT, EMAIL, HEAD, extOf, realType } = await import("./quote-rules.js" + V);

const $ = (id) => document.getElementById(id), form = $("q"), btn = $("qBtn"), msg = $("qMsg"), sum = $("qSum"), bar = $("qBar");
const MAIL = document.querySelector('#qOff a[href^="mailto:"]').textContent;
const MB = 1048576, inMB = (n) => (n / MB).toFixed(1).replace(/\.0$/, "") + " MB", size = (n) => (n < MB ? Math.max(1, Math.round(n / 1024)) + " KB" : inMB(n));
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

/* ---------- messages ---------- */
const LABEL = { product: "product name", does: "line on what it does", parts: "parts list", measurements: "key measurements", threads: "thread sizes", materials: "materials and finish", name: "name", company: "company name", email: "email address", phone: "phone number" };
const tell = (t) => { $("qLive").textContent = t; }; // for screen readers: what just happened to the file list
const say = (t, err) => { msg.textContent = t; msg.className = "q-msg" + (err ? " err" : ""); };
function fault(field, text) { // "" clears it
  const box = form.querySelector(`[data-f="${field}"]`), input = $("q-" + field), e = $(`q-${field}-e`), hint = $(`q-${field}-h`);
  box.classList.toggle("bad", !!text); e.textContent = text; e.hidden = !text;
  if (text) input.setAttribute("aria-invalid", "true"); else input.removeAttribute("aria-invalid");
  const by = [hint && hint.id, text && e.id].filter(Boolean).join(" ");
  if (by) input.setAttribute("aria-describedby", by); else input.removeAttribute("aria-describedby");
  const li = sum.hidden ? null : sum.querySelector(`li[data-for="${field}"]`); // tick it off the list at the top too, in place, so nothing jumps
  if (li) { li.classList.toggle("ok", !text); const left = sum.querySelectorAll("li:not(.ok)").length; $("qSumT").textContent = things(left); sum.classList.toggle("ok", !left); }
}
const things = (n) => (n ? (n === 1 ? "One thing" : n + " things") + " to fix" : "All fixed");
function summary(list) { // [[field, text], ...]
  sum.replaceChildren();
  if (!list.length) { sum.hidden = true; return; }
  const h = el("h2", "h3", things(list.length)), ul = el("ul");
  h.id = "qSumT"; sum.classList.remove("ok");
  for (const [f, t] of list) {
    const li = el("li"), a = el("a", "", t);
    li.dataset.for = f; a.href = "#q-" + f;
    a.addEventListener("click", (e) => { e.preventDefault(); $("q-" + f).focus(); });
    li.append(a); ul.append(li);
  }
  sum.append(h, ul); sum.hidden = false;
  sum.scrollIntoView({ block: "start", behavior: "instant" }); sum.focus({ preventScroll: true });
}

/* ---------- files ---------- */
const held = { photos: [], drawing: [] }, most = { photos: LIMITS.photos, drawing: LIMITS.drawings };
const KIND = { photos: "JPG or PNG", drawing: "PDF, DWG, DXF or STEP" };
const total = () => [...held.photos, ...held.drawing].reduce((n, f) => n + f.size, 0);
const overTotal = () => `Your files come to ${inMB(total())}. The most we can take in one go is ${inMB(LIMITS.totalBytes)}, so remove one or use smaller versions.`;
async function refuse(field, f) { // why this file can't go, or ""
  const wrong = `“${f.name}” isn’t a ${KIND[field]} file we can open.`;
  if (!EXT[field].includes(extOf(f.name))) return `“${f.name}” isn’t a ${KIND[field]} file.`;
  if (!f.size) return `“${f.name}” is empty.`;
  if (f.size > LIMITS.fileBytes) return `“${f.name}” is ${inMB(f.size)}. The most we can take for one file is ${inMB(LIMITS.fileBytes)}.`;
  try { return realType(field, f.name, new Uint8Array(await f.slice(0, HEAD).arrayBuffer())) ? "" : wrong; } catch { return `“${f.name}” couldn’t be read. Try adding it again.`; }
}
async function add(field, files) {
  const no = [];
  let room = true;
  for (const f of files) {
    if (held[field].some((h) => h.name === f.name && h.size === f.size && h.lastModified === f.lastModified)) continue; // already on the list
    const why = await refuse(field, f);
    if (why) { no.push(why); continue; }
    if (field === "drawing") { held.drawing = [f]; continue; } // a second drawing takes the first one's place
    if (held[field].length >= most[field]) { room = false; continue; }
    held[field].push(f);
  }
  if (!room) no.push(`You can add up to ${most[field]} photos. The extra ones were left out.`);
  fault(field, no.join(" "));
  paint(field);
  tell(`${held[field].length ? held[field].length + " " + (field === "photos" ? (held.photos.length === 1 ? "photo" : "photos") : "drawing") + " added" : "No files added"}, ${inMB(total())} of ${inMB(LIMITS.totalBytes)} used.${no.length ? " " + no.join(" ") : ""}`);
}
function sync(field) { // give the real input the same files, so the browser and a screen reader agree with the list
  try { const dt = new DataTransfer(); held[field].forEach((f) => dt.items.add(f)); $("q-" + field).files = dt.files; } catch { $("q-" + field).value = ""; }
}
const thumbs = new WeakMap();
async function thumb(f, box) { // drawn on a canvas from the file itself, so no blob: address has to be allowed in the site's security policy
  try {
    if (!thumbs.has(f)) { const b = await createImageBitmap(f), k = 144 / Math.min(b.width, b.height), c = el("canvas"); c.width = Math.round(b.width * k); c.height = Math.round(b.height * k); c.getContext("2d").drawImage(b, 0, 0, c.width, c.height); b.close(); thumbs.set(f, c); }
    box.replaceChildren(thumbs.get(f));
  } catch { /* keeps the letters */ }
}
function paint(field) {
  const ul = $(`q-${field}-l`);
  ul.replaceChildren(...held[field].map((f) => {
    const li = el("li"), th = el("span", "q-th", extOf(f.name)), nm = el("div", "q-nm"), rm = el("button", "q-rm", "Remove");
    th.setAttribute("aria-hidden", "true"); if (field === "photos") thumb(f, th);
    const b = el("b", "", f.name); b.title = f.name; nm.append(b, el("span", "", size(f.size)));
    rm.type = "button"; rm.setAttribute("aria-label", "Remove " + f.name);
    rm.addEventListener("click", () => {
      const i = held[field].indexOf(f); held[field].splice(i, 1); fault(field, ""); paint(field);
      const next = ul.querySelectorAll(".q-rm"); (next[Math.min(i, next.length - 1)] || $("q-" + field)).focus(); // never drop the keyboard user at the top of the page
      tell(`Removed ${f.name}. ${inMB(total())} of ${inMB(LIMITS.totalBytes)} used.`);
    });
    li.append(th, nm, rm); return li;
  }));
  sync(field);
  const t = total(), over = t > LIMITS.totalBytes;
  $("qTotal").classList.toggle("bad", over); $("qTotalT").textContent = over ? overTotal() : `${inMB(t)} of ${inMB(LIMITS.totalBytes)} used`;
  $("qTotalB").style.transform = `scaleX(${Math.min(1, t / LIMITS.totalBytes)})`;
}
for (const field of ["photos", "drawing"]) {
  const input = $("q-" + field), box = input.parentNode;
  input.addEventListener("change", () => { const got = [...input.files]; if (got.length) add(field, got); else sync(field); }); // backing out of the file window can empty the input: put the list back
  for (const t of ["dragenter", "dragover"]) box.addEventListener(t, () => box.classList.add("over"));
  for (const t of ["dragleave", "drop"]) box.addEventListener(t, () => box.classList.remove("over"));
  if (input.files.length) add(field, [...input.files]); // the browser kept them over a reload
}
for (const t of ["dragover", "drop"]) addEventListener(t, (e) => { if (!e.target.closest || !e.target.closest(".q-drop")) e.preventDefault(); }); // a near miss shouldn't swap the page for the photo

/* ---------- checks ---------- */
const val = (k) => form.elements[k].value.replace(/\r\n?/g, "\n").trim();
function textFault(k) {
  const v = val(k);
  if (!v && REQUIRED.includes(k)) return `Add ${k === "does" ? "a line on what it does" : (k === "product" ? "the " : "your ") + LABEL[k]}.`;
  if (v.length > TEXT[k]) return `Your ${LABEL[k]} can be up to ${TEXT[k].toLocaleString("en-GB")} characters. This is ${v.length.toLocaleString("en-GB")}.`;
  if (k === "email" && !EMAIL.test(v)) return "That email address doesn’t look right.";
  return "";
}
const ORDER = ["product", "does", "photos", "drawing", "parts", "measurements", "threads", "materials", "name", "company", "email", "phone"]; // as they come on the page
function check() {
  const out = [];
  for (const k of ORDER) {
    let t = "";
    if (k in TEXT) t = textFault(k);
    else if (k === "photos" && !held.photos.length) t = "Add at least one photo.";
    else if (k === "photos" && total() > LIMITS.totalBytes) t = overTotal();
    fault(k, t);
    if (t) out.push([k, t]);
  }
  return out;
}
form.addEventListener("input", (e) => { const k = e.target.name; if (k in TEXT && e.target.getAttribute("aria-invalid")) fault(k, textFault(k)); }); // a marked field clears itself as soon as it's right

/* ---------- spam check: Cloudflare Turnstile, as on the home page. Loaded when the visitor first touches the form ---------- */
const ts = { on: false, need: false, id: null, err: false, ask: false, t0: 0 };
function tsLoad() {
  if (ts.on) return; ts.on = true; ts.need = true; ts.t0 = Date.now();
  fetch("/api/config").then((r) => (r.ok ? r.json() : null)).then((c) => {
    if (!c || !c.turnstileSiteKey) { ts.need = false; return; } // no key set up (local preview): skip
    const draw = () => {
      ts.id = turnstile.render($("qTs"), { sitekey: c.turnstileSiteKey, action: "quote", size: "flexible", appearance: "interaction-only",
        theme: getComputedStyle(document.documentElement).colorScheme === "light" ? "light" : "dark", "error-callback": () => { ts.err = true; }, "before-interactive-callback": () => { ts.ask = true; }, "after-interactive-callback": () => { ts.ask = false; } });
    };
    if (window.turnstile) return draw();
    window.onTsReady = draw;
    const s = el("script"); s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit&onload=onTsReady"; s.async = true; s.onerror = () => { ts.err = true; }; document.head.append(s);
  }).catch(() => { ts.err = true; });
}
const token = () => { try { return ts.id !== null && window.turnstile ? turnstile.getResponse(ts.id) || "" : ""; } catch { return ""; } };
async function tokenSoon() { // a token, "" if none is needed, "ask" if Cloudflare wants the visitor to tick its box, or null if the check can't run here
  tsLoad(); ts.t0 = Math.max(ts.t0, Date.now() - 1000);
  for (;;) {
    if (!ts.need) return "";
    const t = token(); if (t) return t;
    if (ts.ask) return "ask";
    if (ts.err || Date.now() - ts.t0 > 15000) return null;
    await new Promise((r) => setTimeout(r, 200));
  }
}
form.addEventListener("focusin", tsLoad, { once: true });
form.addEventListener("pointerdown", tsLoad, { once: true });

/* ---------- send ---------- */
function byEmail(lead, tail = " What you’ve typed is still here to copy.") {
  const a = el("a", "", MAIL);
  a.href = `mailto:${MAIL}?subject=${encodeURIComponent("3D product model quote: " + val("product").slice(0, 80))}`;
  msg.className = "q-msg err"; msg.replaceChildren(lead + " or email ", a, " with your details and photos attached." + tail);
}
function post(body) { // XMLHttpRequest, because fetch can't report upload progress
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest(); x.open("POST", "/api/quote"); x.timeout = 300000;
    x.upload.onprogress = (e) => { if (e.lengthComputable) bar.firstChild.style.transform = `scaleX(${e.loaded / e.total})`; };
    x.onload = () => { let j = {}; try { j = JSON.parse(x.responseText) || {}; } catch { /* not ours */ } if (x.status === 200 && j.ok) ok(); else no({ status: x.status, ...j }); };
    x.onerror = x.ontimeout = () => no({ status: 0 });
    x.send(body);
  });
}
let busy = false;
form.addEventListener("submit", async (e) => {
  e.preventDefault(); if (busy) return;
  const bad = check(); summary(bad);
  if (bad.length) { say(""); return; }
  busy = true; btn.disabled = true; say("Checking…");
  const free = () => { busy = false; btn.disabled = false; bar.hidden = true; };
  const t = await tokenSoon();
  if (t === null) { free(); byEmail("The spam check can’t load on this connection. Copy what you’ve typed before you reload the page,", ""); btn.focus(); return; }
  if (t === "ask") { free(); say("Complete the spam check above, then press Get my quote again.", true); btn.focus(); return; }
  const body = new FormData();
  for (const k of Object.keys(TEXT)) body.append(k, val(k));
  for (const i of form.querySelectorAll("input:checked")) body.append(i.name, i.value);
  body.append("website", form.elements.website.value); body.append("turnstile", t);
  for (const f of held.photos) body.append("photos", f, f.name);
  for (const f of held.drawing) body.append("drawing", f, f.name);
  bar.firstChild.style.transform = "scaleX(0)"; bar.hidden = false; say("Sending your files…");
  try {
    await post(body);
    const d = el("div", "q-done"), p = el("p"), b = el("b", "", val("email"));
    d.tabIndex = -1; d.setAttribute("role", "status");
    p.append("Your details and files are with us. A quote will follow by email to ", b, ".");
    d.append(el("h2", "h2", `Got it, ${val("name").split(/\s+/)[0]}.`), p);
    form.replaceWith(d); d.scrollIntoView({ block: "start", behavior: "instant" }); d.focus({ preventScroll: true });
  } catch (err) {
    free(); btn.focus();
    try { if (ts.id !== null) turnstile.reset(ts.id); } catch { /* nothing to reset */ } // a token works once
    const f = err.field, name = f && err.file && held[f] && held[f][err.file - 1] ? `“${held[f][err.file - 1].name}”` : "One of your files";
    const told = {
      invalid: f in TEXT ? textFault(f) || "Check this and send it again." : "Add at least one photo.", too_long: f in TEXT && "That’s too long. Trim it and send it again.",
      file_type: `${name} isn’t a file type we can take.`, file_empty: `${name} is empty.`, file_too_large: `${name} is over ${inMB(LIMITS.fileBytes)}.`, files_too_large: overTotal(), too_large: overTotal(), too_many_files: `You can add up to ${most[f]} here.`,
    }[err.code];
    const where = f && $("q-" + f) ? f : "photos";
    if (told) { fault(where, told); say(""); summary([[where, told]]); return; }
    if (err.code) console.warn("quote", err.code); // for us, not for the visitor
    byEmail(err.code === "not_configured" || err.code === "off" ? "The form can’t take requests right now. Try again later," : "That didn’t send. Please try again in a minute,");
  }
});

/* ---------- the live valve, wide screens only ---------- */
const wide = matchMedia("(min-width:1000px)"), demo = document.querySelector(".q-demo");
let shown = false;
async function show() {
  if (shown || !wide.matches) return; shown = true;
  try { await import("./models.js" + V); if (!demo.classList.contains("off")) demo.querySelector(".m-dim").click(); } catch { demo.classList.add("off"); } // opens with its sizes on
}
wide.addEventListener("change", show); show();
