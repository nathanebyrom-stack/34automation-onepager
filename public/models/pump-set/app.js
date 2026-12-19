// Process pump set: interactive teardown viewer.
// Loads part modules (parts/<name>.js, contract in BRIEF.md), then provides explode, parts list, section cut,
// dimensions, item balloons and a two-point measure tool. Renders on demand only.
import * as THREE from './vendor/three.module.min.js';
import { OrbitControls } from './vendor/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from './vendor/jsm/environments/RoomEnvironment.js';

const MODULES = ['wetend', 'frame', 'drive', 'motor'];
const q = new URLSearchParams(location.search);
const qn = (k, d) => (q.has(k) && q.get(k) !== '' && !isNaN(+q.get(k)) ? +q.get(k) : d);
const $ = (s) => document.querySelector(s);
const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const clamp01 = (v) => Math.min(1, Math.max(0, v));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const isPhone = () => matchMedia('(max-width:760px)').matches;

window.__ready = false; window.__err = null;
addEventListener('error', (e) => { window.__err = window.__err || String(e.message); });
addEventListener('unhandledrejection', (e) => { window.__err = window.__err || String((e.reason && e.reason.stack) || e.reason); });

const stage = $('#stage'), canvas = $('#gl'), labels = $('#labels');
let renderer, scene, camera, controls, root, ground, keyLight;
let D = null;
const parts = [];            // {no, id, name, qty, material, spec, std, obj, ex, base, sub, mats[], cutMats[], box, anchor, row, bal, visible}
const groups = [];           // {id, name, offset, parts[], visible}
const state = { ex: 0, sel: null, hov: null, isolate: false, cut: false, cutAxis: 'z', cutPos: 0, cutFlip: false, dims: false, balloons: false, measure: false, xray: false, run: false, strip: false };
const plane = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0);
const planes = [plane], noPlanes = [];
let dirty = true, shadowDirty = true;
const invalidate = (shadow) => { dirty = true; if (shadow) shadowDirty = true; };
const camGoal = { active: false, target: new THREE.Vector3(), dist: 1000, dir: null };
let exTween = null;
const asmBox = new THREE.Box3();

init().catch((e) => { window.__err = String((e && e.stack) || e); const l = $('#loading'); l.hidden = false; l.classList.add('err'); l.textContent = 'The model could not be loaded. ' + (e && e.message ? e.message : ''); });

async function init() {
  if (q.get('panel') === '0') $('#app').classList.add('nopanel');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: q.has('w') || q.has('shot') });
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.0;
  renderer.localClippingEnabled = true;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.shadowMap.autoUpdate = false;
  scene = new THREE.Scene(); scene.background = new THREE.Color('#eef1f5');
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(new RoomEnvironment(), 0.04).texture; pm.dispose();
  camera = new THREE.PerspectiveCamera(28, 1, 10, 60000);
  keyLight = new THREE.DirectionalLight(0xffffff, 2.3); keyLight.castShadow = true;
  keyLight.shadow.mapSize.set(isPhone() ? 1024 : 2048, isPhone() ? 1024 : 2048); keyLight.shadow.bias = -0.0005; keyLight.shadow.normalBias = 1.5; keyLight.shadow.radius = 5;
  scene.add(keyLight, keyLight.target);
  const fill = new THREE.DirectionalLight(0xffffff, 0.6); fill.position.set(900, 400, -700); scene.add(fill);
  ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: 0.22 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; scene.add(ground);
  root = new THREE.Group(); scene.add(root);
  controls = new OrbitControls(camera, canvas); controls.enableDamping = true; controls.dampingFactor = 0.12; controls.zoomSpeed = 0.9; controls.rotateSpeed = 0.9;
  controls.addEventListener('change', () => invalidate(false));
  controls.addEventListener('start', () => { camGoal.active = false; });

  D = await (await fetch('./dims.json')).json();
  await loadModules();
  if (!parts.length) throw new Error('No part modules loaded.');
  buildList(); buildBalloons(); buildDims();
  root.updateMatrixWorld(true);
  for (const p of parts) asmBox.union(p.box);
  applyExplode(0);
  resize(); setView('iso', false);
  wireUI();
  new ResizeObserver(() => { resize(); }).observe(stage);

  // query-string test hooks
  if (q.has('ex')) setExplode(clamp01(qn('ex', 0)), false);
  if (q.get('cut') === '1') toggleCut(true);
  if (q.has('axis')) setCutAxis(q.get('axis'));
  if (q.has('cutpos')) { state.cutPos = qn('cutpos', 0); updateCut(); }
  if (q.get('balloons') === '1') toggleBalloons(true);
  if (q.get('dims') === '1') toggleDims(true, false);
  if (q.has('view')) setView(q.get('view'), false);
  if (q.has('az') || q.has('el')) setViewAngles(qn('az', -35), qn('el', 20), false);
  if (q.has('sel')) { const p = parts.find((x) => x.id === q.get('sel')); if (p) select(p, { focus: true, animate: false }); }
  if (q.get('sheet') === '1') $('#panel').classList.add('open');
  if (q.has('zoom')) { camGoal.dist *= qn('zoom', 1); snapCamera(); }
  if (q.get('xray') === '1') toggleXray(true);
  if (q.has('step')) { toggleStrip(true, false); gotoStep(qn('step', 0), false); }
  if (q.get('run') === '1') { toggleRun(true); run.frozen = q.has('runt'); run.t = qn('runt', 2.2); run.angle = run.t * 9; applyRun(); }
  if (q.get('sources') === '1') await openSources();
  if (q.get('measure') === '1') toggleMeasure(true);
  window.__proj = (pts) => { const r = canvas.getBoundingClientRect(); return pts.map((p) => { _v.set(p[0], p[1], p[2]).project(camera); return [r.left + (_v.x * 0.5 + 0.5) * r.width, r.top + (-_v.y * 0.5 + 0.5) * r.height]; }); };
  await setupIntro();
  $('#loading').hidden = true; $('#loading').style.display = 'none';
  const tris = parts.reduce((a, p) => a + p.tris, 0);
  window.__report = `${parts.length} parts in ${groups.length} sub-assemblies (${groups.map((g) => g.id + ':' + g.parts.length).join(', ')}), ${Math.round(tris)} triangles`;
  setupApi();
  requestAnimationFrame(loop);
  renderNow();
  window.__ready = true;
}

// ---------- loading ----------
async function loadModules() {
  let names = q.get('mods') ? q.get('mods').split(',') : MODULES; let loaded = 0;
  for (let pass = 0; pass < 2 && !loaded; pass++) {
    if (pass === 1) names = ['_demo'];
    for (const name of names) {
      let mod, list;
      try { mod = await import(`./parts/${name}.js`); list = mod.build(D); } catch (e) { console.warn('Module skipped: ' + name, e && e.message); continue; }
      const sub = mod.sub || { id: name, name, offset: [0, 0, 0] };
      const g = { id: sub.id || name, name: sub.name || name, offset: sub.offset || [0, 0, 0], parts: [], visible: true }; groups.push(g); loaded++;
      for (const d of list) { try { addPart(d, g); } catch (e) { console.warn('Part skipped: ' + (d && d.id), e && e.message); } }
    }
  }
}
function tintForCut(c) {
  const hsl = {}; c.getHSL(hsl); const out = new THREE.Color();
  if (hsl.l < 0.32) out.setHSL(hsl.h, Math.min(1, hsl.s * 0.9 + 0.05), Math.min(0.62, hsl.l + 0.3)); else out.setHSL(hsl.h, Math.min(1, hsl.s + 0.08), hsl.l * 0.62);
  return out;
}
function addPart(d, g) {
  const p = { ...d, no: parts.length + 1, sub: g, base: d.obj.position.clone(), ex: d.ex || [0, 0, 0], mats: [], cutMats: [], visible: true, tris: 0 };
  const map = new Map(), meshes = [];
  p.obj.traverse((m) => { if (m.isMesh) meshes.push(m); });
  for (const m of meshes) {
    const src = Array.isArray(m.material) ? m.material[0] : m.material;
    if (!map.has(src)) {
      const c = src.clone(); c.clippingPlanes = noPlanes; c.clipShadows = true;
      const rec = { m: c, color: c.color.clone(), emissive: c.emissive ? c.emissive.clone() : null, opacity: c.opacity, transparent: c.transparent, depthWrite: c.depthWrite };
      const cm = new THREE.MeshBasicMaterial({ color: tintForCut(c.color), side: THREE.BackSide, clippingPlanes: noPlanes });
      rec.cut = cm; map.set(src, rec); p.mats.push(rec);
    }
    const rec = map.get(src); m.material = rec.m; m.userData.partRef = p; m.castShadow = true; m.receiveShadow = true;
    const b = new THREE.Mesh(m.geometry, rec.cut); b.visible = false; b.userData.cutFace = true; b.raycast = () => {}; m.add(b); p.cutMats.push(b);
    p.tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3;
  }
  root.add(p.obj); p.obj.updateMatrixWorld(true);
  p.box = new THREE.Box3().setFromObject(p.obj);                       // assembled, world
  const first = meshes[0]; p.anchor = (first ? new THREE.Box3().setFromObject(first) : p.box).getCenter(new THREE.Vector3());
  p.centre = p.box.getCenter(new THREE.Vector3()); p.off = new THREE.Vector3();
  p.xr = XRAY.test(p.id); p.stripHidden = false; p.size = p.box.getSize(new THREE.Vector3()).length(); parts.push(p); g.parts.push(p);
}

