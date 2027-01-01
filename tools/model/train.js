/* The coaches on "Where to stand", as a real 3D model. Lit and photographed once by tools/model/render.cjs; the app only
   ships the pictures. The view keeps the side of the train straight, so coaches join up in a row, and shows the roof and nose. */
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
const L = 12.7, D = 3.3, FLOOR = 1.15, TOP = 4.05, PX = 190 / 13;            // metres; 13 m from coach to coach, 190 px on screen
const LOOK = {
  cream: { body: '#e8d6a6', band: '#5d3490', low: '#5d3490', roof: '#858b93', nose: '#f3c21b', door: null },
  pink: { body: '#f6c3da', band: '#a81a63', low: '#a81a63', roof: '#8d868c', nose: '#a81a63', door: null },
  silver: { body: '#c6d0d9', band: '#1763ad', low: '#1763ad', roof: '#87929d', nose: '#1763ad', door: '#1f6fbd' },
};
const mat = (color, o = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: .42, metalness: .05, clearcoat: .55, clearcoatRoughness: .25, ...o });
const paint = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
const fade = (x, a, b, stops) => { const g = x.createLinearGradient(...a, ...b); stops.forEach(([p, c]) => g.addColorStop(p, c)); return g; };
/* Glass with the sky in it: light at the top, a slanting sheen, dark below. */
const glass = () => new THREE.MeshPhysicalMaterial({ color: '#0d141d', roughness: .12, clearcoat: 1, envMapIntensity: .35, emissive: '#fff', emissiveMap: paint(128, 128, (x, w, h) => { x.fillStyle = fade(x, [0, 0], [0, h], [[0, '#6f8fae'], [.45, '#34506c'], [.5, '#1b2a3a'], [1, '#0d151f']]); x.fillRect(0, 0, w, h); x.fillStyle = 'rgba(255,255,255,.26)'; x.beginPath(); x.moveTo(30, 0); x.lineTo(62, 0); x.lineTo(26, h); x.lineTo(-6, h); x.fill(); x.fillStyle = 'rgba(255,255,255,.14)'; x.beginPath(); x.moveTo(74, 0); x.lineTo(84, 0); x.lineTo(48, h); x.lineTo(38, h); x.fill(); }) });
/* The body's outline seen from the end: straight sides, leaning in above the windows, then a round roof. */
function outline(x) { const s = new THREE.Shape(), w = D / 2; s.moveTo(-w + .06, FLOOR); s.lineTo(w - .06, FLOOR); s.quadraticCurveTo(w, FLOOR, w, FLOOR + .1); s.lineTo(w, 3.2); s.quadraticCurveTo(w - .02, 3.62, w - .42, 3.82); s.quadraticCurveTo(0, TOP + .16, -w + .42, 3.82); s.quadraticCurveTo(-w + .02, 3.62, -w, 3.2); s.lineTo(-w, FLOOR + .1); s.quadraticCurveTo(-w, FLOOR, -w + .06, FLOOR); return s; }
function coach(kind, type) {
  const C = LOOK[kind], ac = kind === 'silver', g = new THREE.Group(), Z = D / 2, add = (geo, m, x, y, z, rx = 0, ry = 0, rz = 0) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; g.add(o); return o; };
  const box = (w, h, d, r = .04) => new RoundedBoxGeometry(w, h, d, 3, Math.min(r, w / 2.01, h / 2.01, d / 2.01));
  const body = mat(C.body), band = mat(C.band), dark = mat('#262a31', { roughness: .8, clearcoat: 0 }), steel = mat('#8d949c', { metalness: .75, roughness: .35, clearcoat: 0 }), roof = mat(C.roof, { roughness: .7, clearcoat: .1 }), G = glass(), rubber = mat('#15171b', { roughness: .9, clearcoat: 0 });
  const front = type === 'lead' ? -1 : type === 'tail' ? 1 : 0, cut = front ? .95 : 0, len = L - cut, mid = front ? -front * cut / 2 : 0, ext = (s, d) => { const e = new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 20 }); e.rotateY(Math.PI / 2); return e; };
  add(ext(outline(), len), body, mid - len / 2, 0, 0);
  /* roof skin, a touch above the body */
  const rs = new THREE.Shape(), w = Z; rs.moveTo(w - .2, 3.74); rs.quadraticCurveTo(0, TOP + .5, -w + .2, 3.74); rs.lineTo(-w + .2, 3.6); rs.lineTo(w - .2, 3.6); add(ext(rs, len), roof, mid - len / 2, 0, 0);
  
  /* bands: along the foot of the body, and a thin one under the roof */
  add(box(len, .5, .03, .01), band, mid, FLOOR + .42, Z + .004); add(box(len, .07, .03, .01), band, mid, 3.3, Z - .006);
  add(box(len, .05, .05, .01), steel, mid, 3.5, Z - .06);
  /* doors and windows */
  const doors = [-4.65, -1.55, 1.55, 4.65], W = 1.18, H = 2.02, y0 = FLOOR + .06;
  for (const x of doors) {
    add(box(W + .16, H + .13, .05, .05), steel, x, y0 + H / 2, Z + .002);
    if (ac) for (const s of [-1, 1]) { add(box(W / 2 - .02, H, .05, .02), mat(C.door), x + s * W / 4, y0 + H / 2, Z + .03); add(box(W / 2 - .19, .95, .03, .06), G, x + s * W / 4, y0 + 1.32, Z + .058); }
    else {
      add(box(W, H, .04, .02), mat('#2a221c', { roughness: 1, clearcoat: 0, emissive: '#4a3116', emissiveIntensity: .55 }), x, y0 + H / 2, Z + .012);            // looking in: a lit coach
      add(box(W, .1, .06, .01), mat('#ffe3a4', { emissive: '#ffd98a', emissiveIntensity: .9 }), x, y0 + H - .1, Z + .02); add(box(W, .5, .05, .01), mat('#274f8f', { roughness: .7 }), x, y0 + .3, Z + .012);
      add(new THREE.CylinderGeometry(.035, .035, H, 12), steel, x, y0 + H / 2, Z + .07); for (const s of [-1, 1]) add(new THREE.CylinderGeometry(.024, .024, 1.1, 10), steel, x + s * (W / 2 + .13), y0 + 1.02, Z + .09);
      add(box(.3, H, .07, .02), body, x - W / 2 + .13, y0 + H / 2, Z + .02);                                                                                     // the sliding leaf, pushed back
    }
    add(box(W + .1, .06, .2, .02), steel, x, FLOOR + .02, Z + .06);
  }
  const bay = [[-6.02, .82], [-3.1, 1.42], [0, 1.42], [3.1, 1.42], [6.02, .82]];
  bay.forEach(([x, w], i) => { if (front && (front < 0 ? i === 0 : i === 4)) { add(box(.62, .8, .04, .08), G, front * 5.0 + front * .58, 2.62, Z + .012); return; } const n = ac ? 1 : w > 1 ? 2 : 1, each = w / n;
    for (let k = 0; k < n; k++) { const cx = x + (k - (n - 1) / 2) * each; add(box(each - .06, 1.0, .05, .1), steel, cx, 2.6, Z + .002); add(box(each - .15, .9, .05, .08), G, cx, 2.6, Z + .016); if (!ac) { for (let b = 0; b < 4; b++) add(box(each - .15, .022, .03, .008), steel, cx, 2.33 + b * .18, Z + .05); } } });
  if (ac) add(box(len, .02, .02, .005), steel, mid, 2.0, Z + .012);
  /* on the roof */
  if (ac) for (const x of [-3.6, 3.6]) { add(box(3.4, .34, 1.9, .1), mat('#c2c9d0', { roughness: .6 }), x, 4.24, 0); for (const f of [-.8, .8]) { add(new THREE.CylinderGeometry(.5, .5, .05, 28), rubber, x + f, 4.43, 0); add(new THREE.TorusGeometry(.5, .035, 8, 32), steel, x + f, 4.45, 0, Math.PI / 2); } }
  else for (let i = 0; i < 6; i++) add(box(.62, .2, .8, .09), mat('#a5abb2', { roughness: .6 }), -5 + i * 2, 4.13, 0);
  if (type === 'mid2') { const c = [[-1.1, 4.3, .2, 5.0], [.2, 5.0, -.7, 5.62]]; for (const z of [-.5, .5]) for (const [x1, y1, x2, y2] of c) { const l = Math.hypot(x2 - x1, y2 - y1); add(new THREE.CylinderGeometry(.045, .045, l, 10), mat('#a3302a'), (x1 + x2) / 2, (y1 + y2) / 2, z, 0, 0, Math.atan2(y2 - y1, x2 - x1) - Math.PI / 2); } add(box(.16, .07, 1.9, .03), dark, -.7, 5.66, 0); add(box(2.4, .12, 1.4, .04), dark, -.3, 4.24, 0); }
  /* the way a long painted side really looks: bright where it faces the sky, darker towards the foot and under the gutter */
  const sheen = paint(8, 256, (x, w, h) => { x.fillStyle = fade(x, [0, 0], [0, h], [[0, 'rgba(10,14,30,.42)'], [.07, 'rgba(10,14,30,.1)'], [.2, 'rgba(255,255,255,.2)'], [.42, 'rgba(255,255,255,0)'], [.7, 'rgba(10,14,30,.08)'], [1, 'rgba(10,14,30,.44)']]); x.fillRect(0, 0, w, h); });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(len, 3.45 - FLOOR), new THREE.MeshBasicMaterial({ map: sheen, transparent: true, depthWrite: false, toneMapped: false })); veil.position.set(mid, (3.45 + FLOOR) / 2, Z + .16); g.add(veil);
  /* under the floor */
  add(box(len - .3, .2, D - .5, .04), dark, mid, FLOOR - .1, 0);
  for (const [x, w] of [[-1.5, 1.7], [.6, 1.3], [2, .8]]) add(box(w, .52, .7, .06), mat('#4a4f57', { roughness: .75, clearcoat: 0 }), x, .74, Z - .5);
  for (const b of [-4.2, 4.2]) { add(box(2.5, .22, .16, .06), mat('#3b4048', { roughness: .7, clearcoat: 0 }), b, .66, Z - .34); add(box(.7, .3, .2, .08), dark, b, .82, Z - .32); for (const x of [-.86, .86]) { add(new THREE.CylinderGeometry(.46, .46, .14, 40), steel, b + x, .47, Z - .5, Math.PI / 2); add(new THREE.CylinderGeometry(.38, .38, .16, 40), mat('#565c65', { metalness: .6 }), b + x, .47, Z - .49, Math.PI / 2); add(box(.34, .34, .16, .08), dark, b + x, .5, Z - .32); } }
  for (const s of [-1, 1]) if (s !== front) { add(box(.3, 1.95, 1.1, .05), rubber, s * (L / 2 + .02), 2.2, -.3); add(box(.05, 2.45, D - .34, .02), mat(C.body, { roughness: .8, clearcoat: 0 }), s * (L / 2 + .01), 2.42, 0); add(box(.3, .2, .3, .05), dark, s * (L / 2 + .1), .92, 0); }
  /* the cab */
  if (front) {
    const p = (u, v) => [u, v], prof = new THREE.Shape(); [p(0, FLOOR - .02), p(1.0, FLOOR - .02), p(1.06, 1.9), p(.98, 2.2), p(.5, 3.62), p(.2, 3.86), p(0, 3.94)].forEach(([u, v], i) => i ? prof.lineTo(u, v) : prof.moveTo(u, v));
    const e = new THREE.ExtrudeGeometry(prof, { depth: D - .3, bevelEnabled: true, bevelSize: .1, bevelThickness: .15, bevelSegments: 6 }); e.translate(0, 0, -(D - .3) / 2); if (front < 0) e.rotateY(Math.PI); const x0 = front * (L / 2 - cut); add(e, mat(C.nose), x0, 0, 0);
    const tilt = Math.atan2(1.42, .48), screen = add(new THREE.BoxGeometry(1.24, .05, D - .55), G, x0 + front * .83, 2.94, 0, 0, 0, front < 0 ? tilt : -tilt); screen.castShadow = false;
    const fx = x0 + front * 1.19; for (const z of [-1.12, 1.12]) { add(new THREE.CylinderGeometry(.17, .17, .08, 28), mat(front < 0 ? '#fff6d8' : '#ff5a4d', { emissive: front < 0 ? '#ffe9a8' : '#e02a1e', emissiveIntensity: 1.5 }), fx, 1.78, z, 0, 0, Math.PI / 2); add(new THREE.TorusGeometry(.19, .04, 10, 28), steel, fx + front * .02, 1.78, z, 0, Math.PI / 2); }
    add(box(.12, .34, D - .4, .05), dark, fx - front * .04, 1.3, 0); add(box(.5, .24, .3, .06), dark, fx + front * .08, .98, 0); add(box(.1, .5, D - .7, .04), dark, fx - front * .2, .62, 0);
    add(box(.72, .84, .03, .1), G, x0 + front * .38, 2.62, Z - .01); add(box(.98, .5, .03, .01), band, x0 + front * .5, FLOOR + .42, Z + .004);
    add(box(.06, .3, 1.5, .03), mat('#201608', { emissive: '#ffae2b', emissiveIntensity: .75 }), x0 + front * .47, 3.74, 0, 0, 0, front < 0 ? -.35 : .35);
  }
  return g;
}
window.shoot = (kind, type, scale) => {
  const PAD = 26, w = 190 + PAD * 2, h = 104, r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); r.setPixelRatio(1); r.setSize(w * scale, h * scale); r.setClearColor(0, 0); r.shadowMap.enabled = true; r.shadowMap.type = THREE.PCFSoftShadowMap; r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.02;
  const s = new THREE.Scene(), pm = new THREE.PMREMGenerator(r); s.environment = pm.fromScene(new RoomEnvironment(), .04).texture; s.environmentIntensity = .55; s.add(coach(kind, type));
  const sun = new THREE.DirectionalLight('#fff3dc', 3.1); sun.position.set(-9, 15, 13); sun.castShadow = true; sun.shadow.mapSize.set(4096, 4096); Object.assign(sun.shadow.camera, { left: -9, right: 9, top: 9, bottom: -9, near: 1, far: 50 }); sun.shadow.bias = -.0004; sun.shadow.normalBias = .02; s.add(sun, new THREE.HemisphereLight('#dcecff', '#8a7f6c', .5));
  /* x stays x; what is further away moves a little left and up. */
  const cam = new THREE.Camera(); cam.isOrthographicCamera = true; const a = .30, b = .34, sx = 2 * PX / w, sy = 2 * PX / h; cam.position.set(-a * 40, b * 40 + 2, 40); cam.updateMatrixWorld();
  const P = new THREE.Matrix4().set(sx, 0, a * sx, 0, 0, sy, -b * sy, -3.02 * sy, 0, 0, -1 / 20, 0, 0, 0, 0, 1), view = new THREE.Matrix4(); cam.matrixAutoUpdate = false; cam.matrixWorldAutoUpdate = false; cam.matrixWorldInverse.copy(view); cam.projectionMatrix.copy(P); cam.projectionMatrixInverse.copy(P).invert(); s.traverse(o => { o.frustumCulled = false; });
  r.render(s, cam); const u = r.domElement.toDataURL('image/png'); r.dispose(); return u;
};
