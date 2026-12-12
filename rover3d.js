// Amphiclean R4.4: the whole assembled rover in 3D (three.js r186).
// Loaded on demand by index.html when the 3D section comes near the screen.
// Data: models/rover.json (piece list) + models/rover.dat (gzip: Uint16 positions in each piece's box, Int8 normals, indices).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const AC = window.AC3;
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const t = k => AC.t(k), esc = AC.esc, pad2 = AC.pad2, reduce = AC.reduce, lang = () => AC.lang();
const st = $('#r3stage'), cv = $('#r3cv'), card = $('#r3card'), cats = $('#r3cats'), exIn = $('#r3ex');
const cl = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const io = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2, out = x => 1 - Math.pow(1 - x, 3);

// team's exploded-view directions per group (x bow→stern, y up, z = left side)
const EXP = { hull: { k: .45 }, inside: { up: 150, k: .55 }, deck: { up: 250, k: .3 }, floats: { out: 200, up: 20, k: .25 }, rear: { x: 40, out: 150, upC: 210, k: .45 }, front: { x: -30, out: 150, upC: 190, k: .45 }, arm: { x: -150, up: 200, k: .5 }, basket: { up: 330, k: .45 }, cabin: { x: 80, up: 400, k: .5 }, shark: { x: -170, up: 50, out: 40, k: .5 } };
// materials tuned to the real things: satin black PLA, glossy red trim, steel, brass, rubber, EPS foam
const MAT = {
  print: { color: 0x2c2e32, roughness: .5, metalness: 0, specularIntensity: .6, sheen: .25, sheenRoughness: .6, sheenColor: 0x9aa0a8 },
  red: { color: 0xd7342a, roughness: .38, metalness: 0, clearcoat: .45, clearcoatRoughness: .3 },
  JGA25: { color: 0xb9bfc5, roughness: .32, metalness: 1 },
  RS385: { color: 0xc3c8cd, roughness: .28, metalness: 1 },
  Tyre: { color: 0x141516, roughness: .86, metalness: 0, sheen: .4, sheenRoughness: .8, sheenColor: 0x3a3a3a },
  Axle: { color: 0xd4d8dc, roughness: .2, metalness: 1 },
  Prop: { color: 0xd1a865, roughness: .26, metalness: 1 },
  EPS: { color: 0xf1efe8, roughness: 1, metalness: 0, sheen: .6, sheenRoughness: .9, sheenColor: 0xffffff }
};
const HI = new THREE.Color(0xe8392c), HIE = new THREE.Color(0x3a0805), BLACK = new THREE.Color(0x050505);

// ---------- renderer, scene, camera ----------
const coarseP = matchMedia('(pointer: coarse)').matches;
const useAO = !coarseP && !reduce; // ambient occlusion on computers; phones keep it light
const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, powerPreference: 'high-performance', ...(useAO ? { outputBufferType: THREE.HalfFloatType } : {}) });
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
renderer.setClearColor(0x000000, 0);
renderer.toneMapping = THREE.NeutralToneMapping; // product-render look, keeps the red true
renderer.toneMappingExposure = 1.15;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.shadowMap.autoUpdate = false; // only re-render shadows when pieces move

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
const room = new RoomEnvironment();
scene.environment = pmrem.fromScene(room, .04).texture;
scene.environmentIntensity = .8;
scene.environmentRotation.set(0, -.8, 0);
room.dispose(); pmrem.dispose();

scene.add(new THREE.HemisphereLight(0xeef2ff, 0x101012, .35));
const key = new THREE.DirectionalLight(0xfff6ec, 2.6);
key.castShadow = true;
key.shadow.mapSize.set(coarseP ? 2048 : 4096, coarseP ? 2048 : 4096);
key.shadow.normalBias = .5; key.shadow.bias = -.0003; key.shadow.intensity = .9; key.shadow.radius = 6;
scene.add(key, key.target);
const rim = new THREE.DirectionalLight(0xc4d2ff, 1.4);
const fill = new THREE.DirectionalLight(0xffffff, .45);
scene.add(rim, fill);