// ---------- explode ----------
const SUB_END = 0.3;
function partOffset(p, t, out) {
  const s1 = ease(clamp01(t / SUB_END)); const u = clamp01((t - SUB_END * 0.8) / (1 - SUB_END * 0.8));
  const n = p.sub.parts.length, i = p.sub.parts.indexOf(p); const st = n > 1 ? 0.3 * (i / (n - 1)) : 0; const s2 = ease(clamp01((u - st) / 0.7));
  const o = p.sub.offset, e = p.ex; return out.set(o[0] * s1 + e[0] * s2, o[1] * s1 + e[1] * s2, o[2] * s1 + e[2] * s2);
}
const _v = new THREE.Vector3(), _b = new THREE.Box3();
function currentBox(out, only) {
  out.makeEmpty();
  for (const p of parts) { if (!p.visible || p.stripHidden || (only && p !== only)) continue; _b.copy(p.box).translate(p.off); out.union(_b); }
  if (out.isEmpty()) out.copy(asmBox); return out;
}
function applyExplode(t) {
  state.ex = t;
  for (const p of parts) { partOffset(p, t, p.off); p.obj.position.copy(p.base).add(p.off); }
  updateEnv();
  $('#exStage').textContent = t < 0.01 ? 'Assembled' : t < SUB_END ? 'Sub-assemblies apart' : t < 0.98 ? 'Stripping down' : 'Fully stripped';
  $('#bPlay').innerHTML = t > 0.5 ? '&#9664; Assemble' : '&#9654; Explode';
}
function updateEnv() {
  const b = currentBox(new THREE.Box3());
  // ground + shadow light follow the set
  const c = b.getCenter(new THREE.Vector3()), s = b.getSize(new THREE.Vector3()), r = s.length() / 2;
  ground.position.set(c.x, b.min.y - 0.5, c.z); ground.scale.set(r * 6, r * 6, 1);
  keyLight.position.set(c.x - r * 0.7, c.y + r * 1.5, c.z + r * 1.0); keyLight.target.position.copy(c);
  const sc = keyLight.shadow.camera; sc.left = -r * 1.15; sc.right = r * 1.15; sc.top = r * 1.15; sc.bottom = -r * 1.15; sc.near = r * 0.1; sc.far = r * 4.5; sc.updateProjectionMatrix();
  invalidate(true);
}
function setExplode(t, refit = true) {
  if (state.strip) toggleStrip(false);
  $('#ex').value = Math.round(t * 1000); applyExplode(t);
  if (t > 0.02 && state.dims) toggleDims(false);
  if (refit) { if (state.sel && !exTween) focusPart(state.sel, true); else frame(true); } else { frame(false); }
}
function playExplode(to, dur) {
  if (state.strip) toggleStrip(false);
  const from = state.ex; to = to ?? (from > 0.5 ? 0 : 1); dur = dur ?? 5200 * Math.abs(to - from) + 300;
  exTween = { from, to, t0: performance.now(), dur }; invalidate();
}

