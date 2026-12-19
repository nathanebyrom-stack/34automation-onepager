// Drive train furniture: spacer coupling, coupling guard, fabricated baseplate, hold-down hardware.
// Illustrative generic design except: spacer gap x (ISO 2858), pump foot hole positions (ISO 2858), motor foot hole pattern (IEC 60072-1).
import { THREE, MAT, sweepGeo, latheX, prism, flangeX, box, rod, hexBolt, hexNut, stud, washer, part } from '../lib.js';
export const sub = { id: 'drive', name: 'Coupling, guard and baseplate', offset: [0, 0, 0] };

// horizontal plate with real holes: top face at yTop, thickness t downwards. holes [{x,z,d}]
function plateY(x0, x1, z0, z1, yTop, t, holes, mat) {
  const sh = new THREE.Shape(); sh.moveTo(x0, z0); sh.lineTo(x1, z0); sh.lineTo(x1, z1); sh.lineTo(x0, z1); sh.closePath();
  for (const h of holes || []) { const p = new THREE.Path(); p.absarc(h.x, h.z, h.d / 2, 0, Math.PI * 2, true); sh.holes.push(p); }
  const m = prism(sh, t, mat, 0, 20); m.geometry.rotateX(Math.PI / 2); m.geometry.translate(0, yTop, 0); return m;
}
// C-channel cross member running along Z, centred on xc, flanges pointing +X
function crossC(xc, yTop, yBot, zHalf, mat, dir = 1, w = 50, t = 6) {
  const a = xc - dir * w / 2, b = xc + dir * w / 2; const sh = new THREE.Shape();
  sh.moveTo(a, yBot); sh.lineTo(b, yBot); sh.lineTo(b, yBot + t); sh.lineTo(a + dir * t, yBot + t); sh.lineTo(a + dir * t, yTop - t); sh.lineTo(b, yTop - t); sh.lineTo(b, yTop); sh.lineTo(a, yTop); sh.closePath();
  const m = prism(sh, 2 * zHalf, mat, 0, 4); m.geometry.translate(0, 0, -zHalf); return m;
}
// disc/sleeve about X from x0, length t, with bore + keyway notch at the top (+Y) and optional bolt holes [{y,z,d}]
function keyedX(x0, t, od, bore, kb, kd, mat, extra = [], bevel = 0) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, od / 2, 0, Math.PI * 2, false);
  const r = bore / 2, a = Math.asin(kb / 2 / r), yc = r * Math.cos(a), h = new THREE.Path();
  h.moveTo(kb / 2, yc); h.lineTo(kb / 2, r + kd); h.lineTo(-kb / 2, r + kd); h.lineTo(-kb / 2, yc); h.absarc(0, 0, r, Math.PI / 2 + a, Math.PI / 2 - a + Math.PI * 2, false); sh.holes.push(h);
  for (const e of extra) { const p = new THREE.Path(); p.absarc(e.z, e.y, e.d / 2, 0, Math.PI * 2, true); sh.holes.push(p); }
  const m = prism(sh, t, mat, bevel, 48); m.geometry.rotateY(Math.PI / 2); m.geometry.translate(x0, 0, 0); return m;
}
// rectangular plate in XZ with arbitrary hole paths (each a list of [x,z] points), top at yTop, thickness t down
function plateP(pts, yTop, t, holePolys, mat, round = []) {
  const sh = new THREE.Shape(); pts.forEach((p, i) => i ? sh.lineTo(p[0], p[1]) : sh.moveTo(p[0], p[1])); sh.closePath();
  for (const hp of holePolys || []) { const p = new THREE.Path(); hp.forEach((q, i) => i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1])); p.closePath(); sh.holes.push(p); }
  for (const h of round) { const p = new THREE.Path(); p.absarc(h.x, h.z, h.d / 2, 0, Math.PI * 2, true); sh.holes.push(p); }
  const m = prism(sh, t, mat, 0, 20); m.geometry.rotateX(Math.PI / 2); m.geometry.translate(0, yTop, 0); return m;
}
function sweepGeoY(x, z, prof) { const g = sweepGeo(prof, { seg: 24 }); g.rotateZ(Math.PI / 2); g.translate(x, 0, z); return g; }
function flipTris(g) { const p = g.attributes.position.array; for (let i = 0; i < p.length; i += 9) for (let k = 0; k < 3; k++) { const t = p[i + 3 + k]; p[i + 3 + k] = p[i + 6 + k]; p[i + 6 + k] = t; } }
const ring6 = (n, pcd, phase = 0) => Array.from({ length: n }, (_, i) => { const a = phase + i * 2 * Math.PI / n; return { y: Math.cos(a) * pcd / 2, z: Math.sin(a) * pcd / 2 }; });