const camera = new THREE.PerspectiveCamera(30, 1, 5, 20000);
const controls = new OrbitControls(camera, cv);
controls.enableDamping = true; controls.dampingFactor = .08;
controls.enablePan = false;
controls.rotateSpeed = .75;
controls.minPolarAngle = .15; controls.maxPolarAngle = 1.48; // never go under the floor
controls.autoRotate = !reduce; controls.autoRotateSpeed = .55;
const coarse = matchMedia('(pointer: coarse)').matches;
controls.touches = { ONE: coarse ? null : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };
cv.style.touchAction = coarse ? 'pan-y' : 'none'; // phones keep one-finger page scroll

const root = new THREE.Group(); scene.add(root);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShadowMaterial({ opacity: .55 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

// ---------- state ----------
let D = null, P = [], CI = {}, ready = false, vis = false, home = null, box = new THREE.Box3(), sphere = new THREE.Sphere(), edges = null;
const S = { mode: 'explore', sel: null, grp: null, step: 0, E: 0, idleAt: 0, intro: false, active: false };
const TW = [];
function tw(o, k, to, d, e = io, delay = 0) {
  for (let i = TW.length - 1; i >= 0; i--) if (TW[i].o === o && TW[i].k === k) TW.splice(i, 1);
  if (reduce || d <= 0) { o[k] = to; return }
  TW.push({ o, k, from: o[k], to, t0: performance.now() + delay, d, e });
}
const tweenVec = (v, to, d, e = io) => ['x', 'y', 'z'].forEach(a => tw(v, a, to[a], d, e));

// ---------- load ----------
async function load() {
  st.classList.add('loading');
  const [meta, res] = await Promise.all([fetch('models/rover.json').then(r => r.json()), fetch('models/rover.dat')]);
  const tot = +res.headers.get('Content-Length') || 2982112, rd = res.body.getReader(), ch = []; let got = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; ch.push(value); got += value.length; $('#r3lb').style.transform = 'scaleX(' + Math.min(1, got / tot).toFixed(3) + ')'; $('#r3ln').textContent = (got / 1048576).toFixed(1) + ' / ' + (tot / 1048576).toFixed(1) + ' MB' }
  const ab = await new Response(new Blob(ch).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
  D = meta; D.catsFull = meta.cats; D.cats = meta.cats.map(c => c.id); D.cats.forEach((c, i) => CI[c] = i);
  const mats = {};
  for (const p of D.pieces) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(ab.slice(p.op, p.op + p.nv * 6)), 3, true));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(ab.slice(p.on, p.on + p.nv * 3)), 3, true));
    g.setIndex(new THREE.BufferAttribute(p.i32 ? new Uint32Array(ab.slice(p.oi, p.oi + p.nt * 12)) : new Uint16Array(ab.slice(p.oi, p.oi + p.nt * 6)), 1));
    g.computeBoundingSphere();
    const kind = p.bought || (p.red ? 'red' : 'print');
    const m = new THREE.MeshPhysicalMaterial({ ...MAT[kind], side: THREE.DoubleSide });
    if (kind === 'EPS') { m.polygonOffset = true; m.polygonOffsetFactor = 2; m.polygonOffsetUnits = 8 } // foam sits under the cage struts
    const mesh = new THREE.Mesh(g, m);
    mesh.position.fromArray(p.mn); mesh.scale.fromArray(p.mx.map((v, a) => (v - p.mn[a]) || 1e-3));
    mesh.castShadow = true;
    if (kind === 'EPS') { const k = [.985, .9, .9]; for (let a = 0; a < 3; a++) { const c = (p.mn[a] + p.mx[a]) / 2, h = (p.mx[a] - p.mn[a]) * k[a]; mesh.position.setComponent(a, c - h / 2); mesh.scale.setComponent(a, h || 1e-3) } } // foam sits inside the cage struts
    const holder = new THREE.Group(); holder.add(mesh); root.add(holder);
    const o = { p, mesh, holder, m, base: m.color.clone(), ex: new THREE.Vector3(), dir: new THREE.Vector3(0, 1, 0), g: 0, fly: 0, slide: 0, hi: 0, dim: 0 };
    mesh.userData.o = o; P.push(o);
    box.expandByPoint(new THREE.Vector3().fromArray(p.mn)).expandByPoint(new THREE.Vector3().fromArray(p.mx));
  }
  // centre the rover on the floor
  const c = box.getCenter(new THREE.Vector3());
  root.position.set(-c.x, -box.min.y, -c.z);
  box.getBoundingSphere(sphere); const R = sphere.radius;
  floor.scale.set(R * 5, R * 5, 1); floor.position.y = 0;
  key.position.set(-R * 1.1, R * 2.2, R * 1.3);
  const sc = key.shadow.camera; sc.left = -R * 1.4; sc.right = R * 1.4; sc.top = R * 1.4; sc.bottom = -R * 1.4; sc.near = R * .5; sc.far = R * 5; sc.updateProjectionMatrix();
  rim.position.set(R * 1.2, R * .8, -R * 1.6); fill.position.set(R * 1.6, R * .5, R * 1.2);
  if (useAO) setupAO(R);
  camera.near = R * .08; camera.far = R * 14; camera.updateProjectionMatrix();
  // explode vectors (same rule as the team's viewer)
  const cc = {};
  for (const o of P) { const q = cc[o.p.cat] || (cc[o.p.cat] = { s: new THREE.Vector3(), n: 0 }); q.s.add(new THREE.Vector3().fromArray(o.p.c)); q.n++ }
  for (const o of P) {
    const e = EXP[o.p.cat] || { k: .4 }, m = cc[o.p.cat].s.clone().divideScalar(cc[o.p.cat].n), sg = o.p.side === 'L' ? 1 : o.p.side === 'R' ? -1 : 0;
    o.ex.set(e.x || 0, (e.up || 0) + (sg ? 0 : (e.upC || 0)), (e.out || 0) * sg).add(new THREE.Vector3().fromArray(o.p.c).sub(m).multiplyScalar(e.k));
    if (o.ex.lengthSq() > 1) o.dir.copy(o.ex).normalize();
  }
  const tgt = new THREE.Vector3(0, (box.max.y - box.min.y) * .4, 0);
  home = { tgt, pos: tgt.clone().add(new THREE.Vector3(-.5, .42, .9).normalize().multiplyScalar(fitDist(R))) };
  controls.target.copy(home.tgt); camera.position.copy(home.pos); controls.minDistance = R * .35; controls.maxDistance = R * 5;
  controls.update();
  renderer.shadowMap.needsUpdate = true;
  ready = true; st.classList.remove('loading'); st.classList.add('ready');
  renderCats(); renderCard(); size();
  if (!AC.isPres()) intro(); else if (pending) { pending = false; present() }
}
let ao = null, slow = 0;
function setupAO(R) {
  ao = new GTAOPass(scene, camera, cv.clientWidth || 800, cv.clientHeight || 600);
  ao.updateGtaoMaterial({ radius: R * .07, distanceExponent: 1.4, thickness: R * .03, scale: 1.1, samples: 16 });
  ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 8, rings: 2, samples: 16 });
  ao.blendIntensity = 1;
  renderer.setEffects([ao]); st.dataset.fx = 'ao';
}
function fitDist(R) { const a = Math.min(1, cv.clientWidth / Math.max(1, cv.clientHeight)); const hf = Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) * a); return R / Math.sin(hf) * .9 }
function intro() { if (reduce || S.intro) return; S.intro = true; tw(S, 'E', .55, 1400, io, 350); setTimeout(() => { if (S.mode === 'explore' && !S.sel && !S.grp && Math.abs(S.E - .55) < .01) tw(S, 'E', 0, 1200, io) }, 2500) }