// ---------- camera ----------
function fitDistance(box, dir) {
  const c = box.getCenter(new THREE.Vector3()); const fwd = dir.clone().normalize().negate();
  const right = new THREE.Vector3().crossVectors(fwd, new THREE.Vector3(0, 1, 0)); if (right.lengthSq() < 1e-6) right.set(1, 0, 0); right.normalize();
  const up = new THREE.Vector3().crossVectors(right, fwd).normalize();
  const tv = Math.tan((camera.fov * Math.PI) / 360), th = tv * camera.aspect; let dist = 0;
  // usable area: leave room for the toolbar and the explode bar
  const noui = document.body.classList.contains('noui'); const padV = noui ? 0.88 : isPhone() ? 0.66 : 0.8, padH = noui ? 0.88 : 0.9;
  for (let i = 0; i < 8; i++) {
    _v.set(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(c);
    const x = Math.abs(_v.dot(right)), y = Math.abs(_v.dot(up)), z = _v.dot(fwd);
    dist = Math.max(dist, x / (th * padH) - z, y / (tv * padV) - z);
  }
  return { centre: c, dist };
}
function camDir() { return camera.position.clone().sub(controls.target).normalize(); }
function frame(animate, box) {
  const b = box || currentBox(new THREE.Box3()); const dir = camGoal.dir || camDir(); const f = fitDistance(b, dir);
  camGoal.target.copy(f.centre); camGoal.dist = f.dist; camGoal.dir = dir.clone(); camGoal.active = true;
  if (!animate) snapCamera(); invalidate();
}
function snapCamera() {
  controls.target.copy(camGoal.target); camera.position.copy(camGoal.target).addScaledVector(camGoal.dir || camDir(), camGoal.dist);
  camera.near = Math.max(5, camGoal.dist / 200); camera.far = camGoal.dist * 12 + 20000; camera.updateProjectionMatrix();
  camGoal.active = false; camGoal.dir = null; controls.update(); invalidate();
}
function stepCamera() {
  if (!camGoal.active) return false;
  const k = 0.16; const dir = camDir(); if (camGoal.dir) dir.lerp(camGoal.dir, k).normalize();
  const dist = THREE.MathUtils.lerp(camera.position.distanceTo(controls.target), camGoal.dist, k);
  controls.target.lerp(camGoal.target, k); camera.position.copy(controls.target).addScaledVector(dir, dist);
  camera.near = Math.max(5, dist / 200); camera.far = dist * 12 + 20000; camera.updateProjectionMatrix();
  const done = Math.abs(dist - camGoal.dist) < camGoal.dist * 0.002 && controls.target.distanceTo(camGoal.target) < camGoal.dist * 0.002 && (!camGoal.dir || dir.angleTo(camGoal.dir) < 0.003);
  if (done && !exTween) { camGoal.active = false; camGoal.dir = null; }
  return true;
}
function setViewAngles(azDeg, elDeg, animate = true) {
  const az = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180;
  camGoal.dir = new THREE.Vector3(Math.cos(e) * Math.sin(az), Math.sin(e), Math.cos(e) * Math.cos(az));
  frame(animate);
}
const VIEWS = { iso: isPhone() ? [-52, 22] : [-35, 20], dims: isPhone() ? [-8, 10] : [-20, 15], front: [0, 2], top: [0, 89.5], drive: [90, 8], suction: [-90, 8], back: [180, 2], photo: [207, 7] };
function setView(name, animate = true) { const v = VIEWS[name] || VIEWS.iso; setViewAngles(v[0], v[1], animate); }
function focusPart(p, animate = true) {
  const b = new THREE.Box3().copy(p.box).translate(p.off); const s = b.getSize(new THREE.Vector3()).length();
  const all = currentBox(new THREE.Box3()); const allS = all.getSize(new THREE.Vector3()).length();
  b.expandByScalar(Math.max(s * 0.9, allS * 0.07)); frame(animate, b);
}

// ---------- selection / highlight ----------
const HI = new THREE.Color('#ffab1a'), HOV = new THREE.Color('#ffd58a'), STP = new THREE.Color('#ff9a1f');
const strip = { hl: new Set(), i: 0, tween: null, auto: null };
const XRAY = /^(wetend-casing|wetend-cover|motor-frame|motor-fan-cowl|motor-(de|nde)-shield|frame-housing|frame-adaptor|drive-guard)$/;
function paint() {
  for (const p of parts) {
    const sel = state.sel === p, hov = state.hov === p && !sel, stp = strip.hl.has(p) && !sel, ghost = (state.sel && !sel) || (state.xray && p.xr && !sel && !stp);
    p.obj.visible = p.visible && !p.stripHidden && !(state.isolate && state.sel && !sel);
    for (const r of p.mats) {
      if (r.emissive) { r.m.emissive.copy(sel ? HI : hov ? HOV : stp ? STP : r.emissive); r.m.emissiveIntensity = sel ? 0.38 : hov ? 0.22 : stp ? 0.3 : 1; }
      const o = ghost ? Math.min(r.opacity, state.sel ? 0.13 : 0.2) : r.opacity; const tr = ghost ? true : r.transparent;
      if (r.m.transparent !== tr) { r.m.transparent = tr; r.m.needsUpdate = true; }
      r.m.opacity = o; r.m.depthWrite = ghost ? false : r.depthWrite;
      r.cut.transparent = ghost; r.cut.opacity = ghost ? 0.1 : 1; r.cut.depthWrite = !ghost;
    }
    for (const m of p.obj.children) m.renderOrder = ghost ? 2 : 0;
    p.obj.traverse((m) => { if (m.isMesh && !m.userData.cutFace) m.castShadow = !ghost; });
    if (p.row) { p.row.classList.toggle('sel', sel); p.row.classList.toggle('hov', hov); }
    if (p.bal) p.bal.classList.toggle('sel', sel);
  }
  invalidate(true);
}
function select(p, opt = {}) {
  if (state.sel === p && !opt.force) p = null;
  state.sel = p; if (!p) state.isolate = false; paint(); showDetail(p);
  if (p) { if (opt.focus !== false) { if (opt.animate === false) { focusPart(p, false); } else focusPart(p, true); } if (opt.scroll !== false && p.row) p.row.scrollIntoView({ block: 'nearest' }); }
  else if (opt.refit !== false) frame(true);
}
function showDetail(p) {
  const d = $('#detail'); if (!p) { d.hidden = true; d.innerHTML = ''; updateSheetTitle(); return; }
  d.hidden = false;
  d.innerHTML = `<h3>${p.no}. ${esc(p.name)}</h3>
    <div>${badge(p)} <span class="qty">Qty ${p.qty}</span> &middot; ${esc(p.sub.name)}</div>
    ${p.material ? `<div class="k">Material</div><div class="v">${esc(p.material)}</div>` : ''}
    ${p.spec ? `<div class="k">Key sizes (mm)</div><div class="v">${esc(p.spec)}</div>` : ''}
    <div class="acts"><button class="pri" id="dIso">${state.isolate ? 'Show all' : 'Isolate'}</button><button id="dFocus">Zoom to part</button><button id="dClose">Close</button></div>`;
  $('#dIso').onclick = () => { state.isolate = !state.isolate; paint(); showDetail(p); };
  $('#dFocus').onclick = () => { focusPart(p, true); if (isPhone()) $('#panel').classList.remove('open'); };
  $('#dClose').onclick = () => select(null);
  updateSheetTitle();
}
function updateSheetTitle() { $('#sheetTitle').textContent = state.sel ? `${state.sel.no}. ${state.sel.name}` : `Parts list (${parts.length} items)`; }
const badge = (p) => (p.std ? `<span class="badge std">standard: ${esc(p.std)}</span>` : `<span class="badge il">illustrative</span>`);

// ---------- parts list ----------
function buildList() {
  const list = $('#list'); list.innerHTML = '';
  for (const g of groups) {
    const qty = g.parts.reduce((a, p) => a + (+p.qty || 1), 0);
    const h = el('div', 'grp', `<span>${esc(g.name)}</span><span class="cnt">${g.parts.length} items · ${qty} pcs</span><label><input type="checkbox" checked> Show</label>`);
    h.querySelector('input').onchange = (e) => { g.visible = e.target.checked; for (const p of g.parts) p.visible = g.visible; if (state.sel && !state.sel.visible) select(null, { refit: false }); paint(); frame(true); };
    list.appendChild(h); g.head = h;
    for (const p of g.parts) {
      const r = el('div', 'row', `<span class="no">${p.no}</span><span class="nm">${esc(p.name)}</span><span class="qty">&times; ${p.qty}</span><span class="meta">${badge(p)}${esc([p.material, p.spec].filter(Boolean).join(' · '))}</span>`);
      r.onclick = () => { select(p, { scroll: false }); if (isPhone() && state.sel) $('#panel').classList.remove('open'); };
      r.onmouseenter = () => hover(p); r.onmouseleave = () => hover(null);
      p.row = r; p.hay = [p.no, p.name, p.material, p.spec, p.std || 'illustrative', g.name].join(' ').toLowerCase(); list.appendChild(r);
    }
  }
  updateSheetTitle();
}
function hover(p) { if (state.hov === p) return; state.hov = p; for (const x of parts) { const sel = state.sel === x, hov = p === x && !sel; for (const r of x.mats) if (r.emissive && !sel) { const stp = strip.hl.has(x); r.m.emissive.copy(hov ? HOV : stp ? STP : r.emissive); r.m.emissiveIntensity = hov ? 0.22 : stp ? 0.3 : 1; } if (x.row) x.row.classList.toggle('hov', hov); } invalidate(false); }

// ---------- section cut ----------
function updateCut() {
  const a = state.cutAxis, s = state.cutFlip ? -1 : 1;
  // default keeps the far side from the usual viewpoint: z <= pos, x >= pos, y <= pos
  if (a === 'z') plane.normal.set(0, 0, -s); else if (a === 'x') plane.normal.set(s, 0, 0); else plane.normal.set(0, -s, 0);
  const sign = a === 'x' ? -s : s; plane.constant = sign * (state.cutPos + 0.01);
  $('#cutOut').textContent = `${a.toUpperCase()} ${Math.round(state.cutPos)} mm`; $('#cutPos').value = state.cutPos; invalidate(true);
}
function setCutAxis(a) {
  if (!'xyz'.includes(a)) return; state.cutAxis = a; const s = $('#cutPos');
  s.min = Math.floor(asmBox.min[a]); s.max = Math.ceil(asmBox.max[a]); state.cutPos = a === 'x' ? Math.round((asmBox.min.x + asmBox.max.x) / 2) : 0;
  if (a !== 'x') state.cutPos = Math.min(+s.max, Math.max(+s.min, 0));
  document.querySelectorAll('#cutbar [data-axis]').forEach((b) => b.classList.toggle('on', b.dataset.axis === a)); updateCut();
}
function toggleCut(on) {
  state.cut = on ?? !state.cut; $('#bCut').setAttribute('aria-pressed', state.cut); $('#cutbar').hidden = !state.cut;
  for (const p of parts) { for (const r of p.mats) { r.m.clippingPlanes = state.cut ? planes : noPlanes; r.m.needsUpdate = true; r.cut.clippingPlanes = state.cut ? planes : noPlanes; r.cut.needsUpdate = true; } for (const b of p.cutMats) b.visible = state.cut; }
  if (state.cut) setCutAxis(state.cutAxis); invalidate(true);
}

// ---------- balloons ----------
function buildBalloons() { for (const p of parts) { const b = el('div', 'bal', String(p.no)); b.style.display = 'none'; b.title = p.name; b.onclick = (e) => { e.stopPropagation(); select(p); }; labels.appendChild(b); p.bal = b; } }
function toggleBalloons(on) { state.balloons = on ?? !state.balloons; $('#bBal').setAttribute('aria-pressed', state.balloons); if (!state.balloons) { for (const p of parts) p.bal.style.display = 'none'; if (balSvg) balSvg.style.display = 'none'; } invalidate(); }
let balSvg = null;
function layoutBalloons(w, h) {
  if (!balSvg) { balSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); balSvg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible'); balSvg.innerHTML = '<path fill="none" stroke="#2b2e34" stroke-width="1" opacity=".75"/><path fill="#2b2e34" stroke="none"/>'; labels.insertBefore(balSvg, labels.firstChild); }
  balSvg.style.display = '';
  const items = []; let cx = 0, cy = 0;
  for (const p of parts) {
    if (!p.obj.visible) { p.bal.style.display = 'none'; continue; }
    _v.copy(p.anchor).add(p.off); if (state.cut && plane.distanceToPoint(_v) < -1) { p.bal.style.display = 'none'; continue; }
    _v.project(camera); if (_v.z > 1 || _v.z < -1) { p.bal.style.display = 'none'; continue; }
    const it = { p, x: (_v.x * 0.5 + 0.5) * w, y: (-_v.y * 0.5 + 0.5) * h, z: _v.z, pri: state.sel === p ? -10 : strip.hl.has(p) ? -5 : 0 }; items.push(it); cx += it.x; cy += it.y;
  }
  if (items.length) { cx /= items.length; cy /= items.length; }
  items.sort((a, b) => a.pri - b.pri || b.p.size - a.p.size); const kept = []; const min = isPhone() ? 34 : 30; let line = '', dots = '';
  const top = isPhone() ? 100 : 56, bot = h - (isPhone() ? 130 : 70);
  const free = (x, y) => { if (x < 14 || x > w - 14 || y < top || y > bot) return false; for (const k of kept) if (Math.abs(k.bx - x) < min && Math.abs(k.by - y) < min * 0.92) return false; return true; };
  for (const it of items) {
    let dx = it.x - cx, dy = it.y - cy; const l = Math.hypot(dx, dy) || 1; dx /= l; dy /= l; if (l < 4) { dx = 0; dy = -1; }
    let placed = false; const onScreen = it.x > 4 && it.x < w - 4 && it.y > 4 && it.y < h - 4;
    if (onScreen) for (const rot of [0, 0.6, -0.6, 1.2, -1.2, 2.0, -2.0]) {
      const c = Math.cos(rot), s2 = Math.sin(rot), ux = dx * c - dy * s2, uy = dx * s2 + dy * c;
      for (const d of [30, 48, 68]) { const bx = it.x + ux * d, by = it.y + uy * d; if (free(bx, by)) { it.bx = bx; it.by = by; placed = true; break; } }
      if (placed) break;
    }
    if (placed) { kept.push(it); it.p.bal.style.display = ''; it.p.bal.style.transform = `translate(${it.bx.toFixed(1)}px,${it.by.toFixed(1)}px)`;
      line += `M${it.x.toFixed(1)} ${it.y.toFixed(1)}L${it.bx.toFixed(1)} ${it.by.toFixed(1)}`; dots += `M${(it.x - 2.2).toFixed(1)} ${it.y.toFixed(1)}a2.2 2.2 0 1 0 4.4 0a2.2 2.2 0 1 0 -4.4 0`;
    } else it.p.bal.style.display = 'none';
  }
  balSvg.children[0].setAttribute('d', line); balSvg.children[1].setAttribute('d', dots);
}

// ---------- dimensions ----------
const dimGroup = new THREE.Group(); const dimLabels = [];
const srcOf = (blk) => { const s = (blk && blk.src) || ''; if (/^\s*illustrative/i.test(s)) return { src: '', il: true }; const m = s.match(/^(ISO|EN|IEC|DIN|BS)\s*[\d-]+(\s*PN\d+)?/i); return m ? { src: m[0], il: false } : { src: '', il: true }; };
function buildDims() {
  const P = D.pump, FS = D.flangeS, FD = D.flangeD, B = D.bearing, M = D.motor, S = D.stack || {}, C = D.coupling || {};
  const sp = srcOf(P), sfs = srcOf(FS), sfd = srcOf(FD), sb = srcOf(B), sm = srcOf(M);
  const lineMat = new THREE.LineBasicMaterial({ color: '#1b2836', depthTest: false, transparent: true });
  const pos = []; const arrows = [];
  const add = (a, b, off, text, s, opt = {}) => {
    const A = new THREE.Vector3(...a), Bv = new THREE.Vector3(...b), O = new THREE.Vector3(...off);
    const a2 = A.clone().add(O), b2 = Bv.clone().add(O);
    if (O.lengthSq() > 1) { const o1 = O.clone().normalize().multiplyScalar(10); for (const [p0, p1] of [[A, a2], [Bv, b2]]) { const s0 = p0.clone().addScaledVector(O.clone().normalize(), 4), s1 = p1.clone().add(o1); pos.push(s0.x, s0.y, s0.z, s1.x, s1.y, s1.z); } }
    pos.push(a2.x, a2.y, a2.z, b2.x, b2.y, b2.z); arrows.push([a2, b2], [b2, a2]);
    const il = opt.il ?? s.il; const tag = il ? '<small class="il">illustrative</small>' : `<small>${esc(opt.src || s.src)}</small>`;
    const e = el('div', 'dim', `<b>${text}</b>${tag}`); e.style.display = 'none'; labels.appendChild(e); dimLabels.push({ e, p: a2.clone().add(b2).multiplyScalar(0.5) });
  };
  const callout = (p, off, text, s, opt = {}) => {
    const A = new THREE.Vector3(...p), E = A.clone().add(new THREE.Vector3(...off)); pos.push(A.x, A.y, A.z, E.x, E.y, E.z); arrows.push([A, E]);
    const il = opt.il ?? s.il; const tag = il ? '<small class="il">illustrative</small>' : `<small>${esc(opt.src || s.src)}</small>`;
    const e = el('div', 'dim', `<b>${text}</b>${tag}`); e.style.display = 'none'; labels.appendChild(e); dimLabels.push({ e, p: E });
  };
  const yT = P.h2 + 60, xe = M.shaftEndX + M.L;
  // top chain along the shaft axis
  add([-P.a, 0, 0], [0, 0, 0], [0, yT, 0], `a ${P.a}`, sp);
  add([0, 0, 0], [P.f, 0, 0], [0, yT, 0], `f ${P.f}`, sp);
  add([P.f, 0, 0], [P.f + P.x, 0, 0], [0, yT, 0], `x ${P.x}`, sp);
  add([M.shaftEndX, 0, 0], [M.shoulderX, 0, 0], [0, yT, 0], `E ${M.E}`, sm);
  add([M.shoulderX, 0, 0], [M.footHole1X, 0, 0], [0, yT, 0], `C ${M.C}`, sm);
  add([M.footHole1X, 0, 0], [M.footHole2X, 0, 0], [0, yT, 0], `B ${M.B}`, sm);
  add([-P.a, 0, 0], [xe, 0, 0], [0, yT + 70, 0], `Overall ${Math.round(xe + P.a)}`, sm, { il: true });
  // heights
  const xL = -P.a - 70;
  add([-P.a, -P.h1, 0], [-P.a, 0, 0], [xL + P.a, 0, 0], `h1 ${P.h1}`, sp);
  add([0, 0, 0], [0, P.h2, 0], [xL, 0, 0], `h2 ${P.h2}`, sp);
  add([xe, -M.H, 0], [xe, 0, 0], [70, 0, 0], `H ${M.H}`, sm);
  // flanges
  add([-P.a, 0, -FS.D / 2], [-P.a, 0, FS.D / 2], [0, -(FS.D / 2 + 22), 0], `DN${FS.DN} flange D ${FS.D}`, sfs);
  add([-P.a, 0, -FS.K / 2], [-P.a, 0, FS.K / 2], [0, FS.D / 2 + 22, 0], `K ${FS.K}, ${FS.n} × ⌀${FS.holeD}`, sfs);
  add([0, P.h2, -FD.D / 2], [0, P.h2, FD.D / 2], [FD.D / 2 + 30, 0, 0], `DN${FD.DN} flange D ${FD.D}`, sfd);
  add([0, P.h2, -FD.K / 2], [0, P.h2, FD.K / 2], [FD.D / 2 + 75, 0, 0], `K ${FD.K}, ${FD.n} × ⌀${FD.holeD}`, sfd);
  // shaft ends, bearings
  callout([P.f - P.l / 2, -P.d / 2, 0], [0, -75, 60], `Shaft end d ${P.d} × l ${P.l}`, sp);
  callout([M.shaftEndX + M.E / 2, M.D / 2, 0], [0, 85, 60], `Motor shaft D ${M.D} × E ${M.E}`, sm);
  if (S.brgPumpX != null) callout([S.brgPumpX, B.D / 2, 0], [-60, 110, 60], `Bearing ${B.code}: ${B.d} × ${B.D} × ${B.B}`, sb);
  if (S.brgDriveX != null) callout([S.brgDriveX, B.D / 2, 0], [40, 150, 60], `Bearing ${B.code}: ${B.d} × ${B.D} × ${B.B}`, sb);
  // feet
  const zf = P.n2 / 2, hx = S.casingFootHoleX || [-P.m2 / 2, P.m2 / 2];
  add([hx[0], -P.h1, zf], [hx[1], -P.h1, zf], [0, 0, 150], `m2 ${P.m2}`, sp);
  add([hx[0], -P.h1, -zf], [hx[0], -P.h1, zf], [xL - hx[0] - 60, 0, 0], `n2 ${P.n2}`, sp);
  const xs = S.supportFootX ?? P.w;
  add([xs, -P.h1, -P.n3 / 2], [xs, -P.h1, P.n3 / 2], [0, 0, 0], `n3 ${P.n3}`, sp);
  add([0, -P.h1, zf], [xs, -P.h1, zf], [0, 0, 210], `w ${P.w} (datum assumed)`, sp);
  add([M.footHole2X, -M.H, -M.A / 2], [M.footHole2X, -M.H, M.A / 2], [xe - M.footHole2X + 130, 0, 0], `A ${M.A}`, sm);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const lines = new THREE.LineSegments(g, lineMat); lines.renderOrder = 50; dimGroup.add(lines);
  const coneG = new THREE.ConeGeometry(3.2, 14, 10); coneG.translate(0, -7, 0); const coneM = new THREE.MeshBasicMaterial({ color: '#1b2836', depthTest: false, transparent: true });
  for (const [tip, from] of arrows) { const c = new THREE.Mesh(coneG, coneM); c.position.copy(tip); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tip.clone().sub(from).normalize()); c.renderOrder = 51; dimGroup.add(c); }
  dimGroup.visible = false; scene.add(dimGroup);
}
function toggleDims(on, animate = true) {
  state.dims = on ?? !state.dims; $('#bDims').setAttribute('aria-pressed', state.dims); dimGroup.visible = state.dims; $('#dimbar').hidden = !state.dims;
  if (!state.dims) { for (const d of dimLabels) d.e.style.display = 'none'; if (dimSvg) dimSvg.style.display = 'none'; }
  if (state.dims) {
    if (state.sel) select(null, { refit: false });
    const b = new THREE.Box3().setFromObject(dimGroup).union(asmBox); b.expandByScalar(isPhone() ? 40 : 90);
    if (state.ex > 0.02) { if (animate) playExplode(0, 900); else { $('#ex').value = 0; applyExplode(0); } }
    const v = VIEWS.dims, az = (v[0] * Math.PI) / 180, e = (v[1] * Math.PI) / 180;
    if (!q.has('az')) camGoal.dir = new THREE.Vector3(Math.cos(e) * Math.sin(az), Math.sin(e), Math.cos(e) * Math.cos(az));
    frame(animate, b);
  }
  invalidate();
}
let dimSvg = null;
function layoutDims(w, h) {
  const placed = []; let path = '';
  if (!dimSvg) { dimSvg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); dimSvg.setAttribute('style', 'position:absolute;inset:0;width:100%;height:100%;overflow:visible'); dimSvg.innerHTML = '<path fill="none" stroke="#1b2836" stroke-width="1" stroke-dasharray="3 3" opacity=".7"/>'; labels.insertBefore(dimSvg, labels.firstChild); }
  dimSvg.style.display = '';
  for (const d of dimLabels) {
    _v.copy(d.p).project(camera); if (_v.z > 1) { d.e.style.display = 'none'; continue; }
    d.e.style.display = ''; const bw = d.e.offsetWidth, bh = d.e.offsetHeight; const ax = (_v.x * 0.5 + 0.5) * w, ay = (-_v.y * 0.5 + 0.5) * h; let x = ax - bw / 2, y = ay - bh / 2;
    for (let k = 0; k < 6; k++) { const hit = placed.find((r) => x < r.x + r.w + 3 && x + bw + 3 > r.x && y < r.y + r.h + 2 && y + bh + 2 > r.y); if (!hit) break; y = hit.y - bh - 3; }
    placed.push({ x, y, w: bw, h: bh }); d.e.style.transform = `translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`;
    if (Math.abs(y + bh / 2 - ay) > bh) path += `M${ax.toFixed(1)} ${ay.toFixed(1)}L${(x + bw / 2).toFixed(1)} ${(y + bh).toFixed(1)}`;
  }
  dimSvg.firstChild.setAttribute('d', path);
}

