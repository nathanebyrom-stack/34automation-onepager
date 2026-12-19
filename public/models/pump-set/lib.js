// Pump-set model kit. Units: mm. Y up. Shaft axis = X. See dims.json "coords".
// RULES for part modules: every mesh must be a CLOSED (watertight) solid with outward normals
// (the viewer's section cut colours back faces as the cut surface). Use the helpers below.
import * as THREE from './vendor/three.module.min.js';
import { mergeGeometries } from './vendor/jsm/utils/BufferGeometryUtils.js';
export { THREE, mergeGeometries };

// ---------- materials (shared, FrontSide; do not mutate, clone if you need a variant) ----------
let _M = null;
export function MAT() {
  if (_M) return _M;
  const S = (o) => new THREE.MeshStandardMaterial(o);
  _M = {
    paint: S({ color: '#b3161c', metalness: 0.25, roughness: 0.42 }),        // pump casing / frame paint (red, as the reference photo)
    paintDark: S({ color: '#8c1016', metalness: 0.25, roughness: 0.45 }),
    motorPaint: S({ color: '#b3161c', metalness: 0.3, roughness: 0.45 }),    // motor grey
    base: S({ color: '#aeb6bd', metalness: 0.75, roughness: 0.5 }),           // baseplate graphite
    castRaw: S({ color: '#6f757d', metalness: 0.7, roughness: 0.6 }),        // unpainted machined cast iron
    steel: S({ color: '#cfd5dc', metalness: 0.95, roughness: 0.28 }),        // shaft / machined steel
    steelDark: S({ color: '#868e98', metalness: 0.9, roughness: 0.4 }),      // fasteners
    black: S({ color: '#1a1d21', metalness: 0.6, roughness: 0.5 }),          // black oxide
    bronze: S({ color: '#b8823a', metalness: 0.9, roughness: 0.34 }),        // impeller / wear rings
    brass: S({ color: '#d0aa52', metalness: 0.95, roughness: 0.3 }),
    copper: S({ color: '#c7703a', metalness: 0.9, roughness: 0.38 }),        // windings
    lamination: S({ color: '#7d848c', metalness: 0.8, roughness: 0.55 }),    // stator/rotor iron
    aluminium: S({ color: '#dfe3e8', metalness: 0.85, roughness: 0.4 }),
    sic: S({ color: '#3b4047', metalness: 0.3, roughness: 0.25 }),           // silicon-carbide seal face
    carbon: S({ color: '#15171a', metalness: 0.1, roughness: 0.5 }),         // carbon seal face
    rubber: S({ color: '#111315', metalness: 0.0, roughness: 0.85 }),        // O-rings, lip seals
    gasket: S({ color: '#3f7f5e', metalness: 0.0, roughness: 0.8 }),         // fibre gasket (green)
    elastomerOrange: S({ color: '#e2661c', metalness: 0.0, roughness: 0.6 }),// coupling element
    safety: S({ color: '#9aa1a8', metalness: 0.2, roughness: 0.5 }),         // guard yellow
    plastic: S({ color: '#22262b', metalness: 0.0, roughness: 0.55 }),       // fan, terminal parts
    glass: S({ color: '#bfe3f2', metalness: 0.0, roughness: 0.05, transparent: true, opacity: 0.35 }),
    oil: S({ color: '#c99a2e', metalness: 0.0, roughness: 0.15, transparent: true, opacity: 0.6 }),
  };
  for (const k in _M) _M[k].name = k;
  return _M;
}