// ---------- per-frame ----------
const tmp = new THREE.Vector3(), tc = new THREE.Color();
let moved = true, zPrev = 1;
function update(now, dt) {
  for (let i = TW.length - 1; i >= 0; i--) { const x = TW[i]; if (now < x.t0) continue; const k = cl((now - x.t0) / x.d); x.o[x.k] = x.from + (x.to - x.from) * x.e(k); if (k >= 1) TW.splice(i, 1) }
  if (document.activeElement !== exIn) exIn.value = Math.round(S.E * 100);
  { const z = 1 + S.E * .75; if (Math.abs(z - zPrev) > 1e-4) { camera.position.sub(controls.target).multiplyScalar(z / zPrev).add(controls.target); zPrev = z } } // pull back while taken apart
  const cur = S.mode === 'build' ? D.cats[S.step] : null;
  for (const o of P) {
    const c = o.p.cat, ci = CI[c];
    o.holder.visible = S.mode === 'build' ? ci <= S.step : true;
    const ext = Math.max(S.E, o.g || 0), fly = o.fly || 0;
    tmp.copy(o.ex).multiplyScalar(ext + fly * 1.1).addScaledVector(o.dir, 28 * (o.slide || 0)); tmp.y += fly * fly * 90;
    if (!o.holder.position.equals(tmp)) { o.holder.position.copy(tmp); moved = true }
    const hiT = S.sel === o ? 1 : (cur && c === cur ? .35 : (S.grp === c && !S.sel ? .25 : 0));
    const dimT = S.mode === 'build' ? 0 : (S.sel ? (S.sel === o ? 0 : (S.sel.p.cat === c ? .55 : .86)) : (S.grp && S.grp !== c ? .82 : 0));
    const k = Math.min(1, dt * 12), h0 = o.hi, d0 = o.dim;
    o.hi += (hiT - o.hi) * k; o.dim += (dimT - o.dim) * k;
    if (Math.abs(o.hi - h0) > 1e-4 || Math.abs(o.dim - d0) > 1e-4 || o.dirty) {
      o.dirty = false;
      tc.copy(o.base).lerp(HI, o.hi * .85).lerp(BLACK, o.dim * .5); o.m.color.copy(tc);
      o.m.emissive.copy(HIE).multiplyScalar(o.hi);
      const tr = o.dim > .02; if (o.m.transparent !== tr) { o.m.transparent = tr; o.m.needsUpdate = true }
      o.m.opacity = 1 - o.dim * .88; o.m.depthWrite = o.dim < .4; o.mesh.castShadow = o.dim < .4;
    }
  }
  if (moved) { renderer.shadowMap.needsUpdate = true; moved = false }
  if (edges) edges.visible = !!S.sel;
}
let last = 0;
function frame(now) {
  const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
  if (!ready) return;
  controls.autoRotate = !reduce && !S.sel && S.mode === 'explore' && now - S.idleAt > 3500 && !S.active;
  update(now, dt);
  if (ao && dt > .024) { if (++slow > 90) { renderer.setEffects(null); ao.dispose(); ao = null; st.dataset.fx = 'basic' } } else slow = Math.max(0, slow - 1);
  controls.update(dt);
  renderer.render(scene, camera);
}
function size() { const w = cv.clientWidth, h = cv.clientHeight; if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix() }
new ResizeObserver(size).observe(st);
function setLoop() { renderer.setAnimationLoop(vis && !document.hidden ? frame : null); if (!vis) last = 0 }