// ---------- picking + measure ----------
const ray = new THREE.Raycaster(); const ndc = new THREE.Vector2();
function pick(ev) {
  const r = canvas.getBoundingClientRect(); ndc.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera);
  const targets = []; for (const p of parts) if (p.obj.visible) targets.push(p.obj);
  const hits = ray.intersectObjects(targets, true);
  for (const h of hits) { if (h.object.userData.cutFace) continue; if (state.cut && plane.distanceToPoint(h.point) < 0) continue; const p = h.object.userData.partRef; if (!p) continue; return { part: p, point: h.point, hit: h }; }
  return null;
}
const meas = { pts: [], group: new THREE.Group(), label: null };
function toggleMeasure(on) {
  state.measure = on ?? !state.measure; $('#bMeas').setAttribute('aria-pressed', state.measure); $('#measbar').hidden = !state.measure; canvas.style.cursor = state.measure ? 'crosshair' : '';
  if (!state.measure) clearMeasure(); invalidate();
}
function clearMeasure() { meas.pts.length = 0; meas.group.clear(); if (meas.label) { meas.label.remove(); meas.label = null; } $('#measOut').textContent = 'Tap two points on the model'; invalidate(); }
function addMeasurePoint(pt) {
  if (meas.pts.length >= 2) clearMeasure();
  if (!meas.group.parent) scene.add(meas.group);
  const size = currentBox(new THREE.Box3()).getSize(new THREE.Vector3()).length();
  const dot = new THREE.Mesh(new THREE.SphereGeometry(Math.max(2.5, size * 0.0035), 16, 12), new THREE.MeshBasicMaterial({ color: '#e0352b', depthTest: false, transparent: true })); dot.position.copy(pt); dot.renderOrder = 60; meas.group.add(dot); meas.pts.push(pt.clone());
  if (meas.pts.length === 2) {
    const g = new THREE.BufferGeometry().setFromPoints(meas.pts); const l = new THREE.Line(g, new THREE.LineBasicMaterial({ color: '#e0352b', depthTest: false, transparent: true })); l.renderOrder = 59; meas.group.add(l);
    const d = meas.pts[0].distanceTo(meas.pts[1]), dv = meas.pts[1].clone().sub(meas.pts[0]);
    const txt = `${d.toFixed(1)} mm`; meas.label = el('div', 'dim meas', txt); labels.appendChild(meas.label);
    $('#measOut').textContent = `${txt}  (ΔX ${Math.abs(dv.x).toFixed(1)}, ΔY ${Math.abs(dv.y).toFixed(1)}, ΔZ ${Math.abs(dv.z).toFixed(1)})`;
  } else $('#measOut').textContent = 'Now tap the second point';
  invalidate();
}

