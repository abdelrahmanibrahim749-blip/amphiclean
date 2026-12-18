// Live 3D Amphiclean rover for the framework cover (same model, materials and lights as the 3D cover page).
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const stage = document.getElementById('r3'), cv = document.getElementById('r3c');
const base = stage.dataset.base || './';
const still = /[?&]still\b/.test(location.search);
const reduce = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
const coarse = matchMedia('(pointer: coarse)').matches;
const dark = document.documentElement.classList.contains('dark');

const EXP = { hull: { k: .45 }, inside: { up: 150, k: .55 }, deck: { up: 250, k: .3 }, floats: { out: 200, up: 20, k: .25 }, rear: { x: 40, out: 150, upC: 210, k: .45 }, front: { x: -30, out: 150, upC: 190, k: .45 }, arm: { x: -150, up: 200, k: .5 }, basket: { up: 330, k: .45 }, cabin: { x: 80, up: 400, k: .5 }, shark: { x: -170, up: 50, out: 40, k: .5 } };
const MAT = {
  print: { color: 0x17181b, roughness: .4, specularIntensity: .8, sheen: .3, sheenRoughness: .55, sheenColor: 0xa0a6ae },
  red: { color: 0xe0281c, roughness: .32, clearcoat: .6, clearcoatRoughness: .22 },
  JGA25: { color: 0xb9bfc5, roughness: .32, metalness: 1 }, RS385: { color: 0xc3c8cd, roughness: .28, metalness: 1 },
  Tyre: { color: 0x141516, roughness: .82, sheen: .4, sheenRoughness: .8, sheenColor: 0x3a3a3a },
  Axle: { color: 0xd4d8dc, roughness: .2, metalness: 1 }, Prop: { color: 0xd1a865, roughness: .26, metalness: 1 },
  EPS: { color: 0xf4f3f0, roughness: .92 }
};

async function gz(url) {
  const res = await fetch(url); if (!res.ok) throw new Error(url);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
}