// ---------- text ----------
const R3CAT = AC.cats;
const nm = o => (lang() === 'ar' ? o.p.ar : o.p.en.replace('LCDPCB', 'LCD PCB').replace('2shelf', '2 shelf').replace('E stop', 'E-stop')) + (o.p.side === 'L' ? ' (' + t('r3Left') + ')' : o.p.side === 'R' ? ' (' + t('r3Right') + ')' : '');
const cn = c => R3CAT[c] ? R3CAT[c][lang() === 'ar' ? 1 : 0] : c;
const full = c => (D.catsFull || []).find(x => x.id === c) || {};
function counts(c) { const ps = P.filter(o => o.p.cat === c), b = ps.filter(o => o.p.bought).length; return t('r3Count')(ps.length - b, b) }
function stepsList(c) { const arr = lang() === 'ar' ? (full(c).arSteps || R3CAT[c][3]) : R3CAT[c][3]; return '<ol class="r3steps">' + arr.map(x => '<li>' + esc(x) + '</li>').join('') + '</ol>' }
function renderCats() { if (!D) return; cats.innerHTML = D.cats.map((c, i) => '<li><button type="button" data-c="' + c + '" aria-pressed="false"><span class="n">' + pad2(i) + '</span><span class="cn">' + esc(cn(c)) + '</span><span class="ck">' + esc(counts(c)) + '</span></button></li>').join(''); markCats() }
function markCats() { $$('#r3cats button').forEach((b, i) => { const on = S.mode === 'build' ? i === S.step : S.grp === b.dataset.c || (S.sel && S.sel.p.cat === b.dataset.c); b.setAttribute('aria-pressed', String(!!on)); b.classList.toggle('done', S.mode === 'build' && i < S.step) }) }
function renderCard() {
  if (!D) { card.innerHTML = ''; return }
  if (S.mode === 'build') { const c = D.cats[S.step], n = D.cats.length; card.innerHTML = '<p class="r3k">' + esc(t('r3Step')(S.step + 1, n)) + '</p><h3>' + esc(cn(c)) + '</h3>' + stepsList(c) + '<p class="r3m">' + esc(counts(c)) + '</p><div class="r3row"><button type="button" class="tb" data-a="prev"' + (S.step ? '' : ' disabled') + '>' + esc(t('r3Prev')) + '</button><button type="button" class="go" data-a="next">' + esc(S.step < n - 1 ? t('r3Next') : t('r3Again')) + '</button></div>'; return }
  if (S.sel) {
    const o = S.sel, p = o.p;
    const chips = p.bought ? '<span class="r3chip">' + esc(t('r3Bought')) + '</span>' : '<span class="r3chip" dir="ltr">' + esc(t('r3Plate')) + ' ' + String(p.plate).padStart(2, '0') + '</span><span class="r3chip">' + esc(t('r3Batch')) + ' ' + p.batch + '</span><span class="r3chip' + (p.red ? ' red' : '') + '">' + esc(t(p.red ? 'p3Red' : 'p3Black')) + '</span>';
    card.innerHTML = '<p class="r3k">' + esc(cn(p.cat)) + '</p><h3>' + esc(nm(o)) + '</h3><div class="r3chips">' + chips + '</div>' + (lang() === 'ar' && p.fix ? '<p class="r3fix"><b>' + esc(t('r3Fix')) + '</b> ' + esc(p.fix) + '</p>' : '') + '<div class="r3row"><button type="button" class="tb" data-a="focus">' + esc(t('r3Focus')) + '</button><button type="button" class="tb" data-a="grp">' + esc(t('r3ShowGroup')) + '</button><button type="button" class="tb" data-a="close">' + esc(t('r3Close')) + '</button></div>'; return
  }
  if (S.grp) { const c = S.grp; card.innerHTML = '<p class="r3k">' + esc(counts(c)) + '</p><h3>' + esc(cn(c)) + '</h3><p class="r3d">' + esc(lang() === 'ar' ? full(c).arDesc || '' : R3CAT[c][2]) + '</p><p class="r3k">' + esc(t('r3Steps')) + '</p>' + stepsList(c) + '<div class="r3row"><button type="button" class="tb" data-a="close">' + esc(t('r3Close')) + '</button></div>'; return }
  card.innerHTML = '<h3>' + esc(t('r3H')) + '</h3><p class="r3d">' + esc(t('r3Hint')) + '</p><p class="r3d r3how">' + esc(t(coarse ? 'r3HowTouch' : 'r3HowMouse')) + '</p>';
}