// ---------- UI wiring ----------
function wireUI() {
  document.querySelectorAll('[data-view]').forEach((b) => (b.onclick = () => { if (state.sel) select(null, { refit: false }); setView(b.dataset.view); }));
  $('#ex').addEventListener('input', (e) => { exTween = null; setExplode(e.target.value / 1000); });
  $('#bPlay').onclick = () => { if (state.dims) toggleDims(false); if (exTween) { exTween = null; return; } playExplode(); };
  $('#bReset').onclick = resetAll;
  { const h = $('#hint'); let seen = false; try { seen = localStorage.getItem('pumpHintSeen') === '1'; } catch { /* no storage */ } if (h && !seen && q.get('hint') !== '0') { h.hidden = false; const done = () => { h.hidden = true; try { localStorage.setItem('pumpHintSeen', '1'); } catch { /* no storage */ } }; $('#hintClose').onclick = done; canvas.addEventListener('pointerdown', () => setTimeout(done, 2500), { once: true }); } }
  $('#bCut').onclick = () => toggleCut();
  $('#bDims').onclick = () => toggleDims();
  $('#bBal').onclick = () => toggleBalloons();
  $('#bMeas').onclick = () => toggleMeasure();
  $('#measClear').onclick = clearMeasure;
  $('#bXray').onclick = () => toggleXray();
  $('#bRun').onclick = () => toggleRun();
  $('#bStrip').onclick = () => toggleStrip();
  $('#bSrc').onclick = () => openSources();
  $('#srcClose').onclick = () => { $('#sources').hidden = true; };
  $('#stPrev').onclick = () => { stopAuto(); gotoStep(strip.i - 1); };
  $('#stNext').onclick = () => { stopAuto(); gotoStep(strip.i + 1); };
  $('#stAuto').onclick = () => (strip.auto ? stopAuto() : startAuto());
  $('#stExit').onclick = () => toggleStrip(false);
  $('#runSpeed').addEventListener('input', (e) => { run.speed = +e.target.value / 100; });
  document.querySelectorAll('#cutbar [data-axis]').forEach((b) => (b.onclick = () => setCutAxis(b.dataset.axis)));
  $('#cutPos').addEventListener('input', (e) => { state.cutPos = +e.target.value; updateCut(); });
  $('#cutFlip').onclick = () => { state.cutFlip = !state.cutFlip; updateCut(); };
  $('#sheetHandle').onclick = () => $('#panel').classList.toggle('open');
  $('#search').addEventListener('input', (e) => { const s = e.target.value.trim().toLowerCase(); for (const p of parts) p.row.style.display = !s || p.hay.includes(s) ? '' : 'none'; for (const g of groups) g.head.style.display = !s || g.parts.some((p) => p.hay.includes(s)) ? '' : 'none'; });
  // click vs drag on the canvas
  let down = null;
  canvas.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY, t: performance.now() }; });
  canvas.addEventListener('pointerup', (e) => {
    if (!down) return; const moved = Math.hypot(e.clientX - down.x, e.clientY - down.y); const dt = performance.now() - down.t; down = null; if (moved > 6 || dt > 600) return;
    const h = pick(e);
    if (state.measure) { if (h) addMeasurePoint(snapPoint(h, e)); return; }
    if (h) select(h.part, { focus: false, force: state.sel !== h.part }); else if (state.sel) select(null, { refit: false });
  });
  let lastHover = 0;
  canvas.addEventListener('pointermove', (e) => { if (e.pointerType !== 'mouse' || e.buttons || state.measure) return; const now = performance.now(); if (now - lastHover < 90) return; lastHover = now; const h = pick(e); hover(h ? h.part : null); canvas.style.cursor = h ? 'pointer' : ''; });
  canvas.addEventListener('pointerleave', () => hover(null));
  addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (!$('#sources').hidden) $('#sources').hidden = true; else if (!$('#intro').hidden) { $('#intro').hidden = true; invalidate(); } else if ($('#panel').classList.contains('open')) $('#panel').classList.remove('open'); else if (state.measure) toggleMeasure(false); else if (state.sel) select(null); else if (state.strip) toggleStrip(false); }
    if (state.strip && e.key === 'ArrowRight') { stopAuto(); gotoStep(strip.i + 1); } if (state.strip && e.key === 'ArrowLeft') { stopAuto(); gotoStep(strip.i - 1); } });
}
const REF = q.get('refdir') ? './' + q.get('refdir').replace(/[^\w\/-]/g, '') + '/' : './ref/';
async function setupIntro() {
  if (q.get('intro') === '0' && !q.has('forceintro')) { /* still wire the Photo button if the photo exists */ }
  let credit = null;
  /* 34 site: the reference photo is not shipped, so no intro card and no request for it */
  if (!credit) return;
  const img = $('#introImg'); const ok = await new Promise((res) => { img.onload = () => res(true); img.onerror = () => res(false); img.src = REF + (credit.file || 'photo.jpg'); });
  if (!ok) return;
  const lic = credit.licence || credit.license || '';
  const licHtml = lic && credit.licence_url && /^https:\/\//.test(credit.licence_url) ? `<a href="${esc(credit.licence_url)}" target="_blank" rel="noopener">${esc(lic)}</a>` : esc(lic);
  const bits = [credit.author ? 'Reference photo: ' + esc(credit.author) : 'Reference photo', /wikimedia/i.test(credit.url || '') ? 'Wikimedia Commons' : '', licHtml, credit.changes ? esc(credit.changes) : ''].filter(Boolean).join(' · ');
  const url = credit.url && /^https:\/\//.test(credit.url) ? ` · <a href="${esc(credit.url)}" target="_blank" rel="noopener">Source</a>` : '';
  const note = credit.intro_note || (credit.note ? String(credit.note).split(/(?<=\.)\s+/).slice(0, 2).join(' ') : '');
  $('#introCredit').innerHTML = bits + url + (note ? `<br>${esc(note)}` : '');
  const intro = $('#intro'); $('#bPhoto').hidden = false;
  $('#bPhoto').onclick = () => { intro.hidden = false; };
  $('#introGo').onclick = () => { intro.hidden = true; invalidate(); };
  if (q.get('intro') !== '0') intro.hidden = false;
}