try {
  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true, alpha: true, preserveDrawingBuffer: still });
  renderer.setPixelRatio(still ? 2 : Math.min(devicePixelRatio || 1, 2));
  renderer.setClearColor(0, 0);
  renderer.toneMapping = THREE.NeutralToneMapping;
  renderer.toneMappingExposure = dark ? 1.05 : 1.12;
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  const scene = new THREE.Scene();
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), .04).texture;
  scene.environmentIntensity = dark ? .5 : .6; scene.environmentRotation.set(0, -.8, 0); pm.dispose();

  const [meta, cmeta, ab, cb] = await Promise.all([
    fetch(base + 'models/rover.json').then(r => r.json()), fetch(base + 'models/cages.json').then(r => r.json()),
    gz(base + 'models/rover.dat'), gz(base + 'models/cages.dat')]);

  const root = new THREE.Group(), model = new THREE.Group(); root.add(model); scene.add(root);
  const box = new THREE.Box3(), V = a => new THREE.Vector3().fromArray(a), P = [];
  function add(geo, kind, mn, mx, cat, side) {
    const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ ...MAT[kind], side: THREE.DoubleSide }));
    for (let a = 0; a < 3; a++) { mesh.position.setComponent(a, mn[a]); mesh.scale.setComponent(a, (mx[a] - mn[a]) || 1e-3) }
    mesh.castShadow = mesh.receiveShadow = true;
    const holder = new THREE.Group(); holder.add(mesh); model.add(holder);
    P.push({ cat, side, c: mn.map((v, a) => (v + mx[a]) / 2), holder, ex: new THREE.Vector3() });
  }
  for (const p of meta.pieces) {
    box.expandByPoint(V(p.mn)).expandByPoint(V(p.mx));
    if (p.bought === 'EPS' || /^PontoonCage_/.test(p.id)) continue;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(ab.slice(p.op, p.op + p.nv * 6)), 3, true));
    g.setAttribute('normal', new THREE.BufferAttribute(new Int8Array(ab.slice(p.on, p.on + p.nv * 3)), 3, true));
    g.setIndex(new THREE.BufferAttribute(p.i32 ? new Uint32Array(ab.slice(p.oi, p.oi + p.nt * 12)) : new Uint16Array(ab.slice(p.oi, p.oi + p.nt * 6)), 1));
    add(g, p.bought || (p.red ? 'red' : 'print'), p.mn, p.mx, p.cat, p.side);
  }
  for (const c of cmeta) {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Uint16Array(cb.slice(c.op, c.op + c.nv * 6)), 3, true));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(cb.slice(c.oi, c.oi + c.nt * 12)), 1));
    g.computeVertexNormals();
    add(g, c.id.startsWith('Foam') ? 'EPS' : 'print', c.mn, c.mx, 'floats', /Left/.test(c.id) ? 'L' : 'R');
  }
  const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.9, 4.6), toneMapped: false });
  const lamps = new THREE.Group(), screen = new THREE.Group();
  for (const z of [1, -1]) for (const [x, y, zz] of [[31.5, 92.5, 79.5], [21, 92, 68.5]]) { const l = new THREE.Mesh(new THREE.SphereGeometry(3.6, 24, 12), glow); l.position.set(x, y, zz * z); lamps.add(l) }
  { const s = new THREE.Mesh(new THREE.PlaneGeometry(36, 80), new THREE.MeshPhysicalMaterial({ color: 0x0d1a26, emissive: 0x2c5a7a, emissiveIntensity: .9, roughness: .05, clearcoat: 1 })); s.rotation.x = -Math.PI / 2; s.position.set(395, 263.6, 0); screen.add(s) }
  model.add(lamps, screen);

  const cc = {};
  for (const o of P) { const q = cc[o.cat] || (cc[o.cat] = { s: new THREE.Vector3(), n: 0 }); q.s.add(V(o.c)); q.n++ }
  for (const o of P) {
    const e = EXP[o.cat] || { k: .4 }, mid = cc[o.cat].s.clone().divideScalar(cc[o.cat].n), sg = o.side === 'L' ? 1 : o.side === 'R' ? -1 : 0;
    o.ex.set(e.x || 0, (e.up || 0) + (sg ? 0 : (e.upC || 0)), (e.out || 0) * sg).add(V(o.c).sub(mid).multiplyScalar(e.k));
  }
  const sharkEx = new THREE.Vector3(EXP.shark.x, EXP.shark.up, 0), cabinEx = new THREE.Vector3(EXP.cabin.x, EXP.cabin.up, 0);

  const c = box.getCenter(new THREE.Vector3()); model.position.set(-c.x, -box.min.y, -c.z);
  const size = box.getSize(new THREE.Vector3()), R = size.length() / 2, H = size.y;

  const key = new THREE.DirectionalLight(0xfff6ec, 2.8); key.position.set(-R * 1.3, R * 2.6, R * 1.4); key.castShadow = true;
  key.shadow.mapSize.set(coarse ? 2048 : 4096, coarse ? 2048 : 4096); key.shadow.radius = 8; key.shadow.bias = -.0005; key.shadow.normalBias = 1.2;
  Object.assign(key.shadow.camera, { left: -R * 2, right: R * 2, top: R * 2, bottom: -R * 2, near: R * .5, far: R * 7 }); key.shadow.camera.updateProjectionMatrix();
  const rim = new THREE.DirectionalLight(0xc4d2ff, 1.8); rim.position.set(R * 1.4, R * 1.2, -R * 1.6);
  const kick = new THREE.DirectionalLight(0xff3a2a, dark ? 1.6 : .9); kick.position.set(-R * 1.8, R * .5, -R * 1.2);
  const fill = new THREE.DirectionalLight(0xffffff, dark ? .6 : .9); fill.position.set(R * 1.6, R * .4, R * 1.3);
  scene.add(key, rim, kick, fill);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(R * 10, R * 10), new THREE.ShadowMaterial({ opacity: dark ? .55 : .22 }));
  floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);

  const cam = new THREE.PerspectiveCamera(26, 1, R * .05, R * 40);
  const target = new THREE.Vector3(0, H * .3, 0);
  const controls = new OrbitControls(cam, cv);
  Object.assign(controls, { enableDamping: true, dampingFactor: .08, enablePan: false, enableZoom: false, rotateSpeed: .7, minPolarAngle: .35, maxPolarAngle: 1.45, autoRotateSpeed: .6 });
  controls.target.copy(target);
  controls.touches = { ONE: coarse ? null : THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_ROTATE };

  const S = { E: 0, zoom: 1, active: false, idleAt: 0 }, TW = [];
  const io = x => x < .5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
  function tw(o, k, to, d) { for (let i = TW.length - 1; i >= 0; i--) if (TW[i].o === o && TW[i].k === k) TW.splice(i, 1); if (reduce) { o[k] = to; return } TW.push({ o, k, from: o[k], to, d, t0: performance.now() }) }

  const HOME = { az: -38 * Math.PI / 180, el: 15 * Math.PI / 180 };
  let dist = 1;
  function place(az, el) { cam.position.set(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, Math.cos(az) * Math.cos(el) * dist).add(target); cam.lookAt(target) }
  function resize() {
    const w = stage.clientWidth, h = stage.clientHeight; renderer.setSize(w, h, false); cam.aspect = w / h;
    const vf = cam.fov * Math.PI / 360, hf = Math.atan(Math.tan(vf) * cam.aspect);
    dist = R * .6 / Math.sin(Math.min(vf, hf)) * S.zoom; cam.near = dist * .03; cam.far = dist * 12; cam.updateProjectionMatrix();
    const off = cam.position.clone().sub(target); if (off.lengthSq() > 0) cam.position.copy(target).add(off.setLength(dist));
  }
  resize(); new ResizeObserver(resize).observe(stage);

  const apart = document.getElementById('r3apart');
  if (apart) apart.onclick = () => { const on = apart.getAttribute('aria-pressed') !== 'true'; apart.setAttribute('aria-pressed', String(on)); apart.textContent = on ? 'Put it together' : 'Take it apart'; tw(S, 'E', on ? 1 : 0, 1100); tw(S, 'zoom', on ? 1.6 : 1, 1100) };
  controls.addEventListener('start', () => { S.active = true }); controls.addEventListener('end', () => { S.active = false; S.idleAt = performance.now() });
  const hint = document.getElementById('r3hint'); if (hint && coarse) hint.textContent = 'Turn with two fingers';

  let t0 = performance.now(), intro = !reduce, fromAz = HOME.az + 2.1, fromEl = HOME.el + .25;
  const ease = x => 1 - Math.pow(1 - x, 4);
  place(intro ? fromAz : HOME.az, intro ? fromEl : HOME.el); controls.enabled = !intro;
  cv.addEventListener('dblclick', () => { intro = true; t0 = performance.now(); fromAz = Math.atan2(cam.position.x - target.x, cam.position.z - target.z); fromEl = Math.asin(Math.max(-1, Math.min(1, (cam.position.y - target.y) / cam.position.distanceTo(target)))); controls.enabled = false });

  const tmp = new THREE.Vector3(); let zPrev = S.zoom, last = 0, frames = 0;
  let visible = true; new IntersectionObserver(([e]) => visible = e.isIntersecting).observe(stage);
  stage.classList.add('ready');
  renderer.setAnimationLoop(now => {
    const dt = Math.min(.05, (now - (last || now)) / 1000); last = now;
    if (!still && (!visible || document.hidden)) return;
    for (let i = TW.length - 1; i >= 0; i--) { const x = TW[i]; const k = Math.min(1, (now - x.t0) / x.d); x.o[x.k] = x.from + (x.to - x.from) * io(k); if (k >= 1) TW.splice(i, 1) }
    if (Math.abs(S.zoom - zPrev) > 1e-4) { cam.position.sub(controls.target).multiplyScalar(S.zoom / zPrev).add(controls.target); zPrev = S.zoom; dist = cam.position.distanceTo(target) }
    for (const o of P) o.holder.position.copy(tmp.copy(o.ex).multiplyScalar(S.E));
    lamps.position.copy(sharkEx).multiplyScalar(S.E); screen.position.copy(cabinEx).multiplyScalar(S.E);
    if (intro) {
      const k = Math.min(1, (now - t0) / 1800), e = ease(k);
      place(fromAz + (HOME.az - fromAz) * e, fromEl + (HOME.el - fromEl) * e);
      if (k >= 1) { intro = false; controls.enabled = true }
    } else { controls.autoRotate = !reduce && !S.active && now - S.idleAt > 2500; controls.update(dt) }
    renderer.render(scene, cam);
    if (++frames === 3) document.documentElement.dataset.r3 = 'ready';
  });
} catch (e) { console.error(e); stage.classList.add('nogl') }