// ---------- core sweep: closed profile in (axial a, radius r) swept round the X axis ----------
// profile: [[a, r], ...] closed polygon (do not repeat first point), any winding (auto-fixed), r >= 0.
// opts: seg (64), t0/t1 (angle range, rad; default full turn), smooth (false = sharp edge at every profile vertex,
//       true = smooth everywhere, or a crease angle in degrees: profile vertices sharper than this are sharp),
//       fn(theta) -> profile (same point count every theta) for non-round sweeps such as a volute.
// Vertex = (a, r*cos(theta), r*sin(theta)). Full turn with fn must be periodic, otherwise use t0/t1 (ends get capped).
export function sweepGeo(profile, opts = {}) {
  const seg = opts.seg || 64, t0 = opts.t0 ?? 0, t1 = opts.t1 ?? Math.PI * 2;
  const full = Math.abs((t1 - t0) - Math.PI * 2) < 1e-6 && !opts.capEnds;
  const fn = opts.fn || (() => profile);
  let ref = fn(t0); const n = ref.length;
  let area = 0; for (let i = 0; i < n; i++) { const p = ref[i], q = ref[(i + 1) % n]; area += p[1] * q[0] - q[1] * p[0]; }
  const flip = area < 0; const ord = (p) => flip ? p.slice().reverse() : p;
  ref = ord(ref);
  // sharp flags per profile vertex
  const crease = opts.smooth === true ? 181 : (typeof opts.smooth === 'number' ? opts.smooth : 0);
  const sharp = []; for (let i = 0; i < n; i++) {
    const p = ref[(i + n - 1) % n], c = ref[i], q = ref[(i + 1) % n];
    const a1 = Math.atan2(c[1] - p[1], c[0] - p[0]), a2 = Math.atan2(q[1] - c[1], q[0] - c[0]);
    let d = Math.abs(a2 - a1); if (d > Math.PI) d = 2 * Math.PI - d; sharp.push(d * 180 / Math.PI > crease || c[1] < 1e-6);
  }
  // column layout: each profile vertex gets 1 column (smooth) or 2 (sharp: one for each adjoining segment)
  const colIn = [], colOut = []; let cols = 0; for (let i = 0; i < n; i++) { colIn[i] = cols++; colOut[i] = sharp[i] ? cols++ : colIn[i]; }
  const pos = [], idx = []; const rows = seg + 1;
  for (let j = 0; j < rows; j++) {
    const th = t0 + (t1 - t0) * j / seg, P = ord(fn(th)), c = Math.cos(th), s = Math.sin(th);
    for (let i = 0; i < n; i++) { const [a, r] = P[i]; pos.push(a, r * c, r * s); if (sharp[i]) pos.push(a, r * c, r * s); }
  }
  for (let j = 0; j < seg; j++) for (let i = 0; i < n; i++) {
    const A = ref[i], B = ref[(i + 1) % n]; if (A[1] < 1e-6 && B[1] < 1e-6) continue;   // degenerate on axis
    const a = j * cols + colOut[i], b = j * cols + colIn[(i + 1) % n], c2 = (j + 1) * cols + colOut[i], d = (j + 1) * cols + colIn[(i + 1) % n];
    idx.push(a, c2, b, b, c2, d);
  }
  if (!full) { // cap both ends
    const tri = THREE.ShapeUtils.triangulateShape(ref.map(p => new THREE.Vector2(p[1], p[0])), []);
    for (const [e, th] of [[0, t0], [1, t1]]) {
      const P = ord(fn(th)), c = Math.cos(th), s = Math.sin(th), base = pos.length / 3;
      for (const [a, r] of P) pos.push(a, r * c, r * s);
      for (const t of tri) e === 0 ? idx.push(base + t[0], base + t[1], base + t[2]) : idx.push(base + t[0], base + t[2], base + t[1]);
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx);
  if (full) weldSeam(g, cols, seg);
  g.computeVertexNormals();
  if (full) { // average normals across the seam so no visible line
    const N = g.attributes.normal; for (let i = 0; i < cols; i++) { const a = i, b = seg * cols + i; const x = N.getX(a) + N.getX(b), y = N.getY(a) + N.getY(b), z = N.getZ(a) + N.getZ(b); const l = Math.hypot(x, y, z) || 1; N.setXYZ(a, x / l, y / l, z / l); N.setXYZ(b, x / l, y / l, z / l); }
  }
  return g;
}
function weldSeam() { /* seam rows coincide; normals averaged after computeVertexNormals */ }

/** solid of revolution about X. profile [[x, r], ...] closed polygon. Hollow parts: trace outer then inner radius. */
export function latheX(profile, mat, opts = {}) { return new THREE.Mesh(sweepGeo(profile, opts), mat); }
/** plain ring / tube / disc about X from x0 to x1 (ri = 0 for solid), optional chamfer c on outer edges */
export function ringX(x0, x1, ri, ro, mat, c = 0, seg = 64) {
  const p = c > 0 ? [[x0, ri], [x0, ro - c], [x0 + c, ro], [x1 - c, ro], [x1, ro - c], [x1, ri]] : [[x0, ri], [x0, ro], [x1, ro], [x1, ri]];
  return latheX(ri > 0 ? p : p, mat, { seg });
}
/** stepped shaft about X: steps [[x0, x1, r], ...] contiguous along +X, chamfer c at each end */
export function steppedShaftX(steps, mat, c = 1, seg = 48) {
  const p = [[steps[0][0], 0]];
  steps.forEach(([x0, x1, r], i) => { const first = i === 0, last = i === steps.length - 1; p.push(first ? [x0, r - c] : [x0, r]); if (first) p.push([x0 + c, r]); if (last) { p.push([x1 - c, r]); p.push([x1, r - c]); } else p.push([x1, r]); });
  p.push([steps[steps.length - 1][1], 0]);
  return latheX(p, mat, { seg });
}

// ---------- prisms ----------
/** extrude a THREE.Shape (drawn in XY, may have holes) by depth along +Z; closed solid. bevel optional (mm). */
export function prism(shape, depth, mat, bevel = 0, curveSegments = 32) {
  const g = new THREE.ExtrudeGeometry(shape, bevel > 0 ? { depth: depth - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelOffset: -bevel, bevelSegments: 2, curveSegments } : { depth, bevelEnabled: false, curveSegments });
  if (bevel > 0) g.translate(0, 0, bevel);
  return new THREE.Mesh(g, mat);
}
/** flat disc/ring with real bolt holes, axis along X, from x0 to x0+t. holes: {n, pcd, d, phase(rad)}; extra: [{y,z,d}] */
export function flangeX(x0, t, od, id, holes, mat, extra = []) {
  const sh = new THREE.Shape(); sh.absarc(0, 0, od / 2, 0, Math.PI * 2, false);
  const hole = (cx, cy, d) => { const h = new THREE.Path(); h.absarc(cx, cy, d / 2, 0, Math.PI * 2, true); sh.holes.push(h); };
  if (id > 0) hole(0, 0, id);
  if (holes) for (let i = 0; i < holes.n; i++) { const a = (holes.phase || 0) + i * 2 * Math.PI / holes.n; hole(Math.cos(a) * holes.pcd / 2, Math.sin(a) * holes.pcd / 2, holes.d); }
  for (const e of extra) hole(e.z, e.y, e.d);
  const m = prism(sh, t, mat, 0, 48); m.geometry.rotateY(Math.PI / 2); m.geometry.translate(x0, 0, 0);   // shape X->-Z.. see note
  return m;   // note: after rotateY(90deg) shape +X maps to -Z and shape +Y stays +Y; hole phase is measured from -Z towards +Y
}
export function box(w, h, d, mat, x = 0, y = 0, z = 0) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); return m; }
/** cylinder between two points (closed), radius r */
export function rod(p0, p1, r, mat, seg = 24) {
  const a = new THREE.Vector3(...p0), b = new THREE.Vector3(...p1), len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, seg), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); return m;
}
/** torus (O-ring) about X at x, mean radius R, section radius r */
export function oringX(x, R, r, mat) { const m = new THREE.Mesh(new THREE.TorusGeometry(R, r, 12, 64), mat); m.rotation.y = Math.PI / 2; m.position.x = x; return m; }