// ---------- scripting API (deterministic, no easing) ----------
let apiRenders = 0;
function setupApi() {
  const dirOf = (azDeg, elDeg) => { const az = (azDeg * Math.PI) / 180, e = (elDeg * Math.PI) / 180; return new THREE.Vector3(Math.cos(e) * Math.sin(az), Math.sin(e), Math.cos(e) * Math.cos(az)); };
  const set = (s = {}) => {
    const has = (k) => Object.prototype.hasOwnProperty.call(s, k) && s[k] !== undefined;
    exTween = null; if (strip.tween) stepStripTween(Infinity); stopAuto(); camGoal.active = false; camGoal.dir = null;
    if (has('bg')) { scene.background = new THREE.Color(s.bg); document.body.style.background = s.bg; stage.style.background = s.bg; }
    if (has('ui')) { document.body.classList.toggle('noui', s.ui === false); if (s.ui === false) { $('#intro').hidden = true; $('#sources').hidden = true; } }
    if (has('panel')) $('#app').classList.toggle('nopanel', !s.panel);
    if (has('ui') || has('panel')) resize();
    if (has('dims') && !!s.dims !== state.dims) toggleDims(!!s.dims, false);
    if (has('step')) { const n = s.step ? Math.round(+s.step) : 0; if (n > 0) { if (!state.strip) toggleStrip(true, false); gotoStep(n - 1, false); if (strip.tween) stepStripTween(Infinity); } else if (state.strip) toggleStrip(false, false); }
    if (has('run')) {
      if (!!s.run !== state.run) { const hadX = state.xray; toggleRun(!!s.run); if (s.run && run.autoXray) { run.autoXray = false; if (!hadX) toggleXray(false); } }
      if (state.run) run.frozen = true;
    }
    if (has('ex') && !(has('step') && s.step)) { if (state.strip) toggleStrip(false, false); const t = clamp01(+s.ex || 0); $('#ex').value = Math.round(t * 1000); applyExplode(t); }
    if (state.run) { if (has('runt')) { run.t = +s.runt || 0; run.angle = run.t * 9; } applyRun(); }
    if (has('xray') && !!s.xray !== state.xray) toggleXray(!!s.xray);
    if (has('cut') && !!s.cut !== state.cut) toggleCut(!!s.cut);
    if (has('axis') && s.axis !== state.cutAxis) setCutAxis(String(s.axis).toLowerCase());
    if (has('cutpos')) state.cutPos = +s.cutpos || 0;
    if (has('flip')) state.cutFlip = !!s.flip;
    if (has('axis') || has('cutpos') || has('flip') || has('cut')) updateCut();
    if (has('balloons') && !!s.balloons !== state.balloons) toggleBalloons(!!s.balloons);
    if (has('sel')) { const p = s.sel ? parts.find((x) => x.id === s.sel) : null; if (p !== state.sel) select(p || null, { focus: false, scroll: false, refit: false, force: true }); }
    // camera
    camGoal.active = false; exTween = null;
    if (has('az') || has('el') || has('dist') || has('target') || s.fit) {
      const cur = camDir(); const curEl = (Math.asin(Math.max(-1, Math.min(1, cur.y))) * 180) / Math.PI, curAz = (Math.atan2(cur.x, cur.z) * 180) / Math.PI;
      const dir = dirOf(has('az') ? +s.az : curAz, has('el') ? +s.el : curEl);
      const target = controls.target.clone(); let dist = camera.position.distanceTo(controls.target);
      if (s.fit) { const f = fitDistance(currentBox(new THREE.Box3()), dir); target.copy(f.centre); dist = f.dist; }
      if (has('target') && Array.isArray(s.target)) target.set(+s.target[0], +s.target[1], +s.target[2]);
      if (has('dist')) dist = +s.dist;
      camGoal.target.copy(target); camGoal.dist = dist; camGoal.dir = dir; snapCamera();
    }
    const d = controls.enableDamping; controls.enableDamping = false; controls.update(); controls.enableDamping = d;
    root.updateMatrixWorld(true); shadowDirty = true; renderNow(); apiRenders++;
    return true;
  };
  window.__viewer = {
    set, canvas,
    parts: () => parts.map((p) => ({ n: p.no, id: p.id, name: p.name, qty: p.qty, material: p.material, spec: p.spec, std: p.std || null, group: p.sub.name })),
    steps: () => STEPS.map((st, i) => ({ n: i + 1, title: st.title, text: st.text })),
    state: () => ({ ex: state.ex, cut: state.cut, axis: state.cutAxis, cutpos: state.cutPos, run: state.run, xray: state.xray, step: state.strip ? strip.i + 1 : 0, dims: state.dims, balloons: state.balloons, sel: state.sel ? state.sel.id : null, renders: renderCount }),
  };
}
function resetAll() {
  exTween = null; if (state.strip) toggleStrip(false, false); if (state.run) toggleRun(false); if (state.cut) toggleCut(false); if (state.dims) toggleDims(false, false);
  if (state.balloons) toggleBalloons(false); if (state.measure) toggleMeasure(false); if (state.xray) toggleXray(false);
  state.cutFlip = false; state.isolate = false; if (state.sel) select(null, { refit: false });
  for (const g of groups) { g.visible = true; for (const p of g.parts) p.visible = true; const c = g.head && g.head.querySelector('input'); if (c) c.checked = true; }
  $('#search').value = ''; $('#search').dispatchEvent(new Event('input'));
  $('#ex').value = 0; applyExplode(0); paint(); setView('iso', true);
}
let renderCount = 0;
// ---------- render loop ----------
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); invalidate();
}
function renderNow() {
  if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
  renderer.render(scene, camera);
  renderCount++;
  const w = stage.clientWidth, h = stage.clientHeight;
  if (state.balloons) layoutBalloons(w, h);
  if (state.dims) layoutDims(w, h);
  if (meas.label && meas.pts.length === 2) { _v.copy(meas.pts[0]).add(meas.pts[1]).multiplyScalar(0.5).project(camera); meas.label.style.transform = `translate(${((_v.x * 0.5 + 0.5) * w).toFixed(1)}px,${((-_v.y * 0.5 + 0.5) * h - 30).toFixed(1)}px) translateX(-50%)`; }
  dirty = false;
}
function loop(now) {
  requestAnimationFrame(loop);
  if (exTween) {
    const k = clamp01((now - exTween.t0) / exTween.dur); const t = exTween.from + (exTween.to - exTween.from) * k;
    $('#ex').value = Math.round(t * 1000); applyExplode(t); if (!state.sel) { const f = fitDistance(currentBox(new THREE.Box3()), camGoal.dir || camDir()); camGoal.target.copy(f.centre); camGoal.dist = f.dist; camGoal.active = true; }
    if (k >= 1) exTween = null; dirty = true;
  }
  if (strip.tween) { stepStripTween(now); dirty = true; }
  if (state.run && !run.frozen) { const dt = Math.min(0.05, (now - (run.last || now)) / 1000); run.last = now; run.t += dt * run.speed; run.angle += dt * run.speed * 9; applyRun(); dirty = true; }
  if (stepCamera()) dirty = true;
  if (controls.update()) dirty = true;
  if (dirty) renderNow();
}

// ---------- measure snap ----------
function snapPoint(h, ev) {
  const hit = h.hit; const g = hit && hit.object.geometry; if (!hit || !hit.face || !g) return h.point;
  const r = canvas.getBoundingClientRect(); let best = null, bd = isPhone() ? 14 : 9;
  for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
    const v = new THREE.Vector3().fromBufferAttribute(g.attributes.position, i).applyMatrix4(hit.object.matrixWorld); _v.copy(v).project(camera);
    const d = Math.hypot((_v.x * 0.5 + 0.5) * r.width - (ev.clientX - r.left), (-_v.y * 0.5 + 0.5) * r.height - (ev.clientY - r.top)); if (d < bd) { bd = d; best = v; }
  }
  return best || h.point;
}

// ---------- X-ray ----------
function toggleXray(on) { state.xray = on ?? !state.xray; $('#bXray').setAttribute('aria-pressed', state.xray); paint(); }