// ---------- actions ----------
function outline(o) {
  if (edges) { edges.parent.remove(edges); edges.geometry.dispose(); edges.material.dispose(); edges = null }
  if (!o) return;
  edges = new THREE.LineSegments(new THREE.EdgesGeometry(o.mesh.geometry, 30), new THREE.LineBasicMaterial({ color: 0xffd9cf, transparent: true, opacity: .6 }));
  o.mesh.add(edges);
}
function selPiece(o) {
  if (S.sel && S.sel !== o) tw(S.sel, 'slide', 0, 260, out);
  S.sel = o; S.grp = null; outline(o);
  if (o) { tw(o, 'slide', 1, 420, out); if (S.E > .02) tw(S, 'E', 0, 500, io) }
  P.forEach(x => x.dirty = true); renderCard(); markCats();
}
function selGroup(c) {
  if (S.sel) { tw(S.sel, 'slide', 0, 260, out); S.sel = null; outline(null) }
  const was = S.grp; if (was) P.filter(o => o.p.cat === was).forEach(o => tw(o, 'g', 0, 500, io));
  S.grp = was === c ? null : c; if (S.grp) P.filter(o => o.p.cat === S.grp).forEach(o => tw(o, 'g', 1, 650, io));
  renderCard(); markCats();
}
function setMode(m) {
  S.mode = m; st.classList.toggle('build', m === 'build');
  $('#r3mE').setAttribute('aria-pressed', String(m === 'explore')); $('#r3mB').setAttribute('aria-pressed', String(m === 'build'));
  if (S.sel) tw(S.sel, 'slide', 0, 200, out); S.sel = null; S.grp = null; outline(null);
  P.forEach(o => { o.g = 0; o.fly = 0; o.dirty = true }); tw(S, 'E', 0, 400, io);
  if (m === 'build') goStep(0); renderCard(); markCats();
}
function goStep(i) {
  if (!D) return; S.step = (i + D.cats.length) % D.cats.length; const c = D.cats[S.step];
  const ps = P.filter(o => o.p.cat === c).sort((a, b) => a.p.c[1] - b.p.c[1]);
  P.forEach(o => { if (o.p.cat !== c) o.fly = 0 });
  ps.forEach((o, k) => { o.fly = reduce ? 0 : 1; tw(o, 'fly', 0, 720, out, Math.min(k * 18, 500)) });
  renderCard(); markCats();
}
function camTo(o) {
  let tgt, pos;
  if (o) {
    const bs = o.mesh.geometry.boundingSphere.clone().applyMatrix4(o.mesh.matrixWorld);
    tgt = bs.center; const dir = camera.position.clone().sub(controls.target).normalize();
    pos = tgt.clone().addScaledVector(dir, Math.max(bs.radius * 4.5, sphere.radius * .45));
  } else { tgt = home.tgt; pos = home.pos }
  tweenVec(controls.target, tgt, 650); tweenVec(camera.position, pos, 650);
}
function zoom(f) { const d = camera.position.clone().sub(controls.target); const L = cl(d.length() * f, controls.minDistance, controls.maxDistance); tweenVec(camera.position, controls.target.clone().add(d.setLength(L)), 280, out); S.idleAt = performance.now() }
function reset() { camTo(null); selPiece(null); if (S.grp) selGroup(S.grp) }

