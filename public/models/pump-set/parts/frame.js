// Rotating assembly and bearing frame: shaft, sleeve, mechanical seal, gland, lantern adaptor,
// bearing housing with sump and support foot, 2 x 6306 bearings, covers, lip seals, oiler, plugs.
// Follows dims.json "stack". Section on z=0 reads as a sectional drawing.
import { THREE, MAT, mergeGeometries, sweepGeo, latheX, ringX, steppedShaftX, prism, flangeX, box, rod, oringX, hexBolt, hexNut, stud, circleX, keyX, part } from '../lib.js';

export const sub = { id: 'frame', name: 'Rotating assembly and bearing frame', offset: [0, 0, 0] };

const PI = Math.PI;
/** flat plate lying in XZ, from y0 up by t, with real holes [{x,z,d}] */
function plateXZ(x0, x1, z0, z1, y0, t, mat, holes = [], r = 4) {
  const sh = new THREE.Shape();
  sh.moveTo(x0 + r, z0); sh.lineTo(x1 - r, z0); sh.absarc(x1 - r, z0 + r, r, -PI / 2, 0, false); sh.lineTo(x1, z1 - r); sh.absarc(x1 - r, z1 - r, r, 0, PI / 2, false);
  sh.lineTo(x0 + r, z1); sh.absarc(x0 + r, z1 - r, r, PI / 2, PI, false); sh.lineTo(x0, z0 + r); sh.absarc(x0 + r, z0 + r, r, PI, 1.5 * PI, false);
  for (const h of holes) { const p = new THREE.Path(); p.absarc(h.x, h.z, h.d / 2, 0, PI * 2, true); sh.holes.push(p); }
  const m = prism(sh, t, mat, 0, 12); m.geometry.rotateX(-PI / 2); m.geometry.scale(1, 1, -1);   // shape y -> world z (mirror fixed below)
  // scale(1,1,-1) flips winding: restore
  const idx = m.geometry.index; if (idx) { const a = idx.array; for (let i = 0; i < a.length; i += 3) { const t2 = a[i + 1]; a[i + 1] = a[i + 2]; a[i + 2] = t2; } } else { const p = m.geometry.attributes.position.array, u = m.geometry.attributes.uv && m.geometry.attributes.uv.array; for (let i = 0; i < p.length; i += 9) { for (let k = 0; k < 3; k++) { const t2 = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t2; } } }
  m.geometry.computeVertexNormals(); m.geometry.translate(0, y0, 0); return m;
}
/** helical compression spring about X (closed tube with rounded ends) */
function springX(x0, x1, R, wire, turns, mat) {
  class Helix extends THREE.Curve { getPoint(t) { const a = t * turns * 2 * PI; // closed (flat) end coils: pitch eases in and out
      const e = t < 0.12 ? (t * t) / 0.24 : t > 0.88 ? 1 - ((1 - t) * (1 - t)) / 0.24 : t - 0.06; const u = e / 0.88;
      return new THREE.Vector3(x0 + wire + (x1 - x0 - 2 * wire) * u, R * Math.cos(a), R * Math.sin(a)); } }
  const c = new Helix(); const tube = new THREE.TubeGeometry(c, Math.round(turns * 40), wire, 10, false);
  const s0 = new THREE.SphereGeometry(wire, 10, 8); const p0 = c.getPoint(0); s0.translate(p0.x, p0.y, p0.z);
  const s1 = new THREE.SphereGeometry(wire, 10, 8); const p1 = c.getPoint(1); s1.translate(p1.x, p1.y, p1.z);
  return new THREE.Mesh(mergeGeometries([tube, s0, s1]), mat);
}
/** radial lip seal (U-section) about X, x0..x1, shaft radius ri, OD radius ro */
function lipSeal(x0, x1, ri, ro, mat, flip = false) {
  const a = flip ? x1 : x0, b = flip ? x0 : x1, s = flip ? -1 : 1;
  return latheX([[a, ri + 1.3], [a, ro], [b, ro], [b, ro - 1.4], [a + 1.6 * s, ro - 1.4], [a + 1.6 * s, ri + 2.4], [b, ri + 1.4], [b, ri], [b - 1.5 * s, ri]], mat, { seg: 48 });
}
/** deep groove ball bearing about X, centred at xc */
function ballBearing(xc, d, Dd, B, nBalls, ballD, M) {
  const g = new THREE.Group(); const ri = d / 2 + 0.1, ro = Dd / 2 - 0.1, h = B / 2, pr = (d + Dd) / 4, br = ballD / 2, gr = br + 0.15;
  const shIn = pr - br + 2.0, shOut = pr + br - 2.0;       // ring shoulder radii
  const arc = (sh, sign) => { const pts = []; const dy = Math.abs(sh - pr); const a0 = Math.acos(Math.min(1, dy / gr)); for (let i = 0; i <= 8; i++) { const a = -a0 + 2 * a0 * i / 8; pts.push([Math.sin(a) * gr, pr - sign * Math.cos(a) * gr]); } return pts; };
  const cIn = 0.8, inner = [[-h + cIn, ri], [h - cIn, ri], [h, ri + cIn], [h, shIn], ...arc(shIn, 1).reverse(), [-h, shIn], [-h, ri + cIn]];
  const outer = [[-h, ro - cIn], [-h + cIn, ro], [h - cIn, ro], [h, ro - cIn], [h, shOut], ...arc(shOut, -1).reverse(), [-h, shOut]];
  const mi = latheX(inner, M.steel, { seg: 64, smooth: 40 }); mi.position.x = xc; g.add(mi); const roll = new THREE.Group(); g.add(roll);
  const mo = latheX(outer, M.steel, { seg: 64, smooth: 40 }); mo.position.x = xc; g.add(mo);
  const balls = []; for (let i = 0; i < nBalls; i++) { const a = i * 2 * PI / nBalls; const s = new THREE.SphereGeometry(br, 20, 14); s.translate(xc, Math.cos(a) * pr, Math.sin(a) * pr); balls.push(s); }
  roll.add(new THREE.Mesh(mergeGeometries(balls), M.chromeBall));
  // window cage: two side rings + bars between the balls (never intersects a ball)
  const cg = []; const half = asinSafe(br / pr) + 0.035, step = 2 * PI / nBalls, sx = br + 0.35;
  for (const s of [-1, 1]) { const x0 = s > 0 ? sx : -sx - 1.1; cg.push(sweepGeo([[x0, pr - 1.6], [x0, pr + 1.6], [x0 + 1.1, pr + 1.6], [x0 + 1.1, pr - 1.6]], { seg: 64 })); }
  for (let i = 0; i < nBalls; i++) cg.push(sweepGeo([[-sx, pr - 1.6], [-sx, pr + 1.6], [sx, pr + 1.6], [sx, pr - 1.6]], { seg: 4, t0: i * step + half, t1: (i + 1) * step - half }));
  const cage = new THREE.Mesh(mergeGeometries(cg.map(x => x.index ? x.toNonIndexed() : x)), M.brass); cage.geometry.computeVertexNormals(); cage.position.x = xc; roll.add(cage);
  g.userData.spinChildren = [{ obj: mi, ratio: 1 }, { obj: roll, ratio: 0.4 }];   // inner ring at shaft speed, ball set at cage speed
  return g;
}
function asinSafe(v) { return Math.asin(Math.max(-1, Math.min(1, v))); }

