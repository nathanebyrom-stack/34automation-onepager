// Wet end: volute casing, wear ring, impeller, impeller fixings, gasket, casing cover, studs, plugs.  (Nova)
// Envelope a / h1 / h2 / feet per ISO 2858 and pump flanges per EN 1092-2 PN16 come from dims.json.
// Volute spiral, wall thicknesses, vane shape and all internals are ILLUSTRATIVE.
import { THREE, MAT, sweepGeo, latheX, ringX, prism, flangeX as flangeXraw, hexBolt, hexNut, stud, washer, circleX, keyX, rod, part } from '../lib.js';

import { toCreasedNormals } from '../vendor/jsm/utils/BufferGeometryUtils.js';
/** smooth the rim and hole walls of an extruded disc (kit prisms are flat-shaded) */
const sm = (m) => { m.geometry = toCreasedNormals(m.geometry, 0.7); return m; };
const flangeX = (...a) => sm(flangeXraw(...a));

export const sub = { id: 'wetend', name: 'Wet end', offset: [-150, 0, 0] };

// ---------- local helpers ----------
/** loft through stations; each station is a closed loop of [x,y,z] (same count). wrap = stations form a closed ring (no caps).
 *  sharp[k] = hard edge along loop vertex k. Orientation fixed afterwards by signed volume, so any winding works. */
function loftGeo(rings, { wrap = false, sharp = null } = {}) {
  const S = rings.length, n = rings[0].length; const sh = sharp || rings[0].map(() => true);
  const colIn = [], colOut = []; let cols = 0; for (let i = 0; i < n; i++) { colIn[i] = cols++; colOut[i] = sh[i] ? cols++ : colIn[i]; }
  const pos = [], idx = [];
  for (let j = 0; j < S; j++) for (let i = 0; i < n; i++) { pos.push(...rings[j][i]); if (sh[i]) pos.push(...rings[j][i]); }
  const last = wrap ? S : S - 1;
  for (let j = 0; j < last; j++) { const jn = (j + 1) % S; for (let i = 0; i < n; i++) { const k = (i + 1) % n;
    const a = j * cols + colOut[i], b = j * cols + colIn[k], c = jn * cols + colOut[i], d = jn * cols + colIn[k]; idx.push(a, b, c, b, d, c); } }
  if (!wrap) for (const [j, end] of [[0, false], [S - 1, true]]) {
    const base = pos.length / 3; let cx = 0, cy = 0, cz = 0; for (const p of rings[j]) { cx += p[0] / n; cy += p[1] / n; cz += p[2] / n; }
    pos.push(cx, cy, cz); for (const p of rings[j]) pos.push(...p);
    for (let i = 0; i < n; i++) { const k = (i + 1) % n; end ? idx.push(base, base + 1 + i, base + 1 + k) : idx.push(base, base + 1 + k, base + 1 + i); }
  }
  let vol = 0; const P = (i) => [pos[3 * i], pos[3 * i + 1], pos[3 * i + 2]];
  for (let t = 0; t < idx.length; t += 3) { const a = P(idx[t]), b = P(idx[t + 1]), c = P(idx[t + 2]);
    vol += a[0] * (b[1] * c[2] - b[2] * c[1]) - a[1] * (b[0] * c[2] - b[2] * c[0]) + a[2] * (b[0] * c[1] - b[1] * c[0]); }
  if (vol < 0) for (let t = 0; t < idx.length; t += 3) { const s = idx[t + 1]; idx[t + 1] = idx[t + 2]; idx[t + 2] = s; }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
/** disc with holes, axis +Y, from y0 to y0+t, centred on x=0,z=0 */
function flangeY(y0, t, od, id, holes, mat) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, od / 2, 0, Math.PI * 2, false);
  const hole = (cx, cy, d) => { const h = new THREE.Path(); h.absarc(cx, cy, d / 2, 0, Math.PI * 2, true); sh.holes.push(h); };
  if (id > 0) hole(0, 0, id);
  if (holes) for (let i = 0; i < holes.n; i++) { const a = (holes.phase || 0) + i * 2 * Math.PI / holes.n; hole(Math.cos(a) * holes.pcd / 2, Math.sin(a) * holes.pcd / 2, holes.d); }
  const m = prism(sh, t, mat, 0, 48); m.geometry.rotateX(-Math.PI / 2); m.geometry.translate(0, y0, 0); return sm(m);
}
/** lathe ring whose axis is turned from +X to +Y (yUp) or -Y */
function ringAlongY(y0, y1, ri, ro, mat, x = 0, z = 0) {
  const lo = Math.min(y0, y1), hi = Math.max(y0, y1); const m = ringX(lo, hi, ri, ro, mat, 0.8, 32);
  m.geometry.rotateZ(Math.PI / 2); m.position.set(x, 0, z); return m;
}
const lerp = (a, b, t) => a + (b - a) * t;
function polyAt(pts, r) { // piecewise-linear x(r) through [[r, x], ...] ascending r
  if (r <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (r <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], (r - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0]));
  return pts[pts.length - 1][1];
}

