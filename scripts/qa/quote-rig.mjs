// QA only (not shipped). Runs the built site with its real functions in Cloudflare's own local runtime (wrangler), with stand-ins on this machine for Turnstile's check and for Resend,
// so the quote and enquiry forms can be sent for real without an email leaving the building. Used by quote-api.mjs and quote-page.mjs. Build first: node scripts/build.mjs
import http from "node:http";
import { spawn } from "node:child_process";
import { cpSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { deflateSync } from "node:zlib";

// quote: changes to site.config.json > quote for this run only, made in a temporary copy
export async function rig({ port = 8791, mockPort = 8798, dir = "dist", quote } = {}) {
  let cwd = process.cwd();
  if (quote) {
    const from = cwd; cwd = mkdtempSync(join(tmpdir(), "quote-rig-")); mkdirSync(join(cwd, "public/js"), { recursive: true });
    for (const p of ["functions", "public/js/quote-rules.js", "wrangler.toml", "package.json", dir]) cpSync(join(from, p), join(cwd, p), { recursive: true });
    symlinkSync(resolve(from, "node_modules"), join(cwd, "node_modules"));
    const c = JSON.parse(readFileSync(join(from, "site.config.json"), "utf8")); Object.assign(c.quote, quote); writeFileSync(join(cwd, "site.config.json"), JSON.stringify(c));
  }
  const mock = { mails: [], verified: [], resend: 200, log: "" };
  const srv = http.createServer((req, res) => {
    const c = []; req.on("data", (x) => c.push(x)).on("end", () => {
      const raw = Buffer.concat(c), out = (s, b) => { res.writeHead(s, { "Content-Type": "application/json" }); res.end(JSON.stringify(b)); };
      if (req.url === "/siteverify") { // the token says what Turnstile should answer: "ok:quote", "ok:enquiry", anything else fails
        const t = /name="response"\r\n\r\n([^\r]*)/.exec(raw.toString("latin1"))?.[1] || ""; mock.verified.push(t);
        return t.startsWith("ok:") ? out(200, { success: true, action: t.slice(3) }) : out(200, { success: false, "error-codes": ["invalid-input-response"] });
      }
      if (mock.resend !== 200) return out(mock.resend, { statusCode: mock.resend, name: "validation_error", message: "Invalid address: someone@secret.example" });
      mock.mails.push({ bytes: raw.length, length: req.headers["content-length"], ...JSON.parse(raw.toString("utf8")) }); out(200, { id: "test" });
    });
  });
  await new Promise((r) => srv.listen(mockPort, "127.0.0.1", r));
  const m = `http://127.0.0.1:${mockPort}`, env = { ...process.env, NO_PROXY: "127.0.0.1,localhost", WRANGLER_SEND_METRICS: "false" };
  const w = spawn("npx", ["wrangler", "pages", "dev", dir, "--port", String(port), "--ip", "127.0.0.1", ...Object.entries({ RESEND_API_KEY: "test-key", TURNSTILE_SECRET_KEY: "test-secret", RESEND_API_URL: m + "/emails", TURNSTILE_VERIFY_URL: m + "/siteverify" }).flatMap(([k, v]) => ["--binding", `${k}=${v}`])], { env, cwd, detached: true });
  for (const s of [w.stdout, w.stderr]) s.on("data", (d) => { mock.log += d; });
  const base = `http://127.0.0.1:${port}`;
  for (let i = 0; ; i++) { try { if ((await fetch(base + "/api/config")).ok) break; } catch {} if (i > 120) throw new Error("wrangler did not start\n" + mock.log); await new Promise((r) => setTimeout(r, 500)); }
  return { base, mock, stop: () => { try { process.kill(-w.pid); } catch {} srv.close(); srv.closeAllConnections(); if (quote) rmSync(cwd, { recursive: true, force: true }); } };
}

// files to send. Everything is made here, nothing is a client's
const crcT = Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = (b) => { let c = ~0; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return ~c >>> 0; };
export function png(w = 320, h = 240, rgb = [150, 156, 164]) { // a real picture: a plain plate with a round hole in it
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const hole = Math.hypot(x - w / 2, y - h / 2) < h / 4; for (let k = 0; k < 3; k++) raw[y * (w * 3 + 1) + 1 + x * 3 + k] = hole ? 20 : rgb[k]; }
  const chunk = (t, d) => { const b = Buffer.concat([Buffer.from(t), d]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(d.length); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
export function bulk(head, n) { // n bytes that start like a real file and then use every byte value, so a byte changed on the way would show
  const b = Buffer.alloc(n); let x = 34; for (let i = 0; i < n; i++) { x = (x * 1103515245 + 12345) & 0x7fffffff; b[i] = x >> 16; }
  Buffer.from(head, "latin1").copy(b); return b;
}
export const HEADS = { jpg: "\xff\xd8\xff\xe0\x00\x10JFIF\x00", pdf: "%PDF-1.7\n", dwg: "AC1032\x00\x00", dxf: "  0\r\nSECTION\r\n  2\r\nHEADER\r\n", step: "ISO-10303-21;\nHEADER;\n", exe: "MZ\x90\x00\x03" };