// ---------- fasteners (ISO metric proportions: head across flats ~1.6d, head height ~0.65d, nut height ~0.8d) ----------
const AXQ = { x: [0, 0, -Math.PI / 2], y: [0, 0, 0], z: [Math.PI / 2, 0, 0], '-x': [0, 0, Math.PI / 2], '-y': [Math.PI, 0, 0], '-z': [-Math.PI / 2, 0, 0] };
function orient(g, axis) { const e = AXQ[axis]; g.rotation.set(e[0], e[1], e[2]); return g; }
/** hex bolt. Origin = underside of head; shank runs `len` in the OPPOSITE direction to `axis` (head points towards `axis`). */
export function hexBolt(d, len, axis = 'y', mat = MAT().steelDark) {
  const g = new THREE.Group();
  const head = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.92, d * 0.92, d * 0.65, 6), mat); head.position.y = d * 0.325; g.add(head);
  const sh = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, len, 16), mat); sh.position.y = -len / 2; g.add(sh);
  return orient(g, axis);
}
/** hex nut, origin = bearing face, body extends towards `axis` */
export function hexNut(d, axis = 'y', mat = MAT().steelDark) {
  const g = new THREE.Group(); const n = new THREE.Mesh(new THREE.CylinderGeometry(d * 0.92, d * 0.92, d * 0.8, 6), mat); n.position.y = d * 0.4; g.add(n); return orient(g, axis);
}
/** stud (plain rod) from origin running `len` towards `axis` */
export function stud(d, len, axis = 'x', mat = MAT().steelDark) {
  const g = new THREE.Group(); const s = new THREE.Mesh(new THREE.CylinderGeometry(d / 2, d / 2, len, 16), mat); s.position.y = len / 2; g.add(s); return orient(g, axis);
}
export function washer(d, axis = 'y', mat = MAT().steelDark) {
  const g = new THREE.Group(); const w = new THREE.Mesh(new THREE.CylinderGeometry(d, d, d * 0.15, 24), mat); w.position.y = d * 0.075; g.add(w); return orient(g, axis);
}
/** place copies on a bolt circle about X: fn(i) -> Object3D built at origin; returns Group. Angle from +Y towards +Z. */
export function circleX(n, pcd, x, fn, phase = 0) {
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) { const a = phase + i * 2 * Math.PI / n; const o = fn(i, a); o.position.set(x, Math.cos(a) * pcd / 2, Math.sin(a) * pcd / 2); g.add(o); }
  return g;
}
/** parallel key (DIN 6885 form A, rounded ends) lying along X, centred at (x, top of shaft radius rShaft), half sunk */
export function keyX(xc, rShaft, b, h, len, mat = MAT().steelDark, angle = 0) {
  const sh = new THREE.Shape(); const r = b / 2, L = len / 2 - r;
  sh.moveTo(-L, -r); sh.lineTo(L, -r); sh.absarc(L, 0, r, -Math.PI / 2, Math.PI / 2, false); sh.lineTo(-L, r); sh.absarc(-L, 0, r, Math.PI / 2, 1.5 * Math.PI, false);
  const m = prism(sh, h, mat, 0, 8); m.geometry.rotateX(-Math.PI / 2); m.geometry.translate(xc, rShaft - h / 2, 0);   // shape XY -> XZ plane, thickness up
  const g = new THREE.Group(); g.add(m); g.rotation.x = angle; return g;
}

// ---------- part descriptor ----------
/** part({id, name, qty, material, spec, std, obj, ex}) ; std = standard reference string, or null => illustrative */
export function part(o) {
  if (!o.obj) throw new Error('part needs obj: ' + o.id);
  const g = o.obj.isGroup && !o.obj.parent ? o.obj : new THREE.Group().add(o.obj);
  g.name = o.id; g.traverse(m => { if (m.isMesh) { m.userData.part = o.id; m.castShadow = true; m.receiveShadow = true; } });
  return { qty: 1, material: '', spec: '', std: null, ex: [0, 0, 0], ...o, obj: g };
}