export function build(D) {
  const M = MAT(), P = [], pu = D.pump, mo = D.motor, st = D.stack, bp = D.baseplate, cp = D.coupling;
  const xP = cp.pumpShaftEndX, xM = cp.motorShaftEndX;            // 385, 485
  const topY = bp.topY;                                           // -160
  const CY = 330;                                                 // coupling explode lift

  // ================= spacer coupling =================
  const flOD = cp.flangeOD, pcd = 90, nB = 6, tFl = 13, tEl = 12, tSf = 10;
  const bh = ring6(nB, pcd);                                      // symmetric about z, so flangeX "extra" mapping is safe
  const holes = (d) => bh.map(h => ({ y: h.y, z: h.z, d }));
  const hub = (xFace, dir, bore, bodyOD, bodyLen, mat, kb, kd) => {       // flange face at xFace, hub body runs away from the spacer (dir = -1 pump, +1 motor)
    const g = new THREE.Group();
    const x0 = dir < 0 ? xFace - tFl : xFace;
    g.add(keyedX(x0, tFl, flOD, bore + 0.2, kb + 0.2, kd, mat, holes(8.6)));
    const b0 = dir < 0 ? xFace - tFl - bodyLen : xFace + tFl, b1 = b0 + bodyLen, ri = bore / 2 + 0.1, ro = bodyOD / 2;
    g.add(keyedX(b0 + 0.05, bodyLen - 0.1, bodyOD, bore + 0.2, kb + 0.2, kd, mat, [], 1.2));
    const gx = (b0 + b1) / 2;                                     // grub screw (socket set screw) over the key, on top
    g.add(rod([gx, ri + kd + 0.4, 0], [gx, ro + 0.6, 0], 3, M.black, 12));
    return g;
  };
  const pumpHubLen = xP - st.shaftEndX0 - 2 - tFl;                // hub sits on shaft x=337..385
  P.push(part({ spin: true, id: 'drive-bolts-p', name: 'Coupling bolt M8 x 45, pump side', qty: nB, material: 'Steel 8.8, zinc plated', spec: 'M8 x 45 hex head on PCD 90', ex: [-220, CY, 0],
    obj: (() => { const g = new THREE.Group(); for (const h of bh) { const b = hexBolt(8, 45, '-x'); b.position.set(xP - tFl - 0.2, h.y, h.z); g.add(b); } return g; })() }));
  P.push(part({ spin: true, id: 'drive-hub-pump', name: 'Coupling hub, pump side', material: 'Steel C45', spec: `bore ${pu.d} H7 with keyway 8 JS9, flange OD ${flOD}, M6 set screw`, ex: [-150, CY, 0],
    obj: hub(xP, -1, pu.d, 44, pumpHubLen, M.steel, 8, 3.8) }));
  P.push(part({ spin: true, id: 'drive-element-p', name: 'Flexible element, pump side', material: 'Polyurethane', spec: `OD 100 x ID 46 x ${tEl}`, ex: [-80, CY, 0],
    obj: flangeX(xP + 0.2, tEl - 0.4, 100, 46, null, M.elastomerOrange, holes(8.6)) }));
  const sp = new THREE.Group(); const s0 = xP + tEl, s1 = xM - tEl;   // spacer 397..473
  sp.add(flangeX(s0, tSf, flOD, 44, null, M.steel, holes(8.6))); sp.add(flangeX(s1 - tSf, tSf, flOD, 44, null, M.steel, holes(8.6)));
  sp.add(latheX([[s0 + tSf, 22], [s0 + tSf, 30], [s1 - tSf, 30], [s1 - tSf, 22]], M.steel, { seg: 48 }));
  P.push(part({ spin: true, id: 'drive-spacer', name: 'Drop-out spacer', material: 'Steel C45', spec: `fills the ${pu.x} mm gap between shaft ends so the pump rotating unit pulls out without moving the motor`, std: 'ISO 2858 (spacer gap x = 100)', ex: [0, CY, 0], obj: sp }));
  const nutSet = (x, ax) => { const g = new THREE.Group(); for (const h of bh) { const n = hexNut(8, ax); n.position.set(x, h.y, h.z); g.add(n); } return g; };
  P.push(part({ spin: true, id: 'drive-nuts-p', name: 'Self-locking nut M8, pump side', qty: nB, material: 'Steel class 8, zinc plated', spec: 'M8 prevailing-torque nut, behind the spacer flange', ex: [-14, CY + 118, 0], obj: nutSet(s0 + tSf + 0.2, 'x') }));
  P.push(part({ spin: true, id: 'drive-nuts-m', name: 'Self-locking nut M8, motor side', qty: nB, material: 'Steel class 8, zinc plated', spec: 'M8 prevailing-torque nut, behind the spacer flange', ex: [14, CY + 118, 0], obj: nutSet(s1 - tSf - 0.2, '-x') }));
  P.push(part({ spin: true, id: 'drive-element-m', name: 'Flexible element, motor side', material: 'Polyurethane', spec: `OD 100 x ID 46 x ${tEl}`, ex: [80, CY, 0],
    obj: flangeX(s1 + 0.2, tEl - 0.4, 100, 46, null, M.elastomerOrange, holes(8.6)) }));
  P.push(part({ spin: true, id: 'drive-hub-motor', name: 'Coupling hub, motor side', material: 'Steel C45', spec: `bore ${mo.D} H7 with keyway ${mo.F} JS9, flange OD ${flOD}, M8 set screw`, ex: [150, CY, 0],
    obj: hub(xM, 1, mo.D, 62, 35, M.steel, mo.F, 4.6) }));
  P.push(part({ spin: true, id: 'drive-bolts-m', name: 'Coupling bolt M8 x 45, motor side', qty: nB, material: 'Steel 8.8, zinc plated', spec: 'M8 x 45 hex head on PCD 90', ex: [220, CY, 0],
    obj: (() => { const g = new THREE.Group(); for (const h of bh) { const b = hexBolt(8, 45, 'x'); b.position.set(xM + tFl + 0.2, h.y, h.z); g.add(b); } return g; })() }));

  // ================= coupling guard =================
  const gx0 = st.shaftEndX0 + 3, gx1 = mo.shoulderX - 3, gri = 75, gro = 77, footW = 28;   // 338..562
  const hw = 20, xm = (gx0 + gx1) / 2, jy0 = -6;                  // joint line just below shaft centre
  const hoop = (a, b, t0, t1, seg, ri = gri, ro = gro) => new THREE.Mesh(sweepGeo([[a, ri], [a, ro], [b, ro], [b, ri]], { t0, t1, seg }), M.safety);
  // cover: slotted arch with skirts lapping outside the base plates, hinge knuckles on -Z, two screws on +Z
  const cover = new THREE.Group();
  cover.add(hoop(gx0, gx0 + hw, -Math.PI / 2, Math.PI / 2, 40)); cover.add(hoop(xm - hw / 2, xm + hw / 2, -Math.PI / 2, Math.PI / 2, 40)); cover.add(hoop(gx1 - hw, gx1, -Math.PI / 2, Math.PI / 2, 40));
  for (let i = 0; i < 9; i++) { const c = (-80 + i * 20) * Math.PI / 180, h = 6.5 * Math.PI / 180;   // slats = slotted sheet between hoops
    cover.add(hoop(gx0 + hw, xm - hw / 2, c - h, c + h, 3)); cover.add(hoop(xm + hw / 2, gx1 - hw, c - h, c + h, 3)); }
  const skirtH = 30, cvScrews = [];
  for (const s of [-1, 1]) cover.add(box(gx1 - gx0, skirtH, 2, M.safety, xm, -skirtH / 2 + 0.2, s * (gro + 1.3)));
  for (const x of [gx0 + 30, xm, gx1 - 30]) cover.add(rod([x - 14, jy0 - 8, -(gro + 5.6)], [x + 14, jy0 - 8, -(gro + 5.6)], 3.2, M.safety, 12));   // cover hinge knuckles
  // base: two side plates with folded feet, hinge knuckles and pin, captive-nut tabs for the cover screws
  const gbase = new THREE.Group(), gBolts = [];
  for (const s of [-1, 1]) {
    gbase.add(box(gx1 - gx0, jy0 - topY - 2.6, gro - gri, M.safety, xm, (jy0 + topY + 2.6) / 2, s * (gri + gro) / 2));
    const z0 = s > 0 ? gro : -gro - footW, z1 = z0 + footW;
    const hs = [gx0 + 15, gx1 - 15].map(x => ({ x, z: s * (gro + footW / 2), d: 9 })); gBolts.push(...hs);
    gbase.add(plateY(gx0, gx1, z0, z1, topY + 2.5, 2.5, hs, M.safety));
  }
  for (const x of [gx0 + 62, gx1 - 62]) gbase.add(rod([x - 16, jy0 - 8, -(gro + 5.6)], [x + 16, jy0 - 8, -(gro + 5.6)], 3.2, M.safety, 12));        // base hinge knuckles
  const hingePin = rod([gx0 + 12, jy0 - 8, -(gro + 5.6)], [gx1 - 12, jy0 - 8, -(gro + 5.6)], 1.6, M.steel, 10);
  for (const x of [gx0 + 40, gx1 - 40]) { const b = hexBolt(6, 10, 'z'); b.position.set(x, -18, gro + 2.4); cvScrews.push(b); }
  P.push(part({ id: 'drive-guard-screws', name: 'Guard cover screw M6 x 10', qty: 2, material: 'Stainless steel A2', spec: 'M6 x 10 hex head into captive nuts; undo two screws and the cover swings open on its hinge', ex: [0, 640, 90],
    obj: (() => { const g = new THREE.Group(); cvScrews.forEach(b => g.add(b)); return g; })() }));
  P.push(part({ id: 'drive-guard-cover', name: 'Coupling guard cover, hinged', material: 'Sheet steel 2 mm, galvanised', spec: `slotted arch R${gri} inside, ${gx1 - gx0} long, ${gri - flOD / 2} mm clear of the coupling; slots under 8 mm wide for finger safety (illustrative)`, ex: [0, 640, 0], obj: cover }));
  P.push(part({ id: 'drive-guard-pin', name: 'Guard hinge pin', material: 'Stainless steel', spec: `dia 3 x ${gx1 - gx0 - 24}`, ex: [-260, 500, 0], obj: hingePin }));
  P.push(part({ id: 'drive-guard-bolts', name: 'Guard base screw M8 x 16', qty: 4, material: 'Steel 8.8, zinc plated', spec: 'M8 x 16 hex head', ex: [0, 470, 0],
    obj: (() => { const g = new THREE.Group(); for (const h of gBolts) { const b = hexBolt(8, 16, 'y'); b.position.set(h.x, topY + 2.6, h.z); g.add(b); } return g; })() }));
  P.push(part({ id: 'drive-guard-base', name: 'Coupling guard base', material: 'Sheet steel 2 mm, galvanised', spec: 'two side plates with folded feet and hinge knuckles, fixed to the baseplate deck', ex: [0, 420, 0], obj: gbase }));

  // ================= hold-down hardware (above the baseplate in the list so numbering follows strip-down) =================
  const footTopPump = topY + 14, footTopSupport = topY + 12, footTopMotor = -mo.H + 14;   // ASSUMED foot thicknesses (check against wetend/frame/motor)
  const pumpHoles = []; for (const x of st.casingFootHoleX) for (const s of [-1, 1]) pumpHoles.push({ x, z: s * pu.n2 / 2 });
  const supHoles = [-1, 1].map(s => ({ x: st.supportFootX, z: s * pu.n3 / 2 }));
  const motHoles = []; for (const x of [mo.footHole1X, mo.footHole2X]) for (const s of [-1, 1]) motHoles.push({ x, z: s * mo.A / 2 });
  const boltSet = (hs, d, len, yTop) => { const g = new THREE.Group(); for (const h of hs) { const w = washer(d, 'y'); w.position.set(h.x, yTop, h.z); g.add(w); const b = hexBolt(d, len, 'y'); b.position.set(h.x, yTop + d * 0.15 + 0.1, h.z); g.add(b); } return g; };
  P.push(part({ id: 'drive-pump-bolts', name: 'Pump hold-down bolt M12 x 30 + washer', qty: 4, material: 'Steel 8.8', spec: `M12 at ${pu.m2} x ${pu.n2} centres, foot holes dia ${pu.s1}`, std: 'ISO 2858 (hole positions m2, n2)', ex: [0, 150, 0], obj: boltSet(pumpHoles, 12, 28, footTopPump) }));
  P.push(part({ id: 'drive-support-bolts', name: 'Support foot bolt M12 x 30 + washer', qty: 2, material: 'Steel 8.8', spec: `M12 at ${pu.n3} centres, x = ${pu.w} (w, datum assumed)`, std: 'ISO 2858 (hole spacing n3)', ex: [0, 150, 0], obj: boltSet(supHoles, 12, 26, footTopSupport) }));
  P.push(part({ id: 'drive-motor-bolts', name: 'Motor hold-down bolt M10 x 55 + washer', qty: 4, material: 'Steel 8.8', spec: `M10 at A ${mo.A} x B ${mo.B}, foot holes K ${mo.K}`, std: 'IEC 60072-1 (132S foot pattern A, B, K)', ex: [0, 190, 0], obj: boltSet(motHoles, 10, 55, footTopMotor) }));
  const shimT = 2, riserTop = -mo.H - shimT;
  P.push(part({ id: 'drive-shims', name: 'Motor shim pack, U-slotted', qty: 4, material: 'Brass shim, 2 mm pack', spec: '50 x 50 with 12 mm open slot: slides in around the bolt without lifting the motor right off; leaves 0.05 to 1.0 mm', ex: [0, -90, 0],
    obj: (() => { const g = new THREE.Group(); for (const h of motHoles) { const s = Math.sign(h.z), zo = h.z + s * 25, zi = h.z - s * 25, pts = [[h.x - 25, zi], [h.x + 25, zi], [h.x + 25, zo], [h.x + 6, zo]];
      for (let i = 0; i <= 8; i++) { const a = i * Math.PI / 8; pts.push([h.x + 6 * Math.cos(a), h.z - s * 6 * Math.sin(a)]); } pts.push([h.x - 6, zo]);
      for (let k = 0; k < 3; k++) g.add(plateP(pts, -mo.H - 0.05 - k * 0.65, 0.55, null, M.brass)); } return g; })() }));
  P.push(part({ id: 'drive-risers', name: 'Motor riser block', qty: 2, material: 'Steel S275, machined', spec: `${mo.riser} mm rise less shim pack: lifts 132 mm motor centre to the pump's ${pu.h1} mm`, ex: [0, -170, 0],
    obj: (() => { const g = new THREE.Group(); for (const s of [-1, 1]) g.add(plateY(mo.footHole1X - 30, mo.footHole2X + 30, s * mo.A / 2 - 30, s * mo.A / 2 + 30, riserTop - 0.1, riserTop - topY - 0.3, motHoles.filter(h => Math.sign(h.z) === s).map(h => ({ ...h, d: 11.5 })), M.castRaw)); return g; })() }));

  // ================= baseplate (one welded fabrication) =================
  const B = new THREE.Group(), x0 = bp.x0, x1 = bp.x1, hw2 = bp.width / 2, yB = topY - bp.height, tw = 6, tf = 8, fw = 50, padT = 16, padBot = topY - padT;
  const fx = [x0 + 80, (x0 + x1) / 2, x1 - 80];                    // foundation bolt stations
  for (const s of [-1, 1]) {
    const web = new THREE.Shape(); web.moveTo(x0, yB); web.lineTo(x1, yB); web.lineTo(x1, topY); web.lineTo(x0, topY); web.closePath();
    for (const lx of [x0 + 220, x1 - 220]) { const h = new THREE.Path(); h.absarc(lx, topY - 45, 16, 0, Math.PI * 2, true); web.holes.push(h); }   // lifting holes
    const wm = prism(web, tw, M.base, 0, 24); wm.geometry.translate(0, 0, s > 0 ? hw2 - tw : -hw2); B.add(wm);
    const za = s > 0 ? hw2 - fw : -hw2 + tw + 0.01, zb = s > 0 ? hw2 - tw - 0.01 : -hw2 + fw;
    B.add(plateY(x0, x1, za, zb, topY, tf, null, M.base));                                                          // top flange
    B.add(plateY(x0, x1, za, zb, yB + tf, tf, fx.map(x => ({ x, z: s * (hw2 - fw / 2 - 3), d: bp.foundationHoleD })), M.base));   // bottom flange with foundation holes
  }
  const zIn = hw2 - tw - 0.2, cTop = padBot, cBot = yB + tf + 0.2;
  for (const xc of [x0 + 25.2, x1 - 25.2, st.casingFootHoleX[0], st.casingFootHoleX[1] , st.supportFootX, mo.footHole1X, mo.footHole2X]) B.add(crossC(xc, cTop, cBot, zIn, M.base, xc > x1 - 60 ? -1 : 1));
  // machined pads
  for (const s of [-1, 1]) B.add(plateY(st.casingFootHoleX[0] - 28, st.casingFootHoleX[1] + 28, s * pu.n2 / 2 - 32, s * pu.n2 / 2 + 32, topY, padT, pumpHoles.filter(h => Math.sign(h.z) === s).map(h => ({ ...h, d: 12.2 })), M.castRaw));
  B.add(plateY(st.supportFootX - 28, st.supportFootX + 28, -pu.n3 / 2 - 30, pu.n3 / 2 + 30, topY, padT, supHoles.map(h => ({ ...h, d: 12.2 })), M.castRaw));
  for (const s of [-1, 1]) B.add(plateY(mo.footHole1X - 38, mo.footHole2X + 38, s * mo.A / 2 - 38, s * mo.A / 2 + 38, topY, padT, motHoles.filter(h => Math.sign(h.z) === s).map(h => ({ ...h, d: 10.2 })), M.castRaw));
  // deck plate under the coupling (guard fixing) on its own short cross member
  const dz = hw2 - fw - 0.3; B.add(plateY(gx0 - 12, gx1 + 12, -dz, dz, topY, 6, [...gBolts.map(h => ({ ...h, d: 8.2 })), { x: xm - 75, z: 0, d: 50 }, { x: xm + 75, z: 0, d: 50 }, ...[-1, 1].flatMap(a => [-1, 1].map(b => ({ x: xm + a * 105, z: b * 125, d: 10 })))], M.base));
  B.add(crossC(xm, topY - 6, cBot, dz, M.base));
  // jacking lugs for motor alignment + earthing boss
  const jack = { '1': new THREE.Group(), '-1': new THREE.Group() }, jy = -mo.H + 7, lugZ0 = hw2 - 34, lugT = 12;
  for (const h of motHoles) { const s = Math.sign(h.z);
    const sh = new THREE.Shape(); sh.moveTo(h.x - 12, topY); sh.lineTo(h.x + 12, topY); sh.lineTo(h.x + 12, jy + 14); sh.lineTo(h.x - 12, jy + 14); sh.closePath();
    const hp = new THREE.Path(); hp.absarc(h.x, jy, 5.1, 0, Math.PI * 2, true); sh.holes.push(hp);
    const lug = prism(sh, lugT, M.base, 0, 16); lug.geometry.translate(0, 0, s > 0 ? lugZ0 : -lugZ0 - lugT); B.add(lug);
    const zOut = s * (lugZ0 + lugT + 0.1); const n = hexNut(10, s > 0 ? 'z' : '-z'); n.position.set(h.x, jy, zOut); jack[s].add(n);
    const b = hexBolt(10, 62, s > 0 ? 'z' : '-z'); b.position.set(h.x, jy, zOut + s * 12); jack[s].add(b);
  }
  B.add(rod([x0 + 40, topY - 50, hw2], [x0 + 40, topY - 50, hw2 + 8], 12, M.brass, 20));
  B.add((() => { const b = hexBolt(8, 12, 'z', M.brass); b.position.set(x0 + 40, topY - 50, hw2 + 8.1); return b; })());
  // drip tray under the seal area, welded between the top flanges, with drain socket
  const tx0 = st.casingFootHoleX[1] + 33, tx1 = st.supportFootX - 33, tz = hw2 - fw - 0.4, tyT = topY - 1, tD = 24, tt = 2.5;
  { const sh = new THREE.Shape(); sh.moveTo(-tz, tyT); sh.lineTo(-tz, tyT - tD); sh.lineTo(tz, tyT - tD); sh.lineTo(tz, tyT); sh.lineTo(tz - tt, tyT); sh.lineTo(tz - tt, tyT - tD + tt); sh.lineTo(-tz + tt, tyT - tD + tt); sh.lineTo(-tz + tt, tyT); sh.closePath();
    const m = prism(sh, tx1 - tx0 - 2 * tt - 0.2, M.base, 0, 4); m.geometry.rotateY(Math.PI / 2); m.geometry.translate(tx0 + tt + 0.1, 0, 0); m.geometry.scale(1, 1, -1); m.geometry.index ? m.geometry.setIndex(Array.from(m.geometry.index.array).reverse()) : flipTris(m.geometry); m.geometry.computeVertexNormals(); B.add(m);
    for (const x of [tx0, tx1 - tt]) B.add(box(tt, tD, 2 * tz, M.base, x + tt / 2, tyT - tD / 2, 0)); }
  const drainX = (tx0 + tx1) / 2, drainZ = tz - 30, dyT = tyT - tD;
  B.add(new THREE.Mesh(sweepGeoY(drainX, drainZ, [[dyT - 14, 8], [dyT - 14, 13], [dyT - 0.1, 13], [dyT - 0.1, 8]]), M.base));     // drain socket G1/2 (hollow)
  // lifting lugs, one near each corner, outside the webs
  for (const s of [-1, 1]) for (const lx of [x0 + 150, x1 - 150]) { const sh = new THREE.Shape(); sh.moveTo(lx - 34, topY - 70); sh.lineTo(lx + 34, topY - 70); sh.lineTo(lx + 34, topY - 22); sh.absarc(lx, topY - 22, 34, 0, Math.PI, false); sh.closePath();
    const h = new THREE.Path(); h.absarc(lx, topY - 20, 14, 0, Math.PI * 2, true); sh.holes.push(h); const m = prism(sh, 10, M.base, 0, 20); m.geometry.translate(0, 0, s > 0 ? hw2 + 0.1 : -hw2 - 10.1); B.add(m); }
  // second earth boss near the motor (for the bonding strap)
  const ebx = mo.footHole1X - 60, eby = topY - 30;
  B.add(rod([ebx, eby, hw2], [ebx, eby, hw2 + 8], 12, M.brass, 20));
  P.push(part({ id: 'drive-earth-strap', name: 'Earth bonding strap', material: 'Tinned copper braid 16 mm2, crimped lugs', spec: 'bonds the motor frame earth stud to the baseplate earth boss; M6 and M8 fixings', ex: [300, 40, 230],
    obj: (() => { const g = new THREE.Group(), cu = M.copper, ms = [mo.footHole1X - 10, -mo.H + 60, 103], pts = [ms, [ms[0] - 8, ms[1] - 6, 150], [ebx + 4, eby + 40, hw2 + 16], [ebx, eby, hw2 + 10.5]];
      for (let i = 0; i < 3; i++) g.add(rod(pts[i], pts[i + 1], 3, cu, 10)); for (const p of pts.slice(1, 3)) { const k = new THREE.Mesh(new THREE.SphereGeometry(3, 10, 8), cu); k.position.set(...p); g.add(k); }
      const lug = new THREE.Mesh(new THREE.CylinderGeometry(8, 8, 1.5, 20), M.aluminium); lug.rotation.x = Math.PI / 2; lug.position.set(ebx, eby, hw2 + 8.9); g.add(lug);
      const b = hexBolt(8, 12, 'z', M.brass); b.position.set(ebx, eby, hw2 + 9.8); g.add(b); return g; })() }));
  P.push(part({ id: 'drive-dowels', name: 'Pump foot dowel pin', qty: 2, material: 'Hardened steel, ISO 8734 style', spec: 'dia 8 x 30, fitted after final alignment so the pump goes back in the same place', ex: [0, 215, 0],
    obj: (() => { const g = new THREE.Group(); for (const s of [-1, 1]) g.add(rod([0, topY - 15, s * pu.n2 / 2], [0, footTopPump + 1.5, s * pu.n2 / 2], 4, M.steel, 14)); return g; })() }));
  for (const s of [1, -1]) P.push(part({ id: s > 0 ? 'drive-jacking-a' : 'drive-jacking-b', name: `Motor jacking screw M10 x 60 + locknut, ${s > 0 ? 'near' : 'far'} side`, qty: 2, material: 'Steel 8.8', spec: 'bears on the motor foot edge to nudge the motor sideways during alignment; backed off and locked afterwards', ex: [0, -40, s * 130], obj: jack[s] }));
  P.push(part({ id: 'drive-tray-plug', name: 'Drip tray drain plug G1/2', material: 'Brass', spec: 'G1/2 hex plug; remove to pipe seal leakage to drain', ex: [0, -330, 0],
    obj: (() => { const g = new THREE.Group(); const p = hexBolt(12, 10, '-y', M.brass); p.position.set(drainX, dyT - 14.1, drainZ); g.add(p); return g; })() }));
  P.push(part({ id: 'drive-baseplate', name: 'Baseplate', material: 'Fabricated steel S275, hot-dip galvanised', spec: `${x1 - x0} x ${bp.width} x ${bp.height}; 100 x 50 channels, machined pump and motor pads, drip tray with drain socket, lifting lugs, jacking lugs, grout and vent holes, earth bosses`, ex: [0, -280, 0], obj: B }));
  const yF = yB + tf, groutT = 25, plTop = yB - groutT, plH = 220, anch = []; for (const x of fx) for (const s of [-1, 1]) anch.push({ x, z: s * (hw2 - fw / 2 - 3) });
  const pk = anch.map(h => ({ x0: h.x + 24, x1: h.x + 74, z0: h.z - 19, z1: h.z + 19 }));
  P.push(part({ id: 'drive-packers', name: 'Levelling packer set', qty: 6, material: 'Steel flat packers and shims', spec: `50 x 38, made up to ${groutT} mm beside each anchor; the baseplate is levelled on these before grouting`, ex: [0, -345, 0],
    obj: (() => { const g = new THREE.Group(); for (const p of pk) { g.add(box(50, 15.8, 38, M.steelDark, (p.x0 + p.x1) / 2, plTop + 8, (p.z0 + p.z1) / 2)); g.add(box(50, 5.8, 38, M.steel, (p.x0 + p.x1) / 2, plTop + 19, (p.z0 + p.z1) / 2)); g.add(box(50, 2.8, 38, M.brass, (p.x0 + p.x1) / 2, plTop + 23.5, (p.z0 + p.z1) / 2)); } return g; })() }));
  const concrete = new THREE.MeshStandardMaterial({ color: '#cfcdc6', metalness: 0, roughness: 0.95 }); concrete.name = 'concrete';
  const groutM = new THREE.MeshStandardMaterial({ color: '#9f9c93', metalness: 0, roughness: 0.9 }); groutM.name = 'grout';
  const gm = 18, rect = (a, c, e, f) => [[a, e], [c, e], [c, f], [a, f]];
  P.push(part({ id: 'drive-grout', name: 'Grout bed', material: 'Non-shrink cementitious grout', spec: `${groutT} mm nominal under the baseplate, poured after levelling and anchor tightening`, ex: [0, -410, 0],
    obj: plateP(rect(x0 - gm, x1 + gm, -hw2 - gm, hw2 + gm), yB - 0.15, groutT - 0.3, pk.map(p => rect(p.x0 - 0.3, p.x1 + 0.3, p.z0 - 0.3, p.z1 + 0.3)), groutM, anch.map(h => ({ ...h, d: 17 }))) }));
  P.push(part({ id: 'drive-foundation', name: 'Foundation anchor M16', qty: 6, material: 'Steel 8.8, galvanised', spec: `M16 x 220 stud, nut, washer and anchor plate, set in pockets in the plinth; baseplate holes dia ${bp.foundationHoleD}`, ex: [0, -480, 0],
    obj: (() => { const g = new THREE.Group(); for (const { x, z } of anch) {
      const a = stud(16, 220, 'y'); a.position.set(x, yF - 185, z); g.add(a); const w = washer(16, 'y'); w.position.set(x, yF + 0.1, z); g.add(w); const n = hexNut(16, 'y'); n.position.set(x, yF + 2.6, z); g.add(n);
      g.add(plateY(x - 28, x + 28, z - 28, z + 28, yF - 160, 8, [{ x, z, d: 16.4 }], M.steelDark)); const n2 = hexNut(16, '-y'); n2.position.set(x, yF - 168.1, z); g.add(n2); }
      return g; })() }));
  const pm = 50;
  P.push(part({ id: 'drive-plinth', name: 'Concrete plinth', material: 'Concrete C30', spec: `${x1 - x0 + 2 * pm} x ${bp.width + 2 * pm} x ${plH}, six dia 90 anchor pockets grouted after the set is levelled`, ex: [0, -640, 0],
    obj: plateP(rect(x0 - pm, x1 + pm, -hw2 - pm, hw2 + pm), plTop - 0.1, plH, null, concrete, anch.map(h => ({ ...h, d: 90 }))) }));
  return P;
}