const NUT_EX = 585;   // casing nuts park just behind Lexi's exploded adaptor flange (frame adaptor ex ~ +390, wet end sub -150)

export function build(D) {
  const M = MAT(), P = [], p = D.pump, S = D.stack, FS = D.flangeS, FD = D.flangeD;
  const R2 = p.D2 / 2;                      // impeller tip radius 100
  const xF = S.impellerFrontShroudX, xB = S.impellerBackShroudX;    // -11, +11 shroud outer faces
  const b2 = S.impellerOutletB2, tSh = (xB - xF - b2) / 2;          // shroud thickness at rim (4)
  const eyeR = S.impellerEyeD / 2, hubR = S.impellerHubD / 2, boreR = S.impellerSeat.d / 2;
  const neckR = eyeR + 8;                   // impeller wear-ring landing radius (44)
  const rearX = S.casingRearFaceX;          // 38
  const spigR = S.casingSpigotD / 2, jointR = S.casingJointOD / 2, studR = S.casingStudPCD / 2;
  const boreRear = R2 + 6;                  // impeller withdrawal bore in casing rear wall (106)
  const tw = 9;                             // casting wall
  const cavF = xF - 4, cavB = xB + 2;       // volute passage side faces (-15, +13)
  const outF = cavF - tw, outB = cavB + tw; // casing outer side faces (-24, +22)

  // ================= 1. VOLUTE CASING =================
  const casing = new THREE.Group();
  const g = 0.26;                           // half-angle of discharge chamber gap at the top
  const Rv = (t) => 112 + 34 * (t - g) / (2 * Math.PI - 2 * g);     // passage outer radius grows round the spiral
  // spiral scroll: hollow C-section, open towards the impeller, growing with theta
  casing.add(new THREE.Mesh(sweepGeo(null, { t0: g, t1: 2 * Math.PI - g, seg: 132, fn: (t) => { const R = Rv(t);
    const pr = [[outF, R2 + 3]], NA = 10, xo = (outF + outB) / 2, ho = (outB - outF) / 2, xi = (cavF + cavB) / 2, hi = (cavB - cavF) / 2;
    for (let i = 0; i <= NA; i++) { const a = Math.PI * i / NA; pr.push([xo - ho * Math.cos(a), R - 8 + (tw + 8) * Math.sin(a)]); }      // rounded outer wall
    pr.push([outB, boreRear], [cavB, boreRear]);
    for (let i = 0; i <= NA; i++) { const a = Math.PI * i / NA; pr.push([xi + hi * Math.cos(a), R - 9 + 9 * Math.sin(a)]); }              // rounded passage
    pr.push([cavF, R2 + 3]); return pr; }, smooth: 40 }), M.paint));
  // discharge chamber between scroll end and cutwater: front and rear side plates with a flat top at yTop
  const yTop = 146, plate = (x0, x1, r0) => new THREE.Mesh(sweepGeo(null, { t0: -g, t1: g, seg: 14, fn: (t) => { const rt = yTop / Math.cos(t); return [[x0, r0], [x0, rt], [x1, rt], [x1, r0]]; } }), M.paint);
  casing.add(plate(outF, cavF, R2 + 3)); casing.add(plate(cavB, outB, boreRear));
  // cutwater wall: closes the chamber above the start of the scroll
  casing.add(new THREE.Mesh(sweepGeo(null, { t0: g - 0.085, t1: g, seg: 4, fn: (t) => { const rt = yTop / Math.cos(t); return [[outF + 0.3, 112], [outF + 0.3, rt], [outB - 0.3, rt], [outB - 0.3, 112]]; } }), M.paint));
  // front wall + suction nozzle (solid of revolution): bore, wear-ring seat, wall following the front shroud
  const xs = -p.a, nozR = FS.bore / 2;
  casing.add(latheX([[-46, nozR], [-38, eyeR], [-36, eyeR], [-36, neckR + 6], [-22.5, neckR + 6], [-22.5, neckR + 13], [-17.5, 76], [cavF, R2], [cavF, R2 + 7],
    [outF, R2 + 7], [outF, R2 - 2], [-27, 76], [-33, 60], [-44, 58], [-56, nozR + 10.5], [xs + 30, nozR + 10.5], [xs + 22, nozR + 13], [xs + 19, nozR + 20], [xs + 19, nozR]], M.paint, { seg: 96, smooth: 32 }));
  // suction flange EN 1092-1 PN16 DN65: body with real holes (straddling centrelines) + raised face
  casing.add(flangeX(xs + FS.raisedH, FS.t - FS.raisedH, FS.D, FS.bore, { n: FS.n, pcd: FS.K, d: FS.holeD, phase: Math.PI / FS.n }, M.paint));
  casing.add(ringX(xs, xs + FS.raisedH + 0.5, nozR, FS.raisedD / 2, M.castRaw, 0, 64));
  // rear joint flange: withdrawal bore, counterbore (spigot + confined gasket) and tapped stud circle
  const xTap = rearX - 12;                  // tapped holes 12 deep
  casing.add(latheX([[outB - 0.5, boreRear], [outB - 0.5, jointR - 3], [outB + 2.5, jointR], [xTap, jointR], [xTap, spigR], [rearX - 8, spigR], [rearX - 8, boreRear]], M.paint, { seg: 96 }));
  casing.add(flangeX(xTap - 0.3, rearX - xTap + 0.3, S.casingJointOD, S.casingSpigotD, { n: S.casingStudN, pcd: S.casingStudPCD, d: S.casingStudM + 0.3, phase: Math.PI / S.casingStudN }, M.paint));
  // discharge neck: hollow loft from the rectangular chamber to the round DN40 bore
  const yFl = p.h2 - FD.t;                  // underside of discharge flange (162)
  const lv = [ // y, superellipse exponent, outer half-x, outer half-z, centre x, inner half-x, inner half-z
    [yTop - 0.5, 7, (outB - outF) / 2, yTop * Math.tan(g), (outB + outF) / 2, (cavB - cavF) / 2, yTop * Math.tan(g) - 9],
    [yTop + 5, 5, 25, 37, -0.7, 15.5, 27], [yTop + 11, 3, 29.5, 34.5, -0.3, 18, 22.5], [yFl + 1, 2, 33, 33, 0, FD.bore / 2, FD.bore / 2]];
  const NS = 56, neckRings = [];
  for (let j = 0; j < NS; j++) { const ph = j / NS * 2 * Math.PI, c = Math.cos(ph), s = Math.sin(ph), loop = [];
    const pt = (y, n, a, b, cx) => [cx + a * Math.sign(c) * Math.abs(c) ** (2 / n), y, b * Math.sign(s) * Math.abs(s) ** (2 / n)];
    for (let k = 0; k < lv.length; k++) loop.push(pt(lv[k][0], lv[k][1], lv[k][2], lv[k][3], lv[k][4]));
    for (let k = lv.length - 1; k >= 0; k--) loop.push(pt(lv[k][0], lv[k][1], lv[k][5], lv[k][6], lv[k][4]));
    neckRings.push(loop); }
  const K = lv.length; casing.add(new THREE.Mesh(loftGeo(neckRings, { wrap: true, sharp: neckRings[0].map((_, i) => i === 0 || i === K - 1 || i === K || i === 2 * K - 1) }), M.paint));
  // discharge flange EN 1092-1 PN16 DN40 on the centreline, face at y = +h2
  casing.add(flangeY(yFl, FD.t - FD.raisedH, FD.D, FD.bore, { n: FD.n, pcd: FD.K, d: FD.holeD, phase: Math.PI / FD.n }, M.paint));
  casing.add(flangeY(p.h2 - FD.raisedH - 0.5, FD.raisedH + 0.5, FD.raisedD, FD.bore, null, M.castRaw));
  // feet (ISO 2858): pads m1 long x b wide, holes m2 x n2, dia s1, underside at y = -h1
  const padT = 14, zc = p.n2 / 2;
  for (const sgn of [1, -1]) {
    const sh = new THREE.Shape(); const hx = p.m1 / 2, hz = p.b / 2, r = 6;   // shape X = model x, shape Y = -model z (after rotateX(-90))
    sh.moveTo(-hx + r, -hz); sh.lineTo(hx - r, -hz); sh.absarc(hx - r, -hz + r, r, -Math.PI / 2, 0, false); sh.lineTo(hx, hz - r); sh.absarc(hx - r, hz - r, r, 0, Math.PI / 2, false);
    sh.lineTo(-hx + r, hz); sh.absarc(-hx + r, hz - r, r, Math.PI / 2, Math.PI, false); sh.lineTo(-hx, -hz + r); sh.absarc(-hx + r, -hz + r, r, Math.PI, 1.5 * Math.PI, false);
    for (const hxp of S.casingFootHoleX) { const h = new THREE.Path(); h.absarc(hxp, 0, p.s1 / 2, 0, Math.PI * 2, true); sh.holes.push(h); }
    const pad = prism(sh, padT, M.paint, 0, 16); pad.geometry.rotateX(-Math.PI / 2); pad.geometry.translate(0, -p.h1, sgn * zc); casing.add(pad);
    // leg: web from pad up into the scroll wall (profile in the z-y plane, extruded along x)
    const zi = zc - p.b / 2 + 1.5, zo = zc + p.b / 2 - 1.5, yPad = -p.h1 + padT - 0.5;
    const th = sgn > 0 ? Math.atan2(zi, -95) : 2 * Math.PI - Math.atan2(zi, -95); const yIn = -Math.sqrt(Math.max(1, (Rv(th) + tw * 0.5) ** 2 - zi * zi));
    const leg = new THREE.Shape(); leg.moveTo(sgn * zi, yPad); leg.lineTo(sgn * zo, yPad); leg.lineTo(sgn * zo, yPad + 12); leg.lineTo(sgn * (zi + 16), yIn + 6); leg.lineTo(sgn * zi, yIn); leg.closePath();
    const lm = prism(leg, 30, M.paint, 0, 4); lm.geometry.rotateY(-Math.PI / 2); lm.geometry.translate(15, 0, 0);   // shape X -> model z, depth -> x
    casing.add(lm);
    for (const sx of [1, -1]) { const gs = new THREE.Shape(); gs.moveTo(sx * 14, yPad); gs.lineTo(sx * (p.m1 / 2 - 4), yPad); gs.lineTo(sx * (p.m1 / 2 - 4), yPad + 5); gs.lineTo(sx * 14, yPad + 44); gs.closePath();
      const gm = prism(gs, 9, M.paint, 0, 4); gm.geometry.translate(0, 0, sgn * (zc + 4) - 4.5); casing.add(gm); }    // gusset ribs fore and aft of each leg
  }
  // drain boss (bottom), gauge bosses (suction nozzle top, discharge chamber front)
  const yBot = -(Rv(Math.PI) + tw);        // scroll underside at bottom dead centre
  { const m = ringX(-(yBot) - 3, -(yBot) + 9, 6, 13, M.paint, 1, 32); m.geometry.rotateZ(-Math.PI / 2); casing.add(m); }
  const gxS = xs + 42, gRot = 1.0;         // suction gauge tapping: 57 deg round from top towards +Z, clear of flange nuts
  { const b = ringAlongY(nozR + 8, nozR + 17, 4.2, 9, M.paint, gxS, 0); const bg = new THREE.Group(); bg.add(b); bg.rotation.x = gRot; casing.add(bg); }
  { const m = ringX(outF - 6, outF + 1, 4.2, 9, M.paint, 0.8, 32); m.position.y = 128; casing.add(m); }
  P.push(part({ id: 'wetend-casing', name: 'Volute casing', material: 'Cast iron EN-GJL-250, painted', std: 'ISO 2858 envelope; EN 1092-2 PN16 flanges',
    spec: `65-40-200: a ${p.a}, h1 ${p.h1}, h2 ${p.h2}; suction DN${FS.DN} flange dia ${FS.D}, discharge DN${FD.DN} flange dia ${FD.D}; feet ${p.m2} x ${p.n2}, holes dia ${p.s1}`, ex: [-650, 0, 0], obj: casing }));

  // ================= 2. CASING WEAR RING =================
  P.push(part({ id: 'wetend-wear-ring', name: 'Casing wear ring', material: 'Bronze', spec: `bore ${(neckR + 0.3) * 2} x OD ${(neckR + 6) * 2 - 0.2} x 13 long, 0.3 radial running clearance`, ex: [-345, 0, 0],
    obj: ringX(-35.8, -23, neckR + 0.3, neckR + 5.9, M.bronze, 0.6, 64) }));

  // ================= 3. IMPELLER (closed) =================
  const imp = new THREE.Group();
  const innerPts = [[eyeR, xF - 11], [50, xF - 5], [72, xF + 1], [R2, xF + tSh]];     // front-shroud passage face x(r)
  const kwR = boreR + 5;                    // inner hub sleeve (extruded, with real keyway) radius
  const bnI = 46, bnO = 50, bnX = xB + 10;  // back wear-ring neck on the impeller
  imp.add(latheX([[S.impellerHubBackX, kwR - 0.3], [S.impellerHubBackX, hubR], [xB + 2, hubR], [xB, hubR + 4], [xB - tSh, hubR + 4], [S.impellerHubFrontX, hubR - 3], [S.impellerHubFrontX, kwR - 0.3]], M.bronze, { seg: 96 }));
  imp.add(latheX([[xB - tSh, bnI - 0.2], [bnX, bnI - 0.2], [bnX, bnO], [xB, bnO], [xB, R2], [xB - tSh, R2]], M.bronze, { seg: 96 }));
  imp.add(flangeX(xB - tSh, tSh, bnI * 2, (hubR + 4) * 2 - 0.4, { n: 6, pcd: 68, d: 8, phase: Math.PI / 2 }, M.bronze));   // back shroud web with 6 balance holes
  { const sh = new THREE.Shape(); sh.absarc(0, 0, kwR, 0, Math.PI * 2, false); const kb = 6.2, kt = boreR + 3.3, a0 = Math.asin(kb / 2 / boreR);
    const h = new THREE.Path(); h.moveTo(kb / 2, kt); h.lineTo(kb / 2, boreR * Math.cos(a0)); h.absarc(0, 0, boreR, Math.PI / 2 - a0, Math.PI / 2 + a0 - 2 * Math.PI, true); h.lineTo(-kb / 2, kt); h.closePath(); sh.holes.push(h);
    const hub = prism(sh, S.impellerHubBackX - S.impellerHubFrontX, M.bronze, 0, 40); hub.geometry.rotateY(Math.PI / 2); hub.geometry.translate(S.impellerHubFrontX, 0, 0); imp.add(hub); }
  imp.add(latheX([[xF + tSh, R2], [xF, R2], [xF - 3, 74], [xF - 9, 54], [xF - 13, neckR], [xF - 23, neckR], [xF - 23, eyeR], [xF - 11, eyeR], [xF - 5, 50], [xF + 1, 72]], M.bronze, { seg: 96, smooth: 32 }));
  const NV = 6, beta = 25 * Math.PI / 180, r1 = eyeR + 3, r2 = R2 - 0.4, NSt = 26, tv = 4;
  for (let v = 0; v < NV; v++) { const rings = [];
    for (let i = 0; i <= NSt; i++) { const r = lerp(r1, r2, i / NSt), ph = v * 2 * Math.PI / NV - Math.log(r / r1) / Math.tan(beta), dp = tv / 2 / r * (i === 0 ? 0.45 : 1);
      const xb = xB - tSh + 0.6, xf = polyAt(innerPts, r) - 0.7; const q = (x, a) => [x, r * Math.cos(a), r * Math.sin(a)];
      rings.push([q(xb, ph + dp), q(xb, ph - dp), q(xf, ph - dp), q(xf, ph + dp)]); }
    imp.add(new THREE.Mesh(loftGeo(rings), M.bronze)); }
  P.push(part({ id: 'wetend-impeller', name: 'Impeller, closed', material: 'Bronze', spec: `D2 ${p.D2}, outlet width ${b2}, eye dia ${S.impellerEyeD}, ${NV} backward-curved vanes, 6 balance holes dia 8, bore ${S.impellerSeat.d} with 6 wide keyway`, ex: [-195, 0, 0], spin: true, obj: imp }));

  // ================= 4-6. IMPELLER KEY, WASHER, CAP NUT =================
  P.push(part({ id: 'wetend-impeller-key', name: 'Impeller key', material: 'Steel C45', std: 'DIN 6885 A', spec: '6 x 6 x 25', ex: [-110, 0, 0], spin: true, obj: keyX(13, boreR, 6, 6, 25) }));
  const xw = S.impellerHubFrontX, td = S.shaftThread.d;
  P.push(part({ id: 'wetend-impeller-washer', name: 'Impeller washer', material: 'Stainless steel', spec: `dia 32 x ${td + 1} bore x 3`, ex: [-262, 0, 0], spin: true, obj: ringX(xw - 3.2, xw - 0.2, td / 2 + 0.5, 16, M.steel, 0.4, 40) }));
  const nut = new THREE.Group();
  { const sh = new THREE.Shape(); const af = 24, rc = af / 2 / Math.cos(Math.PI / 6); for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; i ? sh.lineTo(rc * Math.cos(a), rc * Math.sin(a)) : sh.moveTo(rc, 0); } sh.closePath();
    const h = new THREE.Path(); h.absarc(0, 0, td / 2 + 0.2, 0, Math.PI * 2, true); sh.holes.push(h);
    const hex = prism(sh, 11, M.steel, 0, 24); hex.geometry.rotateY(Math.PI / 2); hex.geometry.translate(xw - 14.4, 0, 0); nut.add(hex);
    const x0 = xw - 14.2, dome = [[x0, td / 2 + 0.2], [x0, 11.5]]; for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; dome.push([x0 - 2 - 11.5 * Math.sin(a), 11.5 * Math.cos(a)]); }
    dome.push([x0 - 9, 0], [x0 - 9, td / 2 + 0.2]);   // blind bore over the shaft end
    nut.add(latheX(dome, M.steel, { seg: 40, smooth: 30 })); }
  P.push(part({ id: 'wetend-impeller-nut', name: 'Impeller cap nut', material: 'Stainless steel', spec: `M${td}, 24 A/F, domed`, ex: [-292, 0, 0], spin: true, obj: nut }));

  // ================= 7. CASING GASKET (confined in the counterbore) =================
  P.push(part({ id: 'wetend-gasket', name: 'Casing gasket', material: 'Compressed fibre', spec: `${(boreRear + 1) * 2} x ${(spigR - 0.6) * 2} x 1.5`, ex: [-80, 0, 0], obj: ringX(rearX - 7.8, rearX - 6.3, boreRear + 1, spigR - 0.6, M.gasket, 0, 96) }));

  P.push(part({ id: 'wetend-wear-ring-back', name: 'Cover wear ring (back)', material: 'Bronze', spec: `bore ${(bnO + 0.3) * 2} x OD ${(bnO + 6) * 2} x 9.4 long, 0.3 radial running clearance`, ex: [-40, 0, 0],
    obj: ringX(cavB + 0.4, bnX + 1.8, bnO + 0.3, bnO + 6, M.bronze, 0.6, 64) }));

  // ================= 8. CASING COVER (back plate with seal chamber) =================
  const cover = new THREE.Group(); const x1 = S.coverX1 - 0.2, chR = D.seal.chamberD / 2, chO = S.sealChamberOD / 2, sleeveR = S.sleeveSeat.sleeveOD / 2;
  cover.add(latheX([[cavB + 0.2, hubR + 1.5], [cavB + 0.2, bnI - 0.6], [bnX + 2, bnI - 0.6], [bnX + 2, bnO + 6.1], [cavB + 0.2, bnO + 6.1], [cavB + 0.2, boreRear - 0.4], [rearX - 6.1, boreRear - 0.4], [rearX - 6.1, spigR - 0.3], [rearX + 0.2, spigR - 0.3], [x1, spigR - 0.3],
    [x1, 112], [46, 100], [46, chO + 14], [x1, chO], [S.sealChamberX1, chO], [S.sealChamberX1, chR], [34, chR], [34, sleeveR + 1], [31, sleeveR + 1], [31, hubR + 1.5]], M.paint, { seg: 96 }));
  cover.add(flangeX(rearX + 0.2, x1 - rearX - 0.2, S.casingJointOD, (spigR - 1) * 2, { n: S.casingStudN, pcd: S.casingStudPCD, d: S.casingStudM + 1.5, phase: Math.PI / S.casingStudN }, M.paint));
  P.push(part({ id: 'wetend-cover', name: 'Casing cover with seal chamber', material: 'Cast iron EN-GJL-250, painted', spec: `spigot dia ${S.casingSpigotD}, flange dia ${S.casingJointOD}, ${S.casingStudN} holes on PCD ${S.casingStudPCD}; seal chamber bore ${D.seal.chamberD}`, ex: [0, 0, 0], obj: cover }));

  // ================= 9-10. CASING STUDS AND NUTS =================
  const ph = Math.PI / S.casingStudN, sm = S.casingStudM, xs0 = rearX - 11.7, sLen = 60, xNut = S.adaptorX0 + 12 + 0.2;
  P.push(part({ id: 'wetend-studs', name: 'Casing stud', qty: S.casingStudN, material: 'Steel 8.8', spec: `M${sm} x ${sLen}, PCD ${S.casingStudPCD}`, ex: [-470, 0, 0], obj: circleX(S.casingStudN, S.casingStudPCD, xs0, () => stud(sm, sLen, 'x'), ph) }));
  P.push(part({ id: 'wetend-stud-nuts', name: 'Casing nut', qty: S.casingStudN, material: 'Steel, class 8', spec: `M${sm} hex nut (proportions illustrative)`, ex: [NUT_EX, 0, 0], obj: circleX(S.casingStudN, S.casingStudPCD, xNut, () => hexNut(sm, 'x'), ph) }));

  // ================= 11-12. DRAIN AND GAUGE PLUGS =================
  const dr = hexBolt(12, 10, '-y'); dr.position.set(0, yBot - 9.2, 0);
  P.push(part({ id: 'wetend-drain-plug', name: 'Drain plug', material: 'Steel, zinc plated', spec: 'G 1/4 hex head (size illustrative)', ex: [-650, -70, 0], obj: dr }));
  // ================= 13-14. GAUGES (blank dials) =================
  const white = M.aluminium.clone(); white.color.set('#f4f4f0'); white.metalness = 0; white.roughness = 0.6; white.name = 'dialWhite';
  /** straight gauge line built along local +Y from the tapping face (y=0); dial faces local -X */
  const gaugeLine = (H, siphon) => { const q = new THREE.Group();
    q.add(rod([0, -6, 0], [0, 12, 0], 4, M.brass, 16));                                   // nipple, screwed 6 into the boss
    const cock = new THREE.Mesh(new THREE.CylinderGeometry(9, 9, 20, 6), M.brass); cock.position.y = 22; q.add(cock);          // gauge cock body
    q.add(rod([0, 22, 0], [0, 22, 15], 3, M.brass, 12)); q.add(rod([0, 22, 14.5], [0, 34, 34], 2.4, M.plastic, 10));          // spindle + lever
    let y = 32;
    if (siphon) { q.add(rod([0, y - 0.3, 0], [0, y + 14, 0], 3, M.steel, 12)); const t = new THREE.Mesh(new THREE.TorusGeometry(10, 3, 12, 40), M.steel); t.rotation.y = Math.PI / 2; t.position.set(0, y + 14, -10); q.add(t); y += 14; }
    q.add(rod([0, y - 0.3, 0], [0, H - 34, 0], 3, M.steel, 12));
    const sock = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 10, 6), M.brass); sock.position.y = H - 34 + 4.7; q.add(sock);
    const c = new THREE.Group(); c.position.y = H;
    c.add(ringX(-11, 14, 0, 31.5, M.steel, 1.5, 48)); c.add(ringX(-15, -11.2, 28.5, 31.5, M.steel, 0.8, 48));               // case + bezel
    c.add(ringX(-12.2, -11.3, 0, 28.3, white, 0, 48)); c.add(rod([-12.9, -6, 3.5], [-12.9, 20, -11], 0.7, M.black, 6)); c.add(ringX(-13.6, -12.3, 0, 2.6, M.black, 0, 16));   // blank dial, needle, hub
    c.add(ringX(-14.6, -13.9, 0, 28.3, M.glass, 0, 48));
    q.add(c); return q; };
  // discharge: horizontal nipple from the chamber boss, elbow, then cock + siphon + gauge
  const dg = new THREE.Group(), xEl = -92, yB = 128;
  dg.add(rod([outF + 0.5, yB, 0], [xEl, yB, 0], 4, M.brass, 16));
  { const el = new THREE.Mesh(new THREE.SphereGeometry(7.5, 20, 14), M.brass); el.position.set(xEl, yB, 0); dg.add(el); }
  { const gl = gaugeLine(86, true); gl.position.set(xEl, yB + 6, 0); dg.add(gl); }
  P.push(part({ id: 'wetend-gauge-discharge', name: 'Discharge pressure gauge with cock and siphon', material: 'Brass fittings, stainless case', spec: 'dia 63 gauge, G 1/4 connection (sizes illustrative, blank dial)', ex: [-735, 45, 0], obj: dg }));
  const sgI = gaugeLine(76, false); sgI.position.set(gxS, nozR + 17.2, 0); const sg = new THREE.Group(); sg.add(sgI); sg.rotation.x = gRot;
  const sgW = new THREE.Group(); sgW.add(sg);
  P.push(part({ id: 'wetend-gauge-suction', name: 'Suction compound gauge with cock', material: 'Brass fittings, stainless case', spec: 'dia 63 compound gauge, G 1/4 connection (sizes illustrative, blank dial)',
    ex: [-650, Math.round(80 * Math.cos(gRot)), Math.round(80 * Math.sin(gRot))], obj: sgW }));

  // ================= 15-22. CONNECTING PIPEWORK (companion flanges, gaskets, bolting) =================
  const latheY = (prof, mat, o) => { const m = latheX(prof, mat, o); m.geometry.rotateZ(Math.PI / 2); return m; };
  const gT = 2, bd = 16, wT = bd * 0.15;
  /** true-size M16 hex head bolt (24 A/F, k 10), flats towards the pipe; built head-down along +Y: head y -10..0, shank 0..len */
  const boltUp = (len) => { const q = new THREE.Group(); const h = new THREE.Mesh(new THREE.CylinderGeometry(13.86, 13.86, 10, 6), M.steelDark); h.position.y = -5; q.add(h);
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(bd / 2, bd / 2, len, 16), M.steelDark); sh.position.y = len / 2 - 0.2; q.add(sh); return q; };
  // --- suction side (axis X) ---
  const xf = xs - gT, sOR = 76.1 / 2, sIR = sOR - 2.9, sT = 20;
  P.push(part({ id: 'wetend-suction-gasket', name: 'Suction flange gasket', material: 'Compressed fibre', spec: `DN${FS.DN} PN16 inside-bolt-circle type, 77 x 127 x ${gT} (sizes illustrative)`, ex: [-712, 0, 0], obj: ringX(xf + 0.1, xs - 0.1, 38.5, 63.5, M.gasket, 0, 64) }));
  const sStub = new THREE.Group();
  sStub.add(flangeX(xf - sT, sT - FS.raisedH, FS.D, sIR * 2, { n: FS.n, pcd: FS.K, d: FS.holeD, phase: Math.PI / FS.n }, M.castRaw));
  sStub.add(ringX(xf - FS.raisedH - 0.3, xf, sIR, FS.raisedD / 2, M.steel, 0, 64));
  sStub.add(latheX([[xf - sT + 0.3, sIR], [xf - sT + 0.3, 46], [xf - sT - 8, 46], [xf - sT - 34, sOR], [xf - sT - 155, sOR], [xf - sT - 155, sIR]], M.castRaw, { seg: 64 }));
  P.push(part({ id: 'wetend-suction-stub', name: 'Suction pipe stub with weld-neck flange', material: 'Carbon steel', std: 'EN 1092-1 PN16 DN65 (D, K); drilled 4 holes to suit the pump flange; pipe OD 76.1',
    spec: `flange dia ${FS.D}, ${FS.n} x dia ${FS.holeD} on PCD ${FS.K} (4-hole pattern to match pump), pipe 76.1 x 2.9; neck and length illustrative`, ex: [-800, 0, 0], obj: sStub }));
  const sLenB = 65, sb = circleX(FS.n, FS.K, xf - sT, () => { const q = new THREE.Group(); const w = washer(bd, '-x'); q.add(w); const b = hexBolt(bd, sLenB, '-x'); b.position.x = -wT; q.add(b); return q; }, Math.PI / FS.n);
  P.push(part({ id: 'wetend-suction-bolts', name: 'Suction flange bolt with washer', qty: FS.n, material: 'Steel 8.8, zinc plated', spec: `M${bd} x ${sLenB} hex bolt (proportions illustrative)`, ex: [-905, 0, 0], obj: sb }));
  const sn = circleX(FS.n, FS.K, xs + FS.t, () => { const q = new THREE.Group(); q.add(washer(bd, 'x')); const n = hexNut(bd, 'x'); n.position.x = wT; q.add(n); return q; }, Math.PI / FS.n);
  P.push(part({ id: 'wetend-suction-nuts', name: 'Suction flange nut with washer', qty: FS.n, material: 'Steel, class 8, zinc plated', spec: `M${bd} hex nut (proportions illustrative)`, ex: [-634, 0, 0], obj: sn }));
  // --- discharge side (axis Y): bolts fitted from below (head under the pump flange), nuts on top ---
  const yf = p.h2 + gT, dOR = 48.3 / 2, dIR = dOR - 2.6, dT = 18;
  P.push(part({ id: 'wetend-discharge-gasket', name: 'Discharge flange gasket', material: 'Compressed fibre', spec: `DN${FD.DN} PN16 inside-bolt-circle type, 49 x 92 x ${gT} (sizes illustrative)`, ex: [-650, 75, 0], obj: latheY([[p.h2 + 0.1, 24.5], [p.h2 + 0.1, 46], [yf - 0.1, 46], [yf - 0.1, 24.5]], M.gasket, { seg: 64 }) }));
  const dStub = new THREE.Group();
  dStub.add(flangeY(yf + FD.raisedH, dT - FD.raisedH, FD.D, dIR * 2, { n: FD.n, pcd: FD.K, d: FD.holeD, phase: Math.PI / FD.n }, M.castRaw));
  dStub.add(latheY([[yf, dIR], [yf, FD.raisedD / 2], [yf + FD.raisedH + 0.3, FD.raisedD / 2], [yf + FD.raisedH + 0.3, dIR]], M.steel, { seg: 64 }));
  dStub.add(latheY([[yf + dT - 0.3, dIR], [yf + dT - 0.3, 32], [yf + dT + 8, 32], [yf + dT + 30, dOR], [yf + dT + 150, dOR], [yf + dT + 150, dIR]], M.castRaw, { seg: 64 }));
  P.push(part({ id: 'wetend-discharge-stub', name: 'Discharge pipe stub with weld-neck flange', material: 'Carbon steel', std: 'EN 1092-1 PN16 DN40 (D, K, holes); pipe OD 48.3',
    spec: `flange dia ${FD.D}, ${FD.n} x dia ${FD.holeD} on PCD ${FD.K}, pipe 48.3 x 2.6; neck and length illustrative`, ex: [-650, 185, 0], obj: dStub }));
  const dLenB = 60, onPcdY = (y, fn) => { const q = new THREE.Group(); for (let i = 0; i < FD.n; i++) { const a = Math.PI / FD.n + i * 2 * Math.PI / FD.n; const o = fn(); o.position.set(Math.cos(a) * FD.K / 2, y, Math.sin(a) * FD.K / 2); q.add(o); } return q; };
  P.push(part({ id: 'wetend-discharge-bolts', name: 'Discharge flange bolt', qty: FD.n, material: 'Steel 8.8, zinc plated', spec: `M${bd} x ${dLenB} hex bolt, 24 A/F, fitted from below`, ex: [-650, -34, 0], obj: onPcdY(yFl, () => boltUp(dLenB)) }));
  P.push(part({ id: 'wetend-discharge-nuts', name: 'Discharge flange nut with washer', qty: FD.n, material: 'Steel, class 8, zinc plated', spec: `M${bd} hex nut (proportions illustrative)`, ex: [-650, 290, 0],
    obj: onPcdY(yf + dT, () => { const q = new THREE.Group(); q.add(washer(bd, 'y')); const n = hexNut(bd, 'y'); n.position.y = wT; q.add(n); return q; }) }));
  // Mirror the whole wet end in z so the pump turns clockwise viewed from the drive end (the usual hand for ISO 2858 pumps).
  for (const q of P) { const g = new THREE.Group(); g.name = q.obj.name; g.add(q.obj); g.scale.z = -1; q.obj = g; q.ex = [q.ex[0], q.ex[1], -q.ex[2]]; }
  return P;
}