// ---------- input ----------
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
function pickAt(x, y) {
  const r = cv.getBoundingClientRect(); ndc.set((x - r.left) / r.width * 2 - 1, -(y - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, camera);
  const hit = ray.intersectObjects(P.filter(o => o.holder.visible).map(o => o.mesh), false)[0];
  return hit ? hit.object.userData.o : null;
}
let down = null;
cv.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; S.idleAt = performance.now(); st.classList.add('grab') });
cv.addEventListener('pointerup', e => { st.classList.remove('grab'); if (!down || !ready) return; const moved2 = Math.abs(e.clientX - down.x) + Math.abs(e.clientY - down.y); down = null; if (moved2 < 6 && S.mode === 'explore') { const o = pickAt(e.clientX, e.clientY); selPiece(o || null); if (!o && S.grp) selGroup(S.grp) } });
cv.addEventListener('dblclick', e => { if (!ready || S.mode !== 'explore') return; const o = pickAt(e.clientX, e.clientY); if (o) { selPiece(o); camTo(o) } });
controls.addEventListener('start', () => { S.active = true; S.idleAt = performance.now() });
controls.addEventListener('end', () => { S.active = false; S.idleAt = performance.now() });
// mouse wheel only zooms after you click into the 3D (or with Ctrl), so the page still scrolls past it
st.addEventListener('wheel', e => { if (!(S.focused || e.ctrlKey || e.metaKey)) e.stopPropagation(); else e.preventDefault() }, { capture: true, passive: false });
st.addEventListener('pointerdown', () => { S.focused = true; st.classList.add('zoomon') });
st.addEventListener('pointerleave', () => { S.focused = false; st.classList.remove('zoomon') });
st.addEventListener('keydown', e => {
  if (e.target !== st) return; const k = e.key, sp = .18;
  if (k === 'ArrowLeft' || k === 'ArrowRight') { const off = camera.position.clone().sub(controls.target); off.applyAxisAngle(new THREE.Vector3(0, 1, 0), k === 'ArrowLeft' ? sp : -sp); camera.position.copy(controls.target).add(off) }
  else if (k === '+' || k === '=') zoom(1 / 1.25); else if (k === '-') zoom(1.25);
  else if (k === 'Escape' && (S.sel || S.grp)) reset(); else return;
  S.idleAt = performance.now(); e.preventDefault(); e.stopPropagation();
});
$('#r3zi').onclick = () => zoom(1 / 1.3); $('#r3zo').onclick = () => zoom(1.3); $('#r3rs').onclick = reset;
exIn.addEventListener('input', () => { for (let i = TW.length - 1; i >= 0; i--) if (TW[i].o === S && TW[i].k === 'E') TW.splice(i, 1); S.E = exIn.value / 100; S.idleAt = performance.now() });
$('#r3mE').onclick = () => setMode('explore'); $('#r3mB').onclick = () => setMode('build');
cats.addEventListener('click', e => { const b = e.target.closest('button[data-c]'); if (!b) return; if (S.mode === 'build') { goStep(CI[b.dataset.c]); return } selGroup(b.dataset.c) });
card.addEventListener('click', e => {
  const b = e.target.closest('button[data-a]'); if (!b) return; const a = b.dataset.a;
  if (a === 'next') goStep(S.step + 1); else if (a === 'prev') goStep(S.step - 1);
  else if (a === 'close') { selPiece(null); if (S.grp) selGroup(S.grp); camTo(null) }
  else if (a === 'grp' && S.sel) selGroup(S.sel.p.cat); else if (a === 'focus' && S.sel) camTo(S.sel);
});
new IntersectionObserver(es => { vis = es[0].isIntersecting; setLoop() }, { rootMargin: '200px' }).observe(st);
document.addEventListener('visibilitychange', setLoop);

// ---------- presenter ----------
let pT = 0, pending = false;
function present() {
  stop(); if (!ready) { pending = true; return }
  setMode('build'); camTo(null); let i = 0;
  pT = setInterval(() => {
    i++; if (i < D.cats.length) { goStep(i); return }
    clearInterval(pT);
    setTimeout(() => { if (!AC.isPres()) return; setMode('explore'); tw(S, 'E', .6, 1500, io); setTimeout(() => tw(S, 'E', 0, 1300, io), 3200) }, 900);
  }, reduce ? 3500 : 2300);
}
function stop() { clearInterval(pT); pending = false }
// any touch on the 3D, its card or its group list hands control to the presenter: the automatic build stops
[st, card, cats].forEach(el => el.addEventListener('pointerdown', () => stop(), true));
st.addEventListener('keydown', () => stop(), true);

window.R3 = { present, stop, lang() { if (D) { renderCats(); renderCard() } } };
vis = true; setLoop();
load().catch(err => { console.error(err); st.classList.remove('loading'); st.classList.add('nogl') });