// ---------- run mode: rotating assembly + flow markers ----------
const SPIN_FALLBACK = /^(frame-(shaft|sleeve|sleeve-oring|seal-(collar|grub|spring|carrier|oring-dyn|face)|deflector|circlip|key)|wetend-impeller.*|drive-(hub-.*|spacer|element-.*|bolts-[pm]|nuts(-[pm])?)|motor-(key|shaft|rotor|fan|fan-circlip|vring))$/;
const run = { t: 0, angle: 0, speed: 1, last: 0, flow: null, seeds: [], frozen: false, autoXray: false, spinners: null };
function spinners() {
  if (run.spinners) return run.spinners; const any = parts.some((p) => p.spin || p.spinChildren);
  run.spinners = { groups: [], kids: [] };
  for (const p of parts) {
    const onAxis = Math.abs(p.base.y) < 0.01 && Math.abs(p.base.z) < 0.01;
    if ((p.spin || (!any && SPIN_FALLBACK.test(p.id)) || (any && !p.spinChildren && SPIN_FALLBACK.test(p.id))) && onAxis) run.spinners.groups.push(p.obj);
    if (Array.isArray(p.spinChildren)) for (const c of p.spinChildren) if (c && c.obj && c.obj.isObject3D) run.spinners.kids.push(c);
  }
  return run.spinners;
}
const FLOW_N = 220;
function buildFlow() {
  const geo = new THREE.SphereGeometry(3.4, 8, 6); const mat = new THREE.MeshBasicMaterial({ color: '#0a84ff' });
  const m = new THREE.InstancedMesh(geo, mat, FLOW_N); m.frustumCulled = false; m.raycast = () => {}; m.renderOrder = 1;
  let sd = 7; const rnd = () => { sd = (sd * 9301 + 49297) % 233280; return sd / 233280; };
  for (let i = 0; i < FLOW_N; i++) run.seeds.push({ ph: rnd(), rho: Math.sqrt(rnd()), phi: rnd() * Math.PI * 2, lane: rnd() });
  run.flow = m; scene.add(m);
}
const _m4 = new THREE.Matrix4(), _fp = new THREE.Vector3();
function flowPos(s, sd, out) {
  const P = D.pump, S = D.stack || {}; const eyeR = (S.impellerEyeD || 72) / 2 - 8, R2 = (P.D2 || 200) / 2, TAU = Math.PI * 2;
  const pipeR = (D.flangeS.bore || 65) / 2 - 6; const lane = (sd.lane - 0.5) * ((S.impellerOutletB2 || 14) - 6);
  if (s < 0.3) { const k = s / 0.3; const r = sd.rho * (pipeR + (eyeR - pipeR) * k); const x = -P.a - 230 + (P.a + 230 - 14) * k; return out.set(x, r * Math.cos(sd.phi), r * Math.sin(sd.phi)); }
  if (s < 0.5) { const k = (s - 0.3) / 0.2; const r0 = sd.rho * eyeR; const r = r0 + (R2 - 2 - r0) * Math.pow(k, 0.85); const th = sd.phi + k * 2.2; const x = -14 + (14 + lane) * Math.min(1, k * 2.5); return out.set(x, r * Math.cos(th), r * Math.sin(th)); }
  const thC = sd.phi + 2.2; let th0 = ((thC % TAU) + TAU) % TAU;                 // angle where the marker leaves the impeller
  const g = 0.3; const Rv = (t) => 112 + 34 * clamp01((t - g) / (TAU - 2 * g));
  const yTop = P.h2 - 40;
  if (s < 0.86) { const k = (s - 0.5) / 0.36; const th = th0 + (TAU - th0) * k; const r = R2 + 3 + (Rv(th) - 10 - R2) * (0.35 + 0.5 * sd.rho) * Math.min(1, k * 3 + 0.25); return out.set(lane, r * Math.cos(th), r * Math.sin(th)); }
  const k = (s - 0.86) / 0.14; const rE = R2 + 3 + (Rv(TAU) - 10 - R2) * (0.35 + 0.5 * sd.rho); const z0 = (sd.rho - 0.5) * 8;
  const nr = (D.flangeD.bore || 40) / 2 - 5; const y = rE + (P.h2 + 230 - rE) * k; const squeeze = 1 - clamp01((y - rE) / Math.max(1, yTop - rE));
  return out.set(lane * (0.4 + 0.6 * squeeze) * 0.8, y, z0 * squeeze + (sd.lane - 0.5) * nr * (1 - squeeze));
}
function applyRun() {
  const sp = spinners(); for (const o of sp.groups) o.rotation.x = -run.angle; for (const c of sp.kids) c.obj.rotation.x = -run.angle * (c.ratio ?? 1);   // clockwise viewed from the drive end
  if (run.flow) { for (let i = 0; i < FLOW_N; i++) { const sd = run.seeds[i]; const s = (sd.ph + run.t * 0.16) % 1; flowPos(s, sd, _fp); _m4.makeTranslation(_fp.x, _fp.y, -_fp.z); run.flow.setMatrixAt(i, _m4); } run.flow.instanceMatrix.needsUpdate = true; }
  shadowDirty = false;
}
function toggleRun(on) {
  state.run = on ?? !state.run; $('#bRun').setAttribute('aria-pressed', state.run); $('#runbar').hidden = !state.run;
  if (state.run) {
    if (state.strip) toggleStrip(false);
    if (state.ex > 0.02) { exTween = null; $('#ex').value = 0; applyExplode(0); frame(true); }
    if (!run.flow) buildFlow(); run.flow.visible = true; run.last = 0;
    if (!state.cut && !state.xray) { run.autoXray = true; toggleXray(true); }
    applyRun();
  } else {
    if (run.flow) run.flow.visible = false; if (run.autoXray) { run.autoXray = false; toggleXray(false); }
    const sp = spinners(); for (const o of sp.groups) o.rotation.x = 0; for (const c of sp.kids) c.obj.rotation.x = 0; invalidate(true);
  }
  invalidate();
}

