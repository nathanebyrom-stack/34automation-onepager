// Electric motor: TEFC squirrel-cage induction motor, IEC 60072-1 frame 132S, foot mounted (IM B3).
// Frame sizes H, A, B, C, K, D, E from dims.json `motor` (IEC 60072-1). All internal geometry is illustrative.
import { THREE, MAT, mergeGeometries, latheX, ringX, steppedShaftX, prism, flangeX, box, rod, hexBolt, hexNut, circleX, keyX, part } from '../lib.js';

export const sub = { id: 'motor', name: 'Electric motor IEC 132S', offset: [900, 0, 0] };

const TAU = Math.PI * 2;
const grp = (...o) => { const g = new THREE.Group(); o.forEach(m => g.add(m)); return g; };
const merged = (geos, mat) => new THREE.Mesh(mergeGeometries(geos.map(g => g.index ? g.toNonIndexed() : g)), mat);
function boxGeo(w, h, d, x, y, z) { const g = new THREE.BoxGeometry(w, h, d); g.translate(x, y, z); return g; }
/** deep-groove ball bearing about X, centred at xc, with real raceway grooves; a ball sits on the z=0 section plane */
function bearing(xc, d, D, B, nBalls, M) {
  const g = new THREE.Group(), sec = (D - d) / 2, t = sec * 0.3, pr = (D + d) / 4, br = sec * 0.3, rg = br * 1.04, x0 = xc - B / 2, x1 = xc + B / 2, c = 1;
  const ri = d / 2 + 0.06, Ri = d / 2 + t, Ro = D / 2 - t, w = Math.sqrt(rg * rg - (pr - Ri) * (pr - Ri)), n = 8;
  const inner = [[x1, ri], [x0, ri], [x0, Ri - c], [x0 + c, Ri]], outer = [[x0, D / 2 - c], [x0 + c, D / 2], [x1 - c, D / 2], [x1, D / 2 - c], [x1, Ro + c], [x1 - c, Ro]];
  for (let k = 0; k <= n; k++) { const u = -w + 2 * w * k / n; inner.push([xc + u, pr - Math.sqrt(rg * rg - u * u)]); }
  inner.push([x1 - c, Ri], [x1, Ri - c]);
  for (let k = 0; k <= n; k++) { const u = w - 2 * w * k / n; outer.push([xc + u, pr + Math.sqrt(rg * rg - u * u)]); }
  outer.push([x0 + c, Ro], [x0, Ro + c]);
  const innerM = latheX(inner, M.steel, { seg: 48, smooth: 35 }); g.add(innerM); g.add(latheX(outer, M.steel, { seg: 48, smooth: 35 }));
  const roll = new THREE.Group(); g.add(roll);
  const sg = new THREE.SphereGeometry(br, 18, 12);
  for (let i = 0; i < nBalls; i++) { const a = i * TAU / nBalls; const b = new THREE.Mesh(sg, M.steel); b.position.set(xc, Math.cos(a) * pr, Math.sin(a) * pr); roll.add(b); }
  for (const s of [-1, 1]) roll.add(ringX(xc + s * (br + 0.5) - 0.5, xc + s * (br + 0.5) + 0.5, pr - 1.6, pr + 1.6, M.brass, 0, 48));   // cage side rings
  g.userData.spinChildren = [{ obj: innerM, ratio: 1 }, { obj: roll, ratio: 0.4 }];
  return g;
}