export function build(D) {
  const M0 = MAT(); const M = { ...M0, chromeBall: M0.steel.clone() }; M.chromeBall.roughness = 0.12; M.chromeBall.color.set('#e8ecf1');
  const S = D.stack, P = D.pump, BR = D.bearing, K = D.key;
  const parts = [];           // collected with a layout slot; ex.x assigned afterwards
  const add = (slot, o, rel = [0, 0, 0]) => { parts.push({ slot, rel, o }); };

  // ---------------- key stations ----------------
  const bP = S.brgPumpX, bD = S.brgDriveX, hB = BR.B / 2, rB = BR.d / 2, RB = BR.D / 2;
  const slv0 = S.sleeveSeat.x0 + 0.2, slv1 = S.sleeveSeat.x1 - 0.2, rSl = S.sleeveSeat.sleeveOD / 2, rSeat = S.sleeveSeat.d / 2;
  const hx0 = S.coverPEx[1], hx1 = S.coverDEx[0];     // housing body 160..315
  const rH = S.frameOD / 2;                           // 60
  const SUMP = 22;                                    // extra sump depth below the housing (illustrative)

  // ---------------- shaft ----------------
  const shaftSteps = [
    [S.shaftThread.x0, S.shaftThread.x1, S.shaftThread.d / 2],
    [S.impellerSeat.x0, S.impellerSeat.x1, S.impellerSeat.d / 2],
    [S.sleeveSeat.x0, S.sleeveSeat.x1, rSeat],
    [S.sleeveSeat.x1, bP + hB, rB],
    [bP + hB, bD - hB, S.shaftMidD / 2],
    [bD - hB, S.shaftEndX0, rB],
    [S.shaftEndX0, S.shaftEndX1, P.d / 2],
  ];
  const shaftG = new THREE.Group();
  // lathe piece with optional end chamfers
  const stepped = (steps, c0, c1) => { const p = [[steps[0][0], 0]]; steps.forEach(([x0, x1, r], i) => { const f = i === 0 && c0 > 0, l = i === steps.length - 1 && c1 > 0;
    if (f) { p.push([x0, r - c0]); p.push([x0 + c0, r]); } else p.push([x0, r]); if (l) { p.push([x1 - c1, r]); p.push([x1, r - c1]); } else p.push([x1, r]); }); p.push([steps[steps.length - 1][1], 0]); return latheX(p, M.steel, { seg: 64 }); };
  // round bar with a real keyway milled along the top (+Y): width b, floor at y = fy
  const keyed = (x0, x1, R, b, fy) => { const sh = new THREE.Shape(); const yc = Math.sqrt(R * R - b * b / 4), t1 = Math.atan2(yc, b / 2);
    sh.moveTo(-b / 2, fy); sh.lineTo(b / 2, fy); sh.lineTo(b / 2, yc); sh.absarc(0, 0, R, t1, -PI - t1, true); sh.lineTo(-b / 2, fy);
    const m = prism(sh, x1 - x0, M.steel, 0, 64); const g = m.geometry; g.rotateY(PI / 2); g.translate(x0, 0, 0);
    const q = g.attributes.position, n = g.attributes.normal; for (let i = 0; i < q.count; i++) { const y = q.getY(i), z = q.getZ(i), r = Math.hypot(y, z); if (Math.abs(r - R) < 0.02 && (n.getY(i) * y + n.getZ(i) * z) / r > 0.7) n.setXYZ(i, 0, y / r, z / r); }
    return m; };
  const TH = S.shaftThread, IS = S.impellerSeat, kcx = (S.shaftEndX0 + S.shaftEndX1) / 2 + 2;
  const ik0 = 0.3, ik1 = 25.7, ck0 = kcx - K.len / 2 - 0.2, ck1 = kcx + K.len / 2 + 0.2, cg0 = bD + hB + 0.15, cg1 = bD + hB + 1.8;
  shaftG.add(stepped([[TH.x0, TH.x1, TH.d / 2], [IS.x0, ik0 + 0.3, IS.d / 2]], 1, 0));
  shaftG.add(keyed(ik0, ik1, IS.d / 2, 6.2, IS.d / 2 - 3.6));                       // impeller keyway 6 wide x 3 deep
  shaftG.add(stepped([[ik1 - 0.3, IS.x1, IS.d / 2], [S.sleeveSeat.x0, S.sleeveSeat.x1, rSeat], [S.sleeveSeat.x1, bP + hB, rB], [bP + hB, bD - hB, S.shaftMidD / 2],
    [bD - hB, cg0, rB], [cg0, cg1, rB - 1.3], [cg1, S.shaftEndX0, rB], [S.shaftEndX0, ck0 + 0.3, P.d / 2]], 0, 0));   // includes circlip groove
  shaftG.add(keyed(ck0, ck1, P.d / 2, K.b + 0.2, P.d / 2 - 4.1));                   // coupling keyway 8 wide x 4 deep (DIN 6885)
  shaftG.add(stepped([[ck1 - 0.3, S.shaftEndX1, P.d / 2]], 0, 1));
  // thread relief rings on the M16 end (visual thread)
  const thr = []; for (let x = S.shaftThread.x0 + 2; x < S.shaftThread.x1 - 1.5; x += 2) thr.push(sweepGeo([[x, 7.2], [x + 0.6, 8.25], [x + 1.2, 7.2]], { seg: 32 }));
  shaftG.add(new THREE.Mesh(mergeGeometries(thr), M.steelDark));
  add('shaft', part({ spin: true, id: 'frame-shaft', name: 'Pump shaft', material: 'Stainless steel 1.4021', std: 'ISO 2858 (shaft end d, l)',
    spec: `Shaft end d ${P.d} x l ${P.l}; bearing seats d ${BR.d}; sleeve seat d ${S.sleeveSeat.d}; impeller seat d ${S.impellerSeat.d}; thread M${S.shaftThread.d}; keyways 8 x 4 and 6 x 3.5 deep; overall ${S.shaftEndX1 - S.shaftThread.x0} long`, obj: shaftG }));

  // ---------------- shaft sleeve + O-ring ----------------
  const gx = slv0 + 4, gw = 3.4, gr = rSeat + 2.7;
  add('sleeve', part({ spin: true, id: 'frame-sleeve', name: 'Shaft sleeve', material: 'Stainless steel 1.4401', spec: `OD ${S.sleeveSeat.sleeveOD} x ID ${S.sleeveSeat.d} x ${(slv1 - slv0).toFixed(0)} long`,
    obj: latheX([[slv0, rSeat + 0.1], [slv0, rSl - 0.6], [slv0 + 0.6, rSl], [slv1 - 0.6, rSl], [slv1, rSl - 0.6], [slv1, rSeat + 0.1], [gx + gw, rSeat + 0.1], [gx + gw, gr], [gx, gr], [gx, rSeat + 0.1]], M.steel, { seg: 56 }) }));
  add('sleeve', part({ spin: true, id: 'frame-sleeve-oring', name: 'Sleeve O-ring', material: 'FKM', spec: `${S.sleeveSeat.d} x 2.6 section`, obj: oringX(gx + gw / 2, rSeat + 1.33, 1.3, M.rubber) }), [-14, 0, 0]);

  // ---------------- mechanical seal (EN 12756 size 35 envelope, internals illustrative) ----------------
  const c0 = S.sealChamberX0, gl0 = S.glandX0, gl1 = S.glandX1, rs = rSl + 0.3;
  // drive collar + grub screws
  add('collar', part({ spin: true, id: 'frame-seal-collar', name: 'Seal drive collar', material: 'Stainless steel 1.4401', spec: 'ID 35 x OD 50 x 8',
    obj: ringX(c0 + 2, c0 + 10, rSl + 0.05, 25, M.steelDark, 0.6, 48) }));
  const grubs = new THREE.Group(); for (const s of [-1, 1]) grubs.add(rod([c0 + 6, 0, s * 21], [c0 + 6, 0, s * 25.6], 2.5, M.black, 8));
  add('collar', part({ spin: true, id: 'frame-seal-grub', name: 'Grub screw M5', qty: 2, material: 'Stainless steel A2', spec: 'M5 x 6 socket set screw', obj: grubs }), [0, 0, 0], );
  // spring
  add('spring', part({ spin: true, id: 'frame-seal-spring', name: 'Seal spring', material: 'Stainless steel 1.4571', spec: 'Single coil, mean dia 43, wire 2.8',
    obj: springX(c0 + 10.3, c0 + 25.7, 21.5, 1.4, 4.5, M.steel) }));
  // face carrier with dynamic O-ring
  const k0 = c0 + 26, k1 = c0 + 34;
  add('carrier', part({ spin: true, id: 'frame-seal-carrier', name: 'Seal face carrier', material: 'Stainless steel 1.4401', spec: 'ID 35.6 x OD 50 x 8',
    obj: latheX([[k0, rs], [k0, 25], [k1, 25], [k1, rs], [k1 - 2.2, rs], [k1 - 2.2, rs + 2.1], [k1 - 5.4, rs + 2.1], [k1 - 5.4, rs]], M.steelDark, { seg: 48 }) }));
  add('carrier', part({ spin: true, id: 'frame-seal-oring-dyn', name: 'Dynamic O-ring', material: 'FKM', spec: '35 x 2 section', obj: oringX(k1 - 3.8, rSl + 1.05, 1.03, M.rubber) }), [-9, 0, 0]);
  // rotating face (carbon)
  const f0 = k1 + 0.2, f1 = gl0 - 8.2;      // nose ends on the seat face
  add('face', part({ spin: true, id: 'frame-seal-face', name: 'Rotating seal face', material: 'Carbon graphite', spec: 'Seal size d1 = 35',
    obj: latheX([[f0, rs], [f0, 24.5], [f1 - 3, 24.5], [f1 - 3, 22.5], [f1, 22.5], [f1, 19.5], [f1 - 2, 19.5], [f1 - 2, rs]], M.carbon, { seg: 56 }) }));
  // stationary seat + O-ring (sits in the gland counterbore)
  const st0 = gl0 - 8, st1 = gl0 + 6;
  add('seat', part({ id: 'frame-seal-seat', name: 'Stationary seal seat', material: 'Silicon carbide', spec: 'Seat for d1 = 35 seal',
    obj: latheX([[st0, 18.6], [st0, 26.5], [gl0 - 0.2, 26.5], [gl0 - 0.2, 22.4], [st1, 22.4], [st1, 18.6]], M.sic, { seg: 56 }) }));
  add('seat', part({ id: 'frame-seal-seat-oring', name: 'Seat O-ring', material: 'FKM', spec: '45 x 2.6 section', obj: oringX(gl0 + 3, 23.8, 1.3, M.rubber) }), [12, 0, 0]);
  // gland plate (counterbored) + studs + nuts
  const gPCD = 68, glandG = new THREE.Group();
  glandG.add(flangeX(gl0 + 0.2, 6.4, S.sealChamberOD, 50.4, { n: 4, pcd: gPCD, d: 9, phase: PI / 4 }, M.castRaw));
  glandG.add(flangeX(gl0 + 6.2, gl1 - gl0 - 6.2, S.sealChamberOD, 37.6, { n: 4, pcd: gPCD, d: 9, phase: PI / 4 }, M.castRaw));
  add('gland', part({ id: 'frame-gland', name: 'Seal gland plate', material: 'Stainless steel 1.4408', spec: `OD ${S.sealChamberOD} x ${gl1 - gl0} thick, 4 x d9 on PCD ${gPCD}`, obj: glandG }));
  add('gland', part({ id: 'frame-gland-studs', name: 'Gland stud M8', qty: 4, material: 'Stainless steel A2-70', spec: 'M8 x 30', obj: circleX(4, gPCD, gl0 - 9, () => stud(8, 30, 'x'), PI / 4) }), [6, 0, 0]);
  add('glandnuts', part({ id: 'frame-gland-nuts', name: 'Gland nut M8', qty: 4, material: 'Stainless steel A2-70', spec: 'M8 hex nut', obj: circleX(4, gPCD, gl1 + 0.2, () => hexNut(8, 'x'), PI / 4) }));

  // ---------------- deflector ----------------
  const dx = S.deflectorX;
  add('deflector', part({ spin: true, id: 'frame-deflector', name: 'Deflector (flinger)', material: 'Bronze', spec: 'Bore 30, OD 60, thrower grooves',
    obj: latheX([[dx - 4, rB + 0.05], [dx - 4, 21], [dx - 3.3, 21], [dx - 2.8, 19.6], [dx - 2.3, 21], [dx - 1.5, 21], [dx - 1.5, 30], [dx + 1.5, 30], [dx + 1.5, 21], [dx + 2.3, 21], [dx + 2.8, 19.6], [dx + 3.3, 21], [dx + 4, 21], [dx + 4, rB + 0.05]], M.bronze, { seg: 48 }) }));

  // ---------------- lantern adaptor ----------------
  const aF0 = S.adaptorX0 + 0.2, aF1 = aF0 + 11.8, aR0 = hx0 - 12, aR1 = hx0 - 0.2, jPCD = 145;
  const ad = new THREE.Group();
  ad.add(flangeX(aF0, aF1 - aF0, S.adaptorFlangeOD, 212, { n: S.casingStudN, pcd: S.casingStudPCD, d: S.casingStudM + 1.5, phase: PI / 8 + PI / 2 }, M.paint, [{ y: 0, z: S.casingStudPCD / 2, d: 10.4 }, { y: 0, z: -S.casingStudPCD / 2, d: 10.4 }]));
  ad.add(flangeX(aR0, aR1 - aR0, 172, 104, { n: 4, pcd: jPCD, d: 11, phase: PI / 4 }, M.paint));
  const armProfile = [[aF1 - 1, 110], [aF1 - 1, 122], [aF1 + 10, 122], [aR0 + 1, 70], [aR0 + 1, 58], [aF1 + 10, 110]];
  ad.add(new THREE.Mesh(sweepGeo(armProfile, { seg: 28, t0: -0.9, t1: 0.9 }), M.paint));
  // bottom arm split by a drain slot so seal leakage cannot pool in the lantern
  for (const [t0, t1] of [[PI - 0.9, PI - 0.07], [PI + 0.07, PI + 0.9]]) ad.add(new THREE.Mesh(sweepGeo(armProfile, { seg: 14, t0, t1 }), M.paint));
  // cast gusset ribs from flange to arms
  for (const a of [-0.62, 0, 0.62, PI - 0.62, PI + 0.62]) ad.add(new THREE.Mesh(sweepGeo([[aF1 - 0.5, 118], [aF1 - 0.5, 149], [aF1 + 3, 149], [aF1 + 27, 104]], { seg: 1, t0: a - 0.022, t1: a + 0.022 }), M.paint));
  // continuous stiffening rings so the two arms read as one casting with two side windows
  ad.add(latheX([[aF1 - 1, 108], [aF1 - 1, 124], [aF1 + 9, 124], [aF1 + 9, 108]], M.paint, { seg: 72 }));
  ad.add(latheX([[aR0 - 9, 56], [aR0 - 9, 71], [aR0 + 1, 71], [aR0 + 1, 56]], M.paint, { seg: 72 }));
  add('adaptor', part({ id: 'frame-adaptor', name: 'Frame adaptor (lantern)', material: 'Cast iron EN-GJL-250',
    spec: `Flange OD ${S.adaptorFlangeOD}, ${S.casingStudN} x d${S.casingStudM + 1.5} on PCD ${S.casingStudPCD}; length ${(aR1 - aF0).toFixed(0)}; two seal access windows, drain slot, 2 jacking holes`, obj: ad }));
  const jk = new THREE.Group(); for (const sg2 of [-1, 1]) { const b = hexBolt(10, 11.6, 'x'); b.position.set(aF1 + 0.1, 0, sg2 * S.casingStudPCD / 2); jk.add(b); }
  add('adaptor', part({ id: 'frame-jacking-screws', name: 'Back pull-out jacking screw M10', qty: 2, material: 'Steel 8.8', spec: 'M10 x 25 hex bolt, bears on the casing cover', obj: jk }), [40, 0, 0]);
  add('housing', part({ id: 'frame-adaptor-bolts', name: 'Adaptor bolt M10', qty: 4, material: 'Steel 8.8', spec: 'M10 x 30 hex bolt',
    obj: circleX(4, jPCD, hx0 + 12.2, () => hexBolt(10, 30, 'x'), PI / 4) }), [14, 0, 0]);

  // ---------------- pump-end bearing cover, gasket, lip seal, bolts ----------------
  const pe0 = S.coverPEx[0] + 0.2, cPCD = 86;
  const peG = new THREE.Group();
  peG.add(flangeX(pe0 + 1.5, hx0 - 0.6 - pe0 - 1.5, 100, 42, { n: 4, pcd: cPCD, d: 9, phase: PI / 4 }, M.castRaw));
  peG.add(flangeX(pe0, 1.9, 100, 32.6, { n: 4, pcd: cPCD, d: 9, phase: PI / 4 }, M.castRaw));
  add('pecover', part({ id: 'frame-cover-pe', name: 'Bearing cover, pump end', material: 'Cast iron EN-GJL-250', spec: 'OD 100 x 9.2, 4 x d9 on PCD 86', obj: peG }));
  add('pecover', part({ id: 'frame-cover-pe-bolts', name: 'Cover bolt M8 (pump end)', qty: 4, material: 'Steel 8.8', spec: 'M8 x 22 hex bolt',
    obj: circleX(4, cPCD, pe0 - 0.1, () => hexBolt(8, 22, '-x'), PI / 4) }), [-16, 0, 0]);
  add('pegasket', part({ id: 'frame-gasket-pe', name: 'Cover gasket, pump end', material: 'Fibre gasket', spec: 'OD 100 x ID 73 x 0.5',
    obj: flangeX(hx0 - 0.55, 0.5, 100, 73, { n: 4, pcd: cPCD, d: 9, phase: PI / 4 }, M.gasket) }));
  add('peseal', part({ id: 'frame-lipseal-pe', name: 'Lip seal, pump end', material: 'NBR', spec: '30 x 42 x 7', obj: lipSeal(pe0 + 2.1, pe0 + 8.9, rB + 0.15, 20.9, M.rubber, true) }));

  // ---------------- bearings ----------------
  const brgSpec = `${BR.code}: d ${BR.d} x D ${BR.D} x B ${BR.B}, ${BR.balls} balls`;
  add('brgpe', part({ id: 'frame-bearing-pe', name: 'Ball bearing 6306, pump end', material: 'Bearing steel 100Cr6, brass cage', std: 'ISO 15 (6306)', spec: brgSpec, ...(() => { const o = ballBearing(bP, BR.d, BR.D, BR.B, BR.balls, BR.ballD, M); return { obj: o, spinChildren: o.userData.spinChildren }; })() }));

  // ---------------- bearing housing ----------------
  const bump = (t) => { const c = Math.max(0, -Math.cos(t)); return SUMP * c * c; };
  const sx0 = 195, sx1 = 250, wallEnd = 262, shX = bD - hB - 4.2, shX1 = bD - hB - 0.2;
  const hProfile = (t) => { const b = bump(t); return [
    [hx0, RB], [hx0, rH], [sx0 - 5, rH], [sx0, rH + b], [sx1, rH + b], [sx1 + 5, rH], [hx1, rH],                  // outside
    [hx1, RB], [shX1, RB], [shX1, 33], [shX, 33], [shX, 38], [wallEnd, 38], [wallEnd, 48], [sx1 + 4, 48], [sx1, 48 + b], [sx0, 48 + b], [sx0 - 4, 48], [bP + hB + 4, 48], [bP + hB + 4, RB]]; };
  const hs = new THREE.Group();
  hs.add(new THREE.Mesh(sweepGeo(null, { seg: 96, fn: hProfile }), M.paint));
  hs.add(flangeX(hx0, 12, 172, 2 * rH - 1, { n: 4, pcd: jPCD, d: 11, phase: PI / 4 }, M.paint));
  // foot pad under the drive end, cooling ribs on top
  const fx = S.supportFootX; hs.add(box(40, 22, 80, M.paint, fx, -55, 0));
  for (let i = 0; i < 5; i++) hs.add(new THREE.Mesh(sweepGeo([[202 + i * 11, rH - 1], [202 + i * 11, rH + 7], [206 + i * 11, rH + 7], [206 + i * 11, rH - 1]], { seg: 24, t0: -1.0, t1: 1.0 }), M.paint));
  // bosses: filler (top), oiler (+z), sight glass (-z), drain (bottom)
  hs.add(rod([226, rH - 2, 0], [226, rH + 9, 0], 13, M.paint, 20));
  hs.add(rod([222, -(rH + SUMP) + 2, 0], [222, -(rH + SUMP) - 5, 0], 12, M.paint, 20));           // drain boss
  hs.add(rod([222, -36, 51], [222, -36, 63], 10, M.paint, 20));                                   // oiler boss
  hs.add(rod([222, -30, -51], [222, -30, -57.5], 18, M.paint, 24));                               // sight-glass boss
  hs.add(latheX([[hx0 + 11.5, rH - 1], [hx0 + 11.5, 80], [hx0 + 27, rH - 1]], M.paint, { seg: 72 }));  // flange fillet
  hs.add(latheX([[hx1 - 9, rH - 1], [hx1 - 6, rH + 3.5], [hx1, rH + 3.5], [hx1, rH - 1]], M.paint, { seg: 72 }));   // drive-end rim
  for (const a of [PI / 2, -PI / 2]) hs.add(new THREE.Mesh(sweepGeo([[hx0 + 11, rH - 1], [hx0 + 11, 84], [hx0 + 14, 84], [sx1 + 8, rH + 2], [sx1 + 8, rH - 1]], { seg: 1, t0: a - 0.05, t1: a + 0.05 }), M.paint));   // side ribs
  // raised direction-of-rotation arrow on top (shape only)
  hs.add(new THREE.Mesh(sweepGeo([[285, rH - 0.5], [285, rH + 1.6], [290, rH + 1.6], [290, rH - 0.5]], { seg: 10, t0: -0.2, t1: 0.4 }), M.paint));
  hs.add(new THREE.Mesh(sweepGeo(null, { seg: 8, t0: -0.46, t1: -0.2, fn: (t) => { const w = 0.3 + 8.5 * (t + 0.46) / 0.26; return [[287.5 - w, rH - 0.5], [287.5 - w, rH + 1.6], [287.5 + w, rH + 1.6], [287.5 + w, rH - 0.5]]; } }), M.paint));
  // nameplate pad (cast flat) on the upper +z flank
  const NPA = 0.95; { const pg = new THREE.Group(); pg.add(box(48, 6, 30, M.paint, 288, 58.2, 0)); pg.rotation.x = NPA; hs.add(pg); }
  add('housing', part({ id: 'frame-housing', name: 'Bearing housing', material: 'Cast iron EN-GJL-250', std: 'ISO 2858 (foot spacing n3; centre height h1)',
    spec: `Body dia ${S.frameOD} x ${hx1 - hx0} long, bearing bores D ${BR.D}, oil sump below; support foot at x = ${fx} (datum assumed)`, obj: hs }));

  // support foot (bolted on) + bolts
  const footG = new THREE.Group(); const hy = -P.h1, zH = P.n3 / 2;
  footG.add(plateXZ(fx - 25, fx + 25, -zH - 25, zH + 25, hy, 12, M.paint, [{ x: fx, z: zH, d: P.s2 }, { x: fx, z: -zH, d: P.s2 }]));
  footG.add(plateXZ(fx - 20, fx + 20, -40, 40, -78, 11.8, M.paint, [], 3));
  footG.add(box(16, 70.4, 44, M.paint, fx, hy + 12 + 35.0, 0));
  for (const s of [-1, 1]) { const sh = new THREE.Shape(); sh.moveTo(22, hy + 11.5); sh.lineTo(zH + 20, hy + 11.5); sh.lineTo(26, -78.5); sh.lineTo(22, -78.5); const g = prism(sh, 8, M.paint); g.geometry.translate(0, 0, -4); g.geometry.rotateY(s > 0 ? -PI / 2 : PI / 2); g.geometry.translate(fx, 0, 0); footG.add(g); }
  add('housing', part({ id: 'frame-foot', name: 'Support foot', material: 'Cast iron EN-GJL-250', std: 'ISO 2858 (n3, s2, h1)', spec: `2 x d${P.s2} holes at n3 = ${P.n3}, base to shaft centre h1 = ${P.h1}`, obj: footG }), [0, -95, 0]);
  const fb = new THREE.Group(); for (const s of [-1, 1]) { const b = hexBolt(10, 26, '-y'); b.position.set(fx, -78.1, s * 31); fb.add(b); }
  add('housing', part({ id: 'frame-foot-bolts', name: 'Foot fixing bolt M10', qty: 2, material: 'Steel 8.8', spec: 'M10 x 25 hex bolt', obj: fb }), [0, -128, 0]);

  const npDir = [0, Math.cos(NPA), Math.sin(NPA)];
  const np = new THREE.Group(); np.add(box(42, 0.8, 25, M.aluminium, 288, 61.65, 0)); np.rotation.x = NPA;
  add('housing', part({ id: 'frame-nameplate', name: 'Nameplate (blank)', material: 'Aluminium', spec: '42 x 25 x 0.8, blank', obj: np }), npDir.map(v => Math.round(v * 70)));
  const rv = new THREE.Group(); for (const sx2 of [-1, 1]) for (const sz of [-1, 1]) rv.add(rod([288 + sx2 * 18, 61.2, sz * 9.5], [288 + sx2 * 18, 62.9, sz * 9.5], 1.6, M.steel, 10)); rv.rotation.x = NPA;
  add('housing', part({ id: 'frame-nameplate-rivets', name: 'Drive rivet', qty: 4, material: 'Stainless steel', spec: 'No. 4 x 5 hammer drive', obj: rv }), npDir.map(v => Math.round(v * 100)));
  // oil fill: level through the centre of the lowest ball
  const LVL = 26.5, oilFn = (t) => { const b = bump(t), ri = Math.min(LVL / Math.max(0.05, -Math.cos(t)), 47.2), ro = 47.7, xa = bP + hB + 4.4, xb = wallEnd - 0.4;
    return [[xa, ri], [xa, ro], [sx0 - 4, ro], [sx0, ro + b], [sx1, ro + b], [sx1 + 4, ro], [xb, ro], [xb, ri]]; };
  add('housing', part({ id: 'frame-oil', name: 'Oil fill', material: 'Mineral oil ISO VG 68', spec: 'Level at the centre of the lowest bearing ball',
    obj: new THREE.Mesh(sweepGeo(null, { seg: 40, t0: PI - 0.95, t1: PI + 0.95, fn: oilFn }), M.oil) }), [0, -215, 0]);
  // filler / breather, drain, oiler, sight glass
  const br = new THREE.Group(); br.add(rod([226, rH + 2, 0], [226, rH + 9.2, 0], 5, M.steelDark, 12));
  const hd = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 7, 6), M.brass); hd.position.set(226, rH + 12.8, 0); br.add(hd);
  const cap = new THREE.Mesh(new THREE.CylinderGeometry(6.5, 7.5, 9, 20), M.brass); cap.position.set(226, rH + 20.9, 0); br.add(cap);
  add('housing', part({ id: 'frame-breather', name: 'Oil filler / breather plug', material: 'Brass', spec: 'G 3/8', obj: br }), [0, 85, 0]);
  const dr = new THREE.Group(); const dp = hexBolt(12, 9, '-y'); dp.position.set(222, -(rH + SUMP) - 5.2, 0); dr.add(dp);
  add('housing', part({ id: 'frame-drain', name: 'Oil drain plug', material: 'Steel, zinc plated', spec: 'G 1/4, magnetic', obj: dr }), [0, -55, 0]);
  // constant-level oiler on +z
  const oy = -36, ox = 222, ol = new THREE.Group();
  ol.add(rod([ox, oy, 52], [ox, oy, 88], 5, M.brass, 14));
  ol.add(rod([ox, oy - 8, 96], [ox, oy + 7, 96], 12, M.brass, 24));
  ol.add(rod([ox, oy + 7.2, 96], [ox, oy + 11, 96], 9, M.steelDark, 20));
  const bulbPts = [[0.01, 0], [8, 0], [15, 6], [17, 16], [15.5, 28], [10, 38], [0.01, 41]].map(p => new THREE.Vector2(p[0], p[1]));
  const bulb = new THREE.Mesh(new THREE.LatheGeometry(bulbPts, 28), M.glass); bulb.position.set(ox, oy + 11.2, 96); ol.add(bulb);
  const oilPts = [[0.01, 1.5], [7, 1.5], [13.2, 7], [15, 16], [14, 24], [0.01, 24]].map(p => new THREE.Vector2(p[0], p[1]));
  const oil = new THREE.Mesh(new THREE.LatheGeometry(oilPts, 24), M.oil); oil.position.set(ox, oy + 11.2, 96); ol.add(oil);
  add('housing', part({ id: 'frame-oiler', name: 'Constant-level oiler', material: 'Brass body, glass bowl', spec: 'G 1/4 connection, glass bowl', obj: ol }), [0, 0, 110]);
  const sg = new THREE.Group(); const sy = -30;
  const sgb = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 16, 6), M.brass); sgb.rotation.x = PI / 2; sgb.position.set(ox, sy, -62); sg.add(sgb);
  sg.add(rod([ox, sy, -70.2], [ox, sy, -71.6], 9.5, M.glass, 20));
  add('housing', part({ id: 'frame-sightglass', name: 'Oil sight glass', material: 'Brass, glass', spec: 'G 3/4 bullseye', obj: sg }), [0, 0, -100]);

  // ---------------- drive-end bearing, circlip, cover, gasket, lip seal, bolts ----------------
  add('brgde', part({ id: 'frame-bearing-de', name: 'Ball bearing 6306, drive end', material: 'Bearing steel 100Cr6, brass cage', std: 'ISO 15 (6306)', spec: brgSpec, ...(() => { const o = ballBearing(bD, BR.d, BR.D, BR.B, BR.balls, BR.ballD, M); return { obj: o, spinChildren: o.userData.spinChildren }; })() }));
  const cl0 = bD + hB + 0.2;
  add('circlip', part({ spin: true, id: 'frame-circlip', name: 'Shaft circlip', material: 'Spring steel', spec: 'External retaining ring for d 30, 1.5 thick',
    obj: new THREE.Mesh(sweepGeo([[cl0, rB - 1.1], [cl0, rB + 4.2], [cl0 + 1.5, rB + 4.2], [cl0 + 1.5, rB - 1.1]], { seg: 48, t0: PI / 2 + 0.22, t1: PI / 2 + 2 * PI - 0.22 }), M.black) }));
  const de0 = hx1 + 0.6, de1 = S.coverDEx[1] - 0.2, dPCD = 92, sp0 = bD + hB + 0.3;
  add('degasket', part({ id: 'frame-gasket-de', name: 'Cover gasket, drive end', material: 'Fibre gasket', spec: 'OD 110 x ID 73 x 0.5',
    obj: flangeX(hx1 + 0.05, 0.5, 110, 73, { n: 4, pcd: dPCD, d: 9, phase: PI / 4 }, M.gasket) }));
  const deG = new THREE.Group();
  deG.add(latheX([[sp0, 30], [sp0, RB - 0.2], [de0 + 0.5, RB - 0.2], [de0 + 0.5, 30]], M.castRaw, { seg: 64 }));
  deG.add(flangeX(de0, 8, 110, 59, { n: 4, pcd: dPCD, d: 9, phase: PI / 4 }, M.castRaw));
  deG.add(latheX([[de0 + 7.5, 21], [de0 + 7.5, 30.5], [de0 + 8, 30.5], [de0 + 8, 28], [de1, 28], [de1, rB + 1], [de1 - 1.3, rB + 1], [de1 - 1.3, 21]], M.castRaw, { seg: 64 }));
  add('decover', part({ id: 'frame-cover-de', name: 'Bearing cover, drive end', material: 'Cast iron EN-GJL-250', spec: 'OD 110, spigot D 72, 4 x d9 on PCD 92', obj: deG }));
  add('deseal', part({ id: 'frame-lipseal-de', name: 'Lip seal, drive end', material: 'NBR', spec: '30 x 42 x 7', obj: lipSeal(de1 - 8.5, de1 - 1.5, rB + 0.15, 20.9, M.rubber) }));
  add('debolts', part({ id: 'frame-cover-de-bolts', name: 'Cover bolt M8 (drive end)', qty: 4, material: 'Steel 8.8', spec: 'M8 x 22 hex bolt',
    obj: circleX(4, dPCD, de0 + 8.1, () => hexBolt(8, 22, 'x'), PI / 4) }));

  // ---------------- coupling key ----------------
  const kc = (S.shaftEndX0 + S.shaftEndX1) / 2 + 2;
  add('shaft', part({ spin: true, id: 'frame-key', name: 'Coupling key', material: 'Steel C45', std: 'DIN 6885 A', spec: `${K.b} x ${K.h} x ${K.len}`, obj: keyX(kc, P.d / 2 - 0.5, K.b, K.h, K.len, M.steelDark) }), [0, 40, 0]);

  // ---------------- explode layout: beads on a string along +X, in strip-down order ----------------
  // each slot: [assembled x0, x1]. Slots are laid out left to right starting clear of the casing cover.
  const SL = [
    ['collar', c0 + 2, c0 + 10], ['spring', c0 + 10, c0 + 26], ['carrier', k0, k1], ['face', f0, f1], ['seat', st0, st1], ['gland', gl0, gl1], ['glandnuts', gl1, gl1 + 7],
    ['sleeve', slv0, slv1], ['deflector', dx - 4, dx + 4], ['adaptor', aF0, aR1], ['pecover', pe0 - 6, hx0 - 0.6], ['pegasket', hx0 - 0.6, hx0], ['peseal', pe0, pe0 + 9],
    ['brgpe', bP - hB, bP + hB], ['housing', hx0, hx1], ['brgde', bD - hB, bD + hB], ['circlip', cl0, cl0 + 2], ['degasket', hx1, hx1 + 1], ['deseal', de1 - 9, de1 - 1], ['decover', sp0, de1], ['debolts', de0, de0 + 14],
  ];
  const GAP = 15, exOf = { shaft: 0 }; let cur = S.sealChamberX1 + 24;
  for (const [id, x0, x1] of SL) { exOf[id] = cur - x0; cur += (x1 - x0) + GAP; }
  return parts.map(({ slot, rel, o }) => { o.ex = [Math.round((exOf[slot] || 0) + rel[0]), rel[1], rel[2]]; return o; });
}
