// The 3D model quote form's rules, in one place. Read by the page (js/quote.js), the server (functions/api/quote.js) and the build (scripts/build.mjs),
// so the limits on the page, the browser's checks and the server's checks can't drift apart. No DOM and no Node in here: plain functions only.

const MB = 1024 * 1024;
export const LIMITS = {
  photos: 5,          // photos in one submission (at least one is needed)
  drawings: 1,        // engineering drawings in one submission (optional)
  fileBytes: 8 * MB,  // biggest single file
  totalBytes: 15 * MB // all files together. They go out as email attachments, which adds about a third; Resend takes 40 MB an email, encoded
};
export const TEXT = { product: 160, does: 400, parts: 6000, measurements: 4000, threads: 600, materials: 600, name: 120, company: 160, email: 200, phone: 40 }; // longest answer, in characters
export const REQUIRED = ["product", "does", "name", "company", "email"];
export const SHOW = ["Turn and zoom", "Dimensions", "Assembly sequence", "Parts list"]; // keep in step with the boxes in public/models/quote/index.html
export const USE = ["Website", "Social media", "Both"]; // same
export const EXT = { photos: ["jpg", "jpeg", "png"], drawing: ["pdf", "dwg", "dxf", "step", "stp"] };
export const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/; // the same rule as the enquiry form
export const HEAD = 4096; // how much of a file's start sniff() needs

export const extOf = (name) => { const m = /\.([a-z0-9]{1,5})$/i.exec(String(name || "").trim()); return m ? m[1].toLowerCase() : ""; };

// What a file really is, from its first bytes: "jpg", "png", "pdf", "dwg", "dxf", "step" or "".
export function sniff(b) {
  const is = (...x) => x.every((v, i) => b[i] === v);
  if (is(0xff, 0xd8, 0xff)) return "jpg";
  if (is(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return "png";
  let t = "";
  for (let i = is(0xef, 0xbb, 0xbf) ? 3 : 0, n = Math.min(b.length, HEAD); i < n; i++) t += String.fromCharCode(b[i]);
  if (/^\s*%PDF-\d/.test(t)) return "pdf";
  if (/^AC10\d\d/.test(t)) return "dwg";
  if (/^AutoCAD Binary DXF\r\n\x1a\x00/.test(t)) return "dxf";
  if (/^(?:\s*999\r?\n[^\n]*\n)*\s*0\r?\n\s*SECTION\r?\n/.test(t)) return "dxf"; // text DXF, after any comment lines
  if (/^\s*(?:\/\*[\s\S]*?\*\/\s*)*ISO-10303-21\s*;/.test(t)) return "step";
  return "";
}
// The real type if the name and the contents agree, or "" if the file should be refused. A JPG named .png (or the other way round) is still a photo, so it passes as what it is.
export function realType(field, name, head) {
  const ext = extOf(name), type = sniff(head);
  if (!EXT[field] || !EXT[field].includes(ext) || !type) return "";
  if (field === "photos") return type === "jpg" || type === "png" ? type : "";
  return type === (ext === "stp" ? "step" : ext) ? type : "";
}
// Wording that isn't final: the first sign of it, or "". Signs: a [square bracket] of any kind, or placeholder, TBC, TBD, TBA, TODO, XXX, "to be confirmed", "draft wording".
// The build's production gate runs this over the form's wording and the privacy notice. It can't catch everything: someone still reads the final words.
export const unfinished = (s) => (/\[[^\]]{0,60}\]?|\]|\b(?:placeholders?|tbc|tbd|tba|todo|x{3,}|to\s+be\s+confirmed|draft\s+wording)\b/i.exec(String(s || "")) || [""])[0];
export const unwritten = (s) => !String(s || "").trim() || !!unfinished(s); // the same, or empty