export function build(D) {
  const M = MAT(), m = D.motor, P = [];
  const X0 = m.shaftEndX, XS = m.shoulderX;             // 485, 565
  const FX0 = XS + 47, FX1 = FX0 + 256;                 // stator frame 612 .. 868
  const XE = X0 + m.L;                                  // 950 overall end
  const H = m.H, zF = m.A / 2;                          // 132, 108
  const rBore = 100, rShell = 108, rFin = 125, rCowl = m.AC / 2;   // 131
  const brgDE = { x: XS + 25, d: 40, D: 90, B: 23 }, brgNDE = { x: FX1 + 20, d: 40, D: 80, B: 18 };   // 6308 / 6208
  const coreX0 = FX0 + 48, coreX1 = FX1 - 48;           // 660 .. 820
  const paint = M.motorPaint, paintDk = M.motorPaint.clone(); paintDk.color.multiplyScalar(0.82); paintDk.name = 'motorPaintDark';
  const paper = M.plastic.clone(); paper.color.set('#d8cfa6'); paper.roughness = 0.8; paper.name = 'slotInsulation';
  const TX = 692;                                       // terminal box centre, over the drive-end winding so the leads come straight up
  const fanX0 = FX1 + 38.5, fanX1 = XE - 14;            // fan hub on the NDE shaft extension

  // ---------- shaft key ----------
  P.push(part({ id: 'motor-key', name: 'Motor shaft key', material: 'Steel C45', spec: `${m.F} x 8 x 70, form A`, std: 'DIN 6885', spin: true, ex: [-250, 45, 0],
    obj: keyX(X0 + m.E / 2, m.D / 2, m.F, 8, 70) }));

  // ---------- DE endshield bolts, endshield, bearing ----------
  P.push(part({ id: 'motor-de-bolts', name: 'DE endshield bolt M8 x 30', qty: 4, material: 'Steel 8.8, zinc plated', spec: 'M8 x 30 hex head', ex: [-240, 0, 0],
    obj: circleX(4, 213, FX0 - 14.2, () => hexBolt(8, 30, '-x'), Math.PI / 4) }));
  {
    const a = FX0;   // 612
    const body = latheX([[a - 42, 21], [a - 42, 56], [a - 28, 60], [a - 15, 99.8], [a + 6, 99.8], [a + 6, 93], [a - 10, 93], [a - 12, 90], [a - 19, 64], [a - 8, 64], [a - 8, 45.1], [a - 34.5, 45.1], [a - 34.5, 21]], paint, { seg: 72 });
    const rim = flangeX(a - 14, 13.8, 228, 199.2, { n: 4, pcd: 213, d: 9, phase: Math.PI / 4 }, paint);
    const ribs = []; for (let i = 0; i < 8; i++) { const r = new THREE.Shape(); r.moveTo(a - 41.5, 57); r.lineTo(a - 17, 96.5); r.lineTo(a - 25, 96.5); r.lineTo(a - 41.5, 62); r.closePath();
      const gg = new THREE.ExtrudeGeometry(r, { depth: 6, bevelEnabled: false }); gg.translate(0, 0, -3); gg.rotateX((i + 0.5) * TAU / 8); ribs.push(gg); }
    const plug = rod([a - 4, -99.5, 0], [a - 4, -104.5, 0], 3.2, M.plastic, 12);
    const sg = grp(body, rim, merged(ribs, paint)); const pl = grp(plug); pl.rotation.x = 0.2; sg.add(pl);
    P.push(part({ id: 'motor-de-shield', name: 'Drive-end endshield', material: 'Cast iron', spec: 'Bearing bore 90, spigot 200, 8 ribs, condensate drain plug', ex: [-185, 0, 0], obj: sg }));
    P.push(part({ id: 'motor-vring', name: 'V-ring shaft seal (DE)', material: 'NBR', spec: 'For 40 mm shaft, runs on the endshield face', spin: true, ex: [-215, 0, 0],
      obj: latheX([[a - 46.5, 20.05], [a - 46.5, 26], [a - 44.5, 26.5], [a - 42.2, 31], [a - 42.2, 29], [a - 44, 24], [a - 43, 20.05]], M.rubber, { seg: 48 }) }));
    const cap = grp(ringX(a - 7.8, a - 2, 25, 58, paint, 0.6, 48), circleX(3, 104, a - 2, () => hexBolt(5, 8, 'x'), 0.5));
    P.push(part({ id: 'motor-de-cap', name: 'DE inner bearing cap', material: 'Cast iron, 3 x M5 screws', spec: 'OD 116, bore 50; locates the fixed bearing', ex: [-60, 0, 0], obj: cap }));
  }
  const bDE = bearing(brgDE.x, brgDE.d, brgDE.D, brgDE.B, 8, M), bNDE = bearing(brgNDE.x, brgNDE.d, brgNDE.D, brgNDE.B, 9, M);
  P.push(part({ id: 'motor-de-bearing', name: 'DE ball bearing 6308', material: 'Bearing steel', spec: 'd 40 x D 90 x B 23 (bearing size choice illustrative)', std: 'ISO 15 (6308)', ex: [-105, 0, 0],
    obj: bDE, spinChildren: bDE.userData.spinChildren }));

  // ---------- shaft and rotor ----------
  const shaftG = new THREE.Group();
  {
    const rS = m.D / 2, k0 = X0 + 5, k1 = X0 + 75, kw = m.F + 0.2, kb = rS - 4.1;   // keyway 10 wide, sunk 4.1 below the surface
    shaftG.add(latheX([[X0, 0], [X0, rS - 1.2], [X0 + 1.2, rS], [k0 + 0.3, rS], [k0 + 0.3, 0]], M.steel, { seg: 48 }));
    const sh = new THREE.Shape(), a0 = Math.asin(kw / 2 / rS);
    sh.moveTo(kw / 2, kb); sh.lineTo(kw / 2, Math.cos(a0) * rS); sh.absarc(0, 0, rS, Math.PI / 2 - a0, Math.PI / 2 + a0 - TAU, true); sh.lineTo(-kw / 2, kb); sh.closePath();
    const ks = prism(sh, k1 - k0, M.steel, 0, 48); ks.geometry.rotateY(Math.PI / 2); ks.geometry.translate(k0, 0, 0); shaftG.add(ks);
    shaftG.add(steppedShaftX([[k1 - 0.3, XS, rS], [XS, brgDE.x + brgDE.B / 2, 20], [brgDE.x + brgDE.B / 2, brgNDE.x - brgNDE.B / 2, 23.9], [brgNDE.x - brgNDE.B / 2, brgNDE.x + brgNDE.B / 2, 20], [brgNDE.x + brgNDE.B / 2, XE - 8, 15]], M.steel, 0.01));
  }
  P.push(part({ id: 'motor-shaft', name: 'Motor shaft', material: 'Steel C45', spec: `Shaft end D ${m.D} x E ${m.E}, bearing seats 40`, std: 'IEC 60072-1 (shaft end D, E)', spin: true, ex: [0, 0, 0], obj: shaftG }));
  {
    const rR = 61.4, g = new THREE.Group();
    g.add(ringX(coreX0 + 2, coreX1 - 2, 24, rR, M.lamination, 0.6, 72));
    g.add(latheX([[coreX0 - 10, 44], [coreX0 - 10, 60], [coreX0 - 8, 62], [coreX0 + 1.8, 62], [coreX0 + 1.8, 44]], M.aluminium, { seg: 72 }));
    g.add(latheX([[coreX1 - 1.8, 44], [coreX1 - 1.8, 62], [coreX1 + 8, 62], [coreX1 + 10, 60], [coreX1 + 10, 44]], M.aluminium, { seg: 72 }));
    const nb = 28, skew = 0.12, bars = [], vanes = [];
    for (let i = 0; i < nb; i++) {
      const a0 = i * TAU / nb, a1 = a0 + skew, r = 62.3;
      const b = rod([coreX0 + 1, Math.cos(a0) * r, Math.sin(a0) * r], [coreX1 - 1, Math.cos(a1) * r, Math.sin(a1) * r], 0.7, M.aluminium, 8); b.updateMatrix();
      bars.push(b.geometry.clone().applyMatrix4(b.matrix));
    }
    for (let i = 0; i < 12; i++) for (const [xa, s] of [[coreX0 - 10, -1], [coreX1 + 10, 1]]) {   // cast-on balancing/cooling vanes on end rings
      const a = (i + 0.5) * TAU / 12, v = boxGeo(8, 12, 3, xa + s * 3.8, 53, 0); v.rotateX(a); vanes.push(v);
    }
    g.add(merged([...bars, ...vanes], M.aluminium));
    // balance weights: steel washers staked on two end-ring pips
    for (const [xa, s, ang] of [[coreX0 - 10, -1, 0.9], [coreX1 + 10, 1, 3.6]]) { const w = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 3, 16), M.steelDark); w.geometry.rotateZ(Math.PI / 2); w.geometry.translate(xa + s * 1.7, 46.5, 0); w.geometry.rotateX(ang); g.add(w); }
    P.push(part({ id: 'motor-rotor', name: 'Rotor (squirrel cage)', material: 'Electrical steel laminations, die-cast aluminium cage', spec: 'OD 125 x 156 long, 28 skewed bars, 1 mm air gap, balance weights on end rings', spin: true, ex: [0, 0, 0], obj: g }));
  }

  // ---------- NDE bearing, wave washer ----------
  P.push(part({ id: 'motor-nde-bearing', name: 'NDE ball bearing 6208', material: 'Bearing steel', spec: 'd 40 x D 80 x B 18 (bearing size choice illustrative)', std: 'ISO 15 (6208)', ex: [70, 0, 0],
    obj: bNDE, spinChildren: bNDE.userData.spinChildren }));
  {
    // wave (preload) washer: ring with 4 axial waves
    const x = brgNDE.x + brgNDE.B / 2 + 1.1, ri = 33, ro = 39.6, th = 0.5, amp = 0.55, n = 96, pos = [], idx = [];
    for (let j = 0; j <= n; j++) { const a = j * TAU / n, w = Math.sin(a * 4) * amp, c = Math.cos(a), s = Math.sin(a);
      for (const [dx, r] of [[-th / 2, ri], [-th / 2, ro], [th / 2, ro], [th / 2, ri]]) pos.push(x + w + dx, r * c, r * s); }
    for (let j = 0; j < n; j++) for (let k = 0; k < 4; k++) { const a = j * 4 + k, b = j * 4 + (k + 1) % 4, c = a + 4, d = b + 4; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    P.push(part({ id: 'motor-wave-washer', name: 'Wave washer (bearing preload)', material: 'Spring steel', spec: 'For 80 mm housing bore', ex: [95, 0, 0], obj: new THREE.Mesh(g, M.steelDark) }));
  }

  // ---------- stator frame (finned housing with feet) ----------
  {
    const g = new THREE.Group(), EYEX = FX1 - 34;
    const a = FX0 + 0.2, b = FX1 - 0.2;
    g.add(latheX([[a, rBore], [a, 114], [a + 12, 114], [a + 14, rShell], [b - 14, rShell], [b - 12, 114], [b, 114], [b, rBore]], paint, { seg: 96 }));
    const fins = [], nF = 44;
    const tipR = (ang) => Math.min(136, 123 / Math.max(Math.abs(Math.cos(ang)), Math.abs(Math.sin(ang))));   // fin tips lie on a rounded square, as on a cast frame
    const fin = (x0, x1, ang) => { const rt = tipR(ang), r0 = rShell - 2, t = Math.min(9, (x1 - x0) / 3), sh = new THREE.Shape();
      sh.moveTo(x0, r0); sh.lineTo(x1, r0); sh.lineTo(x1, r0 + 5); sh.lineTo(x1 - t, rt); sh.lineTo(x0 + t, rt); sh.lineTo(x0, r0 + 5); sh.closePath();
      const gg = new THREE.ExtrudeGeometry(sh, { depth: 3.4, bevelEnabled: false }); gg.translate(0, 0, -1.7); gg.rotateX(ang); fins.push(gg); };
    for (let i = 0; i < nF; i++) {
      const ang = (i + 0.5) * TAU / nF;                       // measured from +Y towards +Z
      const dTop = Math.min(ang, TAU - ang), dBot = Math.abs(ang - Math.PI);
      if (dBot < 0.6) continue;                                // feet zone
      if (dTop < 0.34) fin(TX + 66, FX1 - 14, ang);            // interrupted by the terminal box pad
      else fin(FX0 + 14, FX1 - 14, ang);
    }
    // terminal box pad on top, lifting-eye boss
    fins.push(boxGeo(128, 19, 70, TX, 112.5, 0));
    fins.push(boxGeo(22, 14, 22, EYEX, 112, 0));
    // feet webs
    for (const s of [-1, 1]) { fins.push(boxGeo(176, 62, 18, (m.footHole1X + m.footHole2X) / 2, -H + 14 + 30, s * 90));
      for (const xr of [m.footHole1X - 20, (m.footHole1X + m.footHole2X) / 2, m.footHole2X + 20]) fins.push(boxGeo(8, 40, 30, xr, -H + 33, s * 104)); }
    g.add(merged(fins, paint));
    for (const s of [-1, 1]) {   // foot rails with real K holes
      const x0 = m.footHole1X - 24, x1 = m.footHole2X + 24, z0 = s * zF - 22, z1 = s * zF + 20 * 1;
      const sh = new THREE.Shape(); const zi = Math.min(s * 78, s * (m.AB / 2)), zo = Math.max(s * 78, s * (m.AB / 2));
      sh.moveTo(x0, zi); sh.lineTo(x1, zi); sh.lineTo(x1, zo); sh.lineTo(x0, zo); sh.closePath();
      for (const hx of [m.footHole1X, m.footHole2X]) { const h = new THREE.Path(); h.absarc(hx, s * zF, m.K / 2, 0, TAU, true); sh.holes.push(h); }
      const ft = prism(sh, 14, paint, 0, 24); ft.geometry.rotateX(Math.PI / 2); ft.geometry.translate(0, -H + 14, 0); g.add(ft);
    }
    P.push(part({ id: 'motor-frame', name: 'Stator frame, finned, with feet', material: 'Cast iron', spec: `H ${m.H}, A ${m.A}, B ${m.B}, C ${m.C}, K ${m.K}; fins and length illustrative`, std: 'IEC 60072-1 frame 132S (H, A, B, C, K)', ex: [400, 0, 0], obj: g }));
  }

  // ---------- stator core and winding ----------
  const nSlots = 36, rTip = 63.5, rSlot = 82, rCore = 99.8;
  {
    const sh = new THREE.Shape(); sh.absarc(0, 0, rCore, 0, TAU, false);
    const h = new THREE.Path(), pitch = TAU / nSlots, sw = pitch * 0.42;
    for (let i = 0; i < nSlots; i++) {
      const c = -i * pitch;   // clockwise for a hole
      const pts = [[rTip, c + pitch / 2 - 0.001], [rTip, c + sw / 2 * 0.5], [rTip + 2, c + sw / 2 * 0.5], [rTip + 3.5, c + sw / 2], [rSlot, c + sw / 2 * 1.1], [rSlot, c - sw / 2 * 1.1], [rTip + 3.5, c - sw / 2], [rTip + 2, c - sw / 2 * 0.5], [rTip, c - sw / 2 * 0.5]];
      pts.forEach(([r, a], k) => { const x = Math.cos(a) * r, y = Math.sin(a) * r; (i === 0 && k === 0) ? h.moveTo(x, y) : h.lineTo(x, y); });
    }
    h.closePath(); sh.holes.push(h);
    const core = prism(sh, coreX1 - coreX0, M.lamination, 0, 64); core.geometry.rotateY(Math.PI / 2); core.geometry.translate(coreX0, 0, 0);
    P.push(part({ id: 'motor-stator-core', name: 'Stator core (lamination pack)', material: 'Electrical steel laminations', spec: 'OD 200 x bore 127 x 160 long, 36 slots', ex: [400, 0, 300], obj: core }));
    // winding: copper in slots + end-winding overhang rings
    const shapes = [];
    for (let i = 0; i < nSlots; i++) {
      const c = i * pitch, s = new THREE.Shape();
      const pts = [[rTip + 4, c - sw * 0.42], [rSlot - 0.5, c - sw * 0.5], [rSlot - 0.5, c + sw * 0.5], [rTip + 4, c + sw * 0.42]];
      pts.forEach(([r, a], k) => { const x = Math.cos(a) * r, y = Math.sin(a) * r; k === 0 ? s.moveTo(x, y) : s.lineTo(x, y); }); s.closePath(); shapes.push(s);
    }
    const g = new THREE.Group();
    const slots = new THREE.Mesh(new THREE.ExtrudeGeometry(shapes, { depth: coreX1 - coreX0 + 0.4, bevelEnabled: false }), M.copper); slots.geometry.rotateY(Math.PI / 2); slots.geometry.translate(coreX0 - 0.2, 0, 0); g.add(slots);
    // end windings: 36 individual coil ends each side (two-layer lap winding, coil span 8 slots), not a smooth ring
    const span = 8, coils = [];
    for (const [xe, dir] of [[coreX0, -1], [coreX1, 1]]) for (let i = 0; i < nSlots; i++) {
      const t0 = i * pitch, t1 = (i + span) * pitch, pts = [];
      const P5 = [[2, 68.5, 0], [-7, 68.5, 0], [-18, 70.5, 0.1], [-27, 75, 0.36], [-30.5, 80.5, 0.5], [-27, 85, 0.64], [-18, 87.5, 0.9], [-7, 79.5, 1], [2, 79.5, 1]];
      for (const [dx, r, u] of P5) { const t = t0 + (t1 - t0) * u; pts.push(new THREE.Vector3(Math.cos(t) * r, Math.sin(t) * r, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2).setX(xe - dir * dx)); }
      coils.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, false, 'centripetal'), 22, 2.7, 6, false));
    }
    g.add(merged(coils, M.copper));
    // six leads from the drive-end overhang up through the frame into the terminal box
    const leads = [];
    for (let i = 0; i < 6; i++) { const z = (i - 2.5) * 7.5, zt = (i % 2 ? 1 : -1) * 12, xt = TX + 8 - 24 + Math.floor(i / 2) * 24;
      const c = new THREE.CatmullRomCurve3([new THREE.Vector3(coreX0 - 26, 84, z), new THREE.Vector3(coreX0 - 22, 100, z), new THREE.Vector3(coreX0 - 16, 124, z), new THREE.Vector3(coreX0 - 4, 138, z * 0.8 + zt * 0.2), new THREE.Vector3(xt - 6, 141, zt + (zt > 0 ? 9 : -9)), new THREE.Vector3(xt, 141, zt + (zt > 0 ? 4 : -4))], false, 'centripetal');
      leads.push(new THREE.TubeGeometry(c, 28, 1.9, 6, false)); }
    g.add(merged(leads, M.plastic));
    P.push(part({ id: 'motor-stator-winding', name: 'Stator winding', material: 'Enamelled copper wire, class F insulation', spec: '36 coils, two-layer lap, span 8 slots; 6 leads to the terminal block', ex: [400, 0, 560], obj: g }));
    // slot liners: insulation paper standing 4 mm proud of the core at each end
    const liners = [];
    for (let i = 0; i < nSlots; i++) {
      const c = i * pitch, sl = new THREE.Shape(), hl = new THREE.Path();
      const o = [[rTip + 3.2, c - sw * 0.5], [rSlot - 0.05, c - sw * 0.6], [rSlot - 0.05, c + sw * 0.6], [rTip + 3.2, c + sw * 0.5]];
      const inn = [[rTip + 3.9, c - sw * 0.43], [rSlot - 0.45, c - sw * 0.51], [rSlot - 0.45, c + sw * 0.51], [rTip + 3.9, c + sw * 0.43]];
      o.forEach(([r, a], k) => { const x = Math.cos(a) * r, y = Math.sin(a) * r; k === 0 ? sl.moveTo(x, y) : sl.lineTo(x, y); }); sl.closePath();
      inn.slice().reverse().forEach(([r, a], k) => { const x = Math.cos(a) * r, y = Math.sin(a) * r; k === 0 ? hl.moveTo(x, y) : hl.lineTo(x, y); }); hl.closePath(); sl.holes.push(hl); liners.push(sl);
    }
    const lin = new THREE.Mesh(new THREE.ExtrudeGeometry(liners, { depth: coreX1 - coreX0 + 8, bevelEnabled: false }), paper); lin.geometry.rotateY(Math.PI / 2); lin.geometry.translate(coreX0 - 4, 0, 0);
    P.push(part({ id: 'motor-slot-liners', name: 'Slot liner (insulation paper)', qty: 36, material: 'Polyester film / aramid paper laminate', spec: '0.4 thick, 4 mm proud of the core each end', ex: [400, 0, 430], obj: lin }));
  }

  // ---------- terminal box ----------
  {
    const tx = TX, ty = 122.2, w = 124, d = 116, h = 56, wall = 4;
    const rect = (W, Dp, r = 6) => { const s = new THREE.Shape(), x = W / 2, y = Dp / 2; s.moveTo(-x + r, -y); s.lineTo(x - r, -y); s.absarc(x - r, -y + r, r, -Math.PI / 2, 0, false); s.lineTo(x, y - r); s.absarc(x - r, y - r, r, 0, Math.PI / 2, false); s.lineTo(-x + r, y); s.absarc(-x + r, y - r, r, Math.PI / 2, Math.PI, false); s.lineTo(-x, -y + r); s.absarc(-x + r, -y + r, r, Math.PI, 1.5 * Math.PI, false); return s; };
    const up = (mesh, y) => { mesh.geometry.rotateX(-Math.PI / 2); mesh.geometry.translate(tx, y, 0); return mesh; };   // shape XY -> XZ, extrude up
    const walls = rect(w, d); const hp = new THREE.Path(); const wi = w / 2 - wall, di = d / 2 - wall; hp.moveTo(-wi, -di); hp.lineTo(-wi, di); hp.lineTo(wi, di); hp.lineTo(wi, -di); hp.closePath(); walls.holes.push(hp);
    const base = grp(up(prism(rect(w, d), 5, paint, 0, 8), ty), up(prism(walls, h - 4.5, paint, 0, 8), ty + 4.5));
    // cable gland entry boss on +Z side
    base.add(rod([tx - 25, ty + 24, d / 2 - 1], [tx - 25, ty + 24, d / 2 + 6], 15, paint, 24));
    P.push(part({ id: 'motor-tbox-base', name: 'Terminal box base', material: 'Cast aluminium', spec: '124 x 116 x 56', ex: [400, 130, 0], obj: base }));
    const gland = new THREE.Group(), gy = ty + 24, gx = tx - 25, gz = d / 2 + 6.2;
    gland.add(rod([gx, gy, gz], [gx, gy, gz + 4], 11, M.plastic, 24));
    const hx1 = new THREE.Mesh(new THREE.CylinderGeometry(14, 14, 8, 6), M.plastic); hx1.rotation.x = Math.PI / 2; hx1.position.set(gx, gy, gz + 8); gland.add(hx1);
    gland.add(rod([gx, gy, gz + 12], [gx, gy, gz + 20], 10, M.plastic, 24));
    const hx2 = new THREE.Mesh(new THREE.CylinderGeometry(12.5, 11, 12, 6), M.plastic); hx2.rotation.x = Math.PI / 2; hx2.position.set(gx, gy, gz + 26); gland.add(hx2);
    P.push(part({ id: 'motor-cable-gland', name: 'Cable gland', material: 'Polyamide', spec: 'M25 x 1.5 (size illustrative)', ex: [400, 130, 90], obj: gland }));
    const tb = new THREE.Group(); tb.add(box(74, 12, 44, M.plastic, tx + 8, ty + 5.2 + 6, 0));
    for (let i = 0; i < 3; i++) tb.add(box(2.5, 8, 44, M.plastic, tx + 8 - 24 + i * 24 - 12, ty + 5.2 + 16, 0));
    tb.add(box(2.5, 8, 44, M.plastic, tx + 8 + 36, ty + 5.2 + 16, 0));
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const sx = tx + 8 - 24 + i * 24, sz = s * 12;
      tb.add(rod([sx, ty + 17.2, sz], [sx, ty + 31, sz], 2.5, M.brass, 12)); const n = hexNut(5, 'y', M.brass); n.position.set(sx, ty + 20, sz); tb.add(n); }
    for (let i = 0; i < 3; i++) tb.add(box(7, 1.2, 30, M.brass, tx + 8 - 24 + i * 24, ty + 19.4, 0));   // star/delta links
    P.push(part({ id: 'motor-terminal-block', name: 'Terminal block, 6 studs with links', material: 'Moulded insulator, brass studs', spec: '6 x M5 studs, links shown in delta', ex: [400, 200, 0], obj: tb }));
    const gk = rect(w, d); const gh = new THREE.Path(); gh.moveTo(-wi - 1, -di - 1); gh.lineTo(-wi - 1, di + 1); gh.lineTo(wi + 1, di + 1); gh.lineTo(wi + 1, -di - 1); gh.closePath(); gk.holes.push(gh);
    P.push(part({ id: 'motor-tbox-gasket', name: 'Terminal box lid gasket', material: 'Neoprene', spec: '1.5 thick', ex: [400, 265, 0], obj: up(prism(gk, 1.5, M.rubber, 0, 8), ty + h + 0.2) }));
    const lid = grp(up(prism(rect(w, d), 9, paint, 2, 8), ty + h + 1.9));
    P.push(part({ id: 'motor-tbox-lid', name: 'Terminal box lid', material: 'Cast aluminium', spec: '124 x 116', ex: [400, 310, 0], obj: lid }));
    const sc = new THREE.Group(); for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const b = hexBolt(5, 16, 'y'); b.position.set(tx + sx * (w / 2 - 9), ty + h + 11.1, sz * (d / 2 - 9)); sc.add(b); }
    P.push(part({ id: 'motor-tbox-screws', name: 'Lid screw M5 x 16', qty: 4, material: 'Steel, zinc plated', spec: 'M5 x 16', ex: [400, 360, 0], obj: sc }));
    // rating plate on the -Z wall of the box (blank)
    P.push(part({ id: 'motor-rating-plate', name: 'Rating plate (blank)', material: 'Aluminium', spec: '70 x 32 x 1', ex: [400, 130, -70], obj: box(70, 32, 1, M.aluminium, tx, ty + 26, -d / 2 - 0.7) }));
  }

  // ---------- lifting eye, earth stud ----------
  {
    const g = new THREE.Group(), ex0 = FX1 - 34, y0 = 119;
    g.add(rod([ex0, y0 - 10, 0], [ex0, y0 + 4, 0], 5, M.steelDark, 16)); const col = new THREE.Mesh(new THREE.CylinderGeometry(10, 10, 4, 24), M.steelDark); col.position.set(ex0, y0 + 2, 0); g.add(col);
    const eye = new THREE.Mesh(new THREE.TorusGeometry(13, 4.5, 14, 40), M.steelDark); eye.position.set(ex0, y0 + 19, 0); g.add(eye);
    P.push(part({ id: 'motor-lifting-eye', name: 'Lifting eye bolt', material: 'Forged steel', spec: 'M10 (size illustrative)', ex: [400, 110, 0], obj: g }));
    const e = new THREE.Group(); const b = hexBolt(6, 12, 'z', M.brass); b.position.set(m.footHole1X - 10, -H + 60, 99.3 + 1.2); e.add(b);
    const w = new THREE.Mesh(new THREE.CylinderGeometry(7, 7, 1, 20), M.brass); w.rotation.x = Math.PI / 2; w.position.set(m.footHole1X - 10, -H + 60, 99.7); e.add(w);
    P.push(part({ id: 'motor-earth-stud', name: 'Earth stud M6', material: 'Brass', spec: 'M6', ex: [400, 0, 70], obj: e }));
  }

  // ---------- NDE endshield, bolts ----------
  {
    const b = FX1;   // 868
    const body = latheX([[b + 37, 16], [b + 37, 50], [b + 30, 54], [b + 15, 99.8], [b - 6, 99.8], [b - 6, 93], [b + 10, 93], [b + 12, 90], [b + 19, 58], [b + 8, 58], [b + 8, 40.1], [b + 31, 40.1], [b + 31, 16]], paint, { seg: 72 });
    const rim = flangeX(b + 0.2, 13.8, 228, 199.2, { n: 4, pcd: 213, d: 9, phase: Math.PI / 4 }, paint);
    const pl = grp(rod([b + 4, -99.5, 0], [b + 4, -104.5, 0], 3.2, M.plastic, 12)); pl.rotation.x = 0.2;
    const cap = grp(ringX(b + 2, b + 7.8, 25, 52, paint, 0.6, 48), circleX(3, 92, b + 2, () => hexBolt(5, 8, '-x'), 0.5));
    P.push(part({ id: 'motor-nde-cap', name: 'NDE inner bearing cap', material: 'Cast iron, 3 x M5 screws', spec: 'OD 104, bore 50', ex: [40, 0, 0], obj: cap }));
    P.push(part({ id: 'motor-nde-shield', name: 'Non-drive-end endshield', material: 'Cast iron', spec: 'Bearing bore 80 (floating bearing seat), spigot 200, condensate drain plug', ex: [440, 0, 0], obj: grp(body, rim, pl) }));
    P.push(part({ id: 'motor-nde-bolts', name: 'NDE endshield bolt M8 x 30', qty: 4, material: 'Steel 8.8, zinc plated', spec: 'M8 x 30 hex head', ex: [475, 0, 0],
      obj: circleX(4, 213, b + 14.2, () => hexBolt(8, 30, 'x'), Math.PI / 4) }));
  }

  // ---------- fan, circlip, cowl ----------
  {
    const fx0 = fanX0, fx1 = fanX1;
    const g = new THREE.Group();
    g.add(latheX([[fx0, 15.1], [fx0, 26], [fx0 + 3, 26], [fx0 + 3, 106], [fx0 + 6, 106], [fx0 + 6, 30], [fx1, 24], [fx1, 15.1]], M.plastic, { seg: 64 }));
    const bl = []; for (let i = 0; i < 10; i++) { const v = boxGeo(fx1 - fx0 - 6.5, 72, 2.6, (fx0 + 6 + fx1) / 2 + 0.2, 69, 0); v.rotateX((i + 0.5) * TAU / 10); bl.push(v); }
    g.add(merged(bl, M.plastic));
    P.push(part({ id: 'motor-fan', name: 'Cooling fan, radial blades', material: 'Glass-filled polypropylene', spec: 'OD 212, 10 blades, bore 30', spin: true, ex: [520, 0, 0], obj: g }));
    P.push(part({ id: 'motor-fan-circlip', name: 'Fan retaining circlip', material: 'Spring steel', spec: 'For 30 mm shaft (DIN 471 style)', spin: true, ex: [560, 0, 0],
      obj: latheX([[fx1 + 0.3, 14.2], [fx1 + 0.3, 18], [fx1 + 1.8, 18], [fx1 + 1.8, 14.2]], M.black, { seg: 32, t0: 0.35, t1: TAU - 0.35 }) }));
    const cx0 = FX1 + 3, cx1 = XE + 2, ri = rCowl - 2.5, c = new THREE.Group();
    c.add(latheX([[cx0, ri], [cx0, rCowl], [cx1 - 8, rCowl], [cx1, rCowl - 8], [cx1, 112], [cx1 - 2.5, 112], [cx1 - 2.5, rCowl - 9], [cx1 - 9, ri]], paintDk, { seg: 96 }));
    for (const [r0, r1] of [[12, 24], [36, 46], [58, 68], [80, 90], [101, 112.5]]) c.add(ringX(cx1 - 2.5, cx1, r0, r1, paintDk, 0, 72));
    const sp = []; for (let i = 0; i < 6; i++) { const s = boxGeo(2.4, 100, 7, cx1 - 1.3, 62, 0); s.rotateX(i * TAU / 6 + 0.26); sp.push(s); }
    sp.push(new THREE.CylinderGeometry(13, 13, 2.4, 24).rotateZ(Math.PI / 2).translate(cx1 - 1.3, 0, 0));
    c.add(merged(sp, paintDk));
    P.push(part({ id: 'motor-fan-cowl', name: 'Fan cowl with grille', material: 'Pressed steel, painted', spec: `OD ${m.AC} (AC, illustrative)`, ex: [640, 0, 0], obj: c }));
    P.push(part({ id: 'motor-cowl-screws', name: 'Cowl screw M5 x 10', qty: 4, material: 'Steel, zinc plated', spec: 'M5 x 10', ex: [640, 0, 0],
      obj: circleX(4, 2 * rCowl + 0.4, cx0 + 9, (i, a) => { const o = new THREE.Group(); o.add(hexBolt(5, 10, 'y')); o.rotation.x = a; o.userData.radial = true; return o; }, Math.PI / 4) }));
  }
  return P;
}