// ---------- guided strip-down ----------
// Steps are data. `ids` are regular expressions on part ids (missing ids are simply skipped).
// move: 'ex' = the part's own explode vector, 'bench' = bench position + sub-assembly offset + explode vector, [x,y,z] = fixed vector.
// after: 'hide' = parts are cleared away once the step is passed. clear: true = everything moved so far is cleared first.
const BENCH = [130, 0, 640];   // z is recomputed from the assembled width when the strip-down starts
const UNIT = '^frame-|^wetend-(impeller|gasket|cover|wear-ring-back)|^drive-hub-pump$';
const STEPS = [
  { title: 'Isolate, drain and make safe', text: 'Lock off the motor supply and prove it dead, close the suction and discharge valves, release any pressure, then drain the casing and the bearing-frame oil. The pipework and the casing stay where they are: this is a back pull-out pump.', ids: ['^wetend-drain-plug$', '^frame-drain$'], move: 'ex', scale: 0.5, after: 'hide', focus: '^wetend-casing$|^frame-housing$' },
  { title: 'Remove the coupling guard', text: 'Undo the guard fixings and lift the guard clear to expose the spacer coupling.', ids: ['^drive-guard'], move: 'ex', after: 'hide', focus: '^drive-(guard|spacer|hub)' },
  { title: 'Drop out the coupling spacer', text: 'Remove the coupling bolts and lift out the spacer and flexible elements. This opens the gap between the shaft ends that the rotating unit needs to come back into. The motor does not move.', ids: ['^drive-(bolts-[pm]|nuts(-[pm])?|spacer|element-[pm])$'], move: 'ex', after: 'hide', focus: '^drive-(spacer|hub)' },
  { title: 'Release the unit', text: 'Remove the support-foot bolts and the nuts on the casing studs. The studs stay in the casing.', ids: ['^drive-support-bolts$', { re: '^wetend-stud-nuts$', move: [120, 0, 0] }], move: 'ex', scale: 1, after: 'hide', focus: '^wetend-(cover|studs)|^frame-(adaptor|foot)' },
  { title: 'Withdraw the back pull-out unit', text: 'Use the two jacking screws in the adaptor flange to break the joint, then slide the bearing frame, cover and impeller straight back into the spacer gap. The casing stays bolted into the pipework, so no pipe joints are disturbed.', ids: [UNIT], move: [96, 0, 0], focus: '^wetend-casing$|' + UNIT },
  { title: 'Lift the unit to the bench', text: 'Sling the unit, lift it clear of the baseplate and set it down for stripping.', ids: [UNIT], move: BENCH, focus: '^wetend-casing$|^drive-baseplate$|' + UNIT, wide: true },
  { title: 'Impeller', text: 'Hold the shaft at the coupling end, undo the impeller nut, then draw off the washer, impeller and key. Check the wear-ring clearance while it is off.', ids: ['^wetend-impeller'], move: 'bench' },
  { title: 'Cover and gasket', text: 'Lift the casing cover off over the shaft sleeve; the mechanical seal seat comes away inside it. Fit a new casing gasket on rebuild.', ids: ['^wetend-(gasket|cover|wear-ring-back)$'], move: 'bench' },
  { title: 'Seal, bearings and shaft', text: 'Pull the coupling hub and key off the shaft end. Take off the seal gland, mechanical seal and sleeve, then the deflector and frame adaptor. Remove the bearing covers, press the shaft out with its bearings and pull the bearings from their seats. Lay everything out in order.', ids: ['^frame-', '^drive-hub-pump$'], move: 'bench', stagger: true, wide: true },
  { title: 'Motor: cowl, fan and terminal box', text: 'With the pump parts cleared away, start on the motor. Disconnect and label the supply leads, then remove the fan cowl, the fan and its circlip, and the terminal-box lid and block.', ids: ['^motor-(cowl-screws|fan-cowl|fan-circlip|fan|tbox-.*|terminal-block|cable-gland|rating-plate|lifting-eye|earth-stud)$'], move: 'ex', clear: true, focus: '^motor-' },
  { title: 'Motor: endshields and rotor', text: 'Pull the coupling hub and key, remove the endshield bolts, then ease off the endshields and withdraw the rotor without touching the windings. The bearings come off the shaft with a puller.', ids: ['^drive-hub-motor$', '^motor-(key|de-bolts|de-shield|de-bearing|nde-bolts|nde-shield|nde-bearing|wave-washer|shaft|rotor|vring|de-cap|nde-cap|.*bearing.*)$'], move: 'ex', focus: '^motor-|^drive-hub-motor$' },
  { title: 'Motor: stator', text: 'The stator core and winding sit in the finned frame. In practice they stay there unless the motor is being rewound; they are drawn out here to show them.', ids: ['^motor-(stator|slot-liners)'], move: 'ex', focus: '^motor-' },
  { title: 'Rebuild in reverse', text: 'Reassembly is the reverse of the strip-down: new gaskets and O-rings, bearings fitted square, fasteners tightened evenly, then check coupling alignment before the guard goes back on.', ids: [], reset: true },
];
function stripPlan(i) {
  // returns Map part -> {vec, hidden} and the highlighted set for step i
  const plan = new Map(); const hl = new Set();
  for (const p of parts) plan.set(p, { vec: new THREE.Vector3(), hidden: false, moved: false, order: 0 });
  for (let k = 0; k <= i && k < STEPS.length; k++) {
    const st = STEPS[k]; if (st.reset) { for (const v of plan.values()) { v.vec.set(0, 0, 0); v.hidden = false; v.moved = false; } continue; }
    if (st.clear) for (const v of plan.values()) if (v.moved) v.hidden = true;
    const res = st.ids.map((x) => (typeof x === 'string' ? { r: new RegExp(x), move: st.move } : { r: new RegExp(x.re), move: x.move ?? st.move })); let n = 0;
    for (const p of parts) {
      const hit = res.find((r) => r.r.test(p.id)); if (!hit) continue; const v = plan.get(p); const sc = st.scale ?? 1; const mv = hit.move;
      if (mv === 'ex') v.vec.set(p.ex[0] * sc, p.ex[1] * sc, p.ex[2] * sc);
      else if (mv === 'bench') v.vec.set(BENCH[0] + p.sub.offset[0] + p.ex[0], BENCH[1] + p.sub.offset[1] + p.ex[1], BENCH[2] + p.sub.offset[2] + p.ex[2]);
      else if (Array.isArray(mv)) v.vec.set(mv[0], mv[1], mv[2]);
      v.moved = true; v.order = n++; if (k === i) hl.add(p); else if (st.after === 'hide') v.hidden = true;
    }
  }
  return { plan, hl };
}
function gotoStep(i, animate = true) {
  i = Math.max(0, Math.min(STEPS.length - 1, i)); const prev = strip.i; strip.i = i; const st = STEPS[i]; const { plan, hl } = stripPlan(i);
  strip.hl = hl; const moving = [];
  for (const p of parts) {
    const v = plan.get(p); p.stripGoal = v.vec; const wasHidden = p.stripHidden; p.stripHidden = v.hidden;
    if (wasHidden && !v.hidden) p.off.copy(v.vec);                               // reappearing parts do not fly in
    if (p.off.distanceToSquared(v.vec) > 0.01) moving.push({ p, from: p.off.clone(), to: v.vec.clone(), order: v.order });
  }
  const n = moving.length; moving.sort((a, b) => b.to.lengthSq() - a.to.lengthSq());
  moving.forEach((m, k) => { m.delay = st.stagger && i > prev && n > 1 ? 0.6 * (k / (n - 1)) : 0; });
  const dur = animate ? (st.stagger && i > prev ? 3200 : 1300) : 0;
  strip.tween = n ? { moving, t0: performance.now(), dur } : null; if (!animate && strip.tween) stepStripTween(performance.now() + 1);
  // caption
  $('#stCount').textContent = `Step ${i + 1} of ${STEPS.length}`; $('#stTitle').textContent = st.title; $('#stText').textContent = st.text;
  $('#stPrev').disabled = i === 0; $('#stNext').disabled = i === STEPS.length - 1;
  paint();
  // camera: frame the parts of this step at their goal positions (plus focus context)
  const b = new THREE.Box3(); const fr = st.focus ? new RegExp(st.focus) : null;
  for (const p of parts) { if (p.stripHidden || !p.visible) continue; if (hl.has(p) || (fr && fr.test(p.id))) { _b.copy(p.box).translate(p.stripGoal); b.union(_b); } }
  if (b.isEmpty() || st.reset) { b.makeEmpty(); for (const p of parts) if (!p.stripHidden && p.visible) { _b.copy(p.box).translate(p.stripGoal); b.union(_b); } }
  const size = b.getSize(new THREE.Vector3()).length(); b.expandByScalar(Math.max(size * 0.12, 60));
  if (!camGoal.dir) camGoal.dir = camDir(); if (camGoal.dir.y < 0.2 || Math.abs(camGoal.dir.y) > 0.9) { const v = VIEWS.iso; const az = (v[0] * Math.PI) / 180, e = (v[1] * Math.PI) / 180; camGoal.dir = new THREE.Vector3(Math.cos(e) * Math.sin(az), Math.sin(e), Math.cos(e) * Math.cos(az)); }
  frame(animate, b);
}
function stepStripTween(now) {
  const tw = strip.tween; if (!tw) return; const k = tw.dur ? clamp01((now - tw.t0) / tw.dur) : 1;
  for (const m of tw.moving) { m.p.off.lerpVectors(m.from, m.to, m.delay > 0 ? ease(clamp01((k - m.delay) / 0.4)) : ease(k)); m.p.obj.position.copy(m.p.base).add(m.p.off); }
  updateEnv(); if (k >= 1) strip.tween = null;
}
function startAuto() { strip.auto = setInterval(() => { if (strip.i >= STEPS.length - 1) { stopAuto(); return; } gotoStep(strip.i + 1); }, 5200); $('#stAuto').innerHTML = '&#10073;&#10073; Pause'; if (strip.i >= STEPS.length - 1) gotoStep(0); }
function stopAuto() { if (strip.auto) clearInterval(strip.auto); strip.auto = null; $('#stAuto').innerHTML = '&#9654; Play'; }
function toggleStrip(on, animate = true) {
  on = on ?? !state.strip; if (on === state.strip) return; state.strip = on; $('#bStrip').setAttribute('aria-pressed', on); $('#stripcard').hidden = !on; $('#explodebar').hidden = on; $('#app').classList.toggle('stripping', on);
  if (on) {
    if (state.run) toggleRun(false); if (state.dims) toggleDims(false); if (state.sel) select(null, { refit: false });
    BENCH[2] = Math.round(asmBox.max.z + 330); exTween = null; $('#ex').value = 0; applyExplode(0); gotoStep(0, animate);
  } else {
    stopAuto(); strip.tween = null; strip.hl = new Set(); for (const p of parts) { p.stripHidden = false; } applyExplode(0); paint(); frame(animate);
  }
}

// ---------- standards and sources ----------
let srcLoaded = false;
async function openSources() {
  const box = $('#sources'); box.hidden = false; if (srcLoaded) return; srcLoaded = true; const body = $('#srcBody');
  let data = null; try { const r = await fetch(REF + 'dims-verified.json'); if (r.ok) data = await r.json(); } catch { /* none */ }
  const items = data ? (Array.isArray(data) ? data : data.items || data.rows || []) : [];
  if (!items.length) { body.innerHTML = `<p>Key envelope sizes follow ISO 2858 (pump), EN 1092 PN16 (flanges), ISO 15 (bearings), IEC 60072-1 (motor frame) and DIN 6885 (keys). Sizes not fixed by a standard are illustrative.</p>`; return; }
  const cls = (s) => (/^verified/i.test(s) ? 'ok' : /^corrected/i.test(s) ? 'ok' : /reported/i.test(s) ? 'rep' : 'no');
  const link = (it) => { const t = esc(it.source_title || ''); return it.source_url && /^https:\/\//.test(it.source_url) ? `<a href="${esc(it.source_url)}" target="_blank" rel="noopener">${t || 'Source'}</a>` : t; };
  const val = (it) => { const v = it.verified_value ?? it.value_in_dims_json; return v == null ? '' : esc(typeof v === 'object' ? JSON.stringify(v) : v) + (it.unit ? ' ' + esc(it.unit) : ''); };
  const count = {}; for (const it of items) { const k = String(it.status || 'not stated').toLowerCase(); count[k] = (count[k] || 0) + 1; }
  let html = `<p class="srcSum">${items.length} values checked: ${Object.entries(count).map(([k, n]) => `${n} ${esc(k)}`).join(', ')}. Standards are usually read through manufacturers' published reproductions of the tables, as linked.</p><div class="srcTable"><table><thead><tr><th>Dimension</th><th>Value</th><th>Status</th><th>Source</th></tr></thead><tbody>`;
  for (const it of items) html += `<tr><td>${esc(it.key || '')}${it.note ? `<small>${esc(it.note)}</small>` : ''}</td><td class="num">${val(it)}</td><td><span class="st ${cls(String(it.status || ''))}">${esc(it.status || '')}</span></td><td>${link(it)}</td></tr>`;
  html += '</tbody></table></div>';
  const cnv = data && data._could_not_verify; if (Array.isArray(cnv) && cnv.length) html += `<h3>Could not be verified</h3><ul>${cnv.map((x) => `<li>${esc(typeof x === 'string' ? x : x.item || x.key || JSON.stringify(x))}${x && x.reason ? ': ' + esc(x.reason) : ''}</li>`).join('')}</ul>`;
  body.innerHTML = html;
}
