// Building blocks shared by every installation: metalwork, cables, bulbs, fixtures, signage.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { lit, lightUniforms, LAYER } from './lights.js';
import { V, rng, GLSL_NOISE } from './util.js';

const std = (o) => lit(new THREE.MeshStandardMaterial(o));
export const MAT = {
  steel: std({ color: 0x9a9ea3, metalness: .55, roughness: .42 }),
  black: std({ color: 0x0c0c0e, metalness: .2, roughness: .5 }),
  rust: std({ color: 0x3d1f12, metalness: .35, roughness: .8 }),
  wood: std({ color: 0x4a3320, roughness: .85 }),
  white: std({ color: 0xb8b8b4, roughness: .6 }),
  yellow: std({ color: 0xb98a08, roughness: .6 }),
  clay: std({ color: 0x7a3d24, roughness: .85 }),
  grey: std({ color: 0x2b2d30, roughness: .55 }),
};
const Y = V(0, 1, 0), tmpM = new THREE.Matrix4(), tmpQ = new THREE.Quaternion();

/** Collects static geometry by material and emits one mesh each. */
export class Batch {
  constructor() { this.b = new Map(); }
  add(mat, geo, pos, quat, scale) {
    let g = geo.index ? geo.toNonIndexed() : geo.clone();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (pos) g.applyMatrix4(tmpM.compose(pos, quat || new THREE.Quaternion(), scale || V(1, 1, 1)));
    if (!this.b.has(mat)) this.b.set(mat, []); this.b.get(mat).push(g); return this;
  }
  box(mat, x, y, z, w, h, d, ry = 0) { return this.add(mat, new THREE.BoxGeometry(w, h, d), V(x, y, z), new THREE.Quaternion().setFromAxisAngle(Y, ry)); }
  bar(mat, a, b, r = .02, seg = 6, r2 = r) {
    const d = b.clone().sub(a), L = d.length(); if (L < 1e-4) return this;
    return this.add(mat, new THREE.CylinderGeometry(r2, r, L, seg, 1), a.clone().addScaledVector(d, .5), new THREE.Quaternion().setFromUnitVectors(Y, d.divideScalar(L)));
  }
  poly(mat, pts, r, seg = 6) { for (let i = 1; i < pts.length; i++) { this.bar(mat, pts[i - 1], pts[i], r, seg); } return this; }
  /** aluminium box truss with real lacing */
  truss(a, b, s = .29, mat = MAT.steel) {
    const d = b.clone().sub(a), L = d.length(), t = d.clone().normalize(), up = Math.abs(t.y) > .9 ? V(1, 0, 0) : Y;
    const u = V().crossVectors(t, up).normalize().multiplyScalar(s / 2), v = V().crossVectors(t, u).normalize().multiplyScalar(s / 2);
    const c = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([p, q]) => a.clone().addScaledVector(u, p).addScaledVector(v, q));
    for (const p of c) this.bar(mat, p, p.clone().add(d), .024, 8);
    const n = Math.max(1, Math.round(L / (s * 1.15)));
    for (let f = 0; f < 4; f++) for (let i = 0; i < n; i++) {
      const p = c[f], q = c[(f + 1) % 4], s0 = i / n, s1 = (i + 1) / n;
      const A = (i % 2 ? p : q).clone().addScaledVector(d, s0), B = (i % 2 ? q : p).clone().addScaledVector(d, s1); this.bar(mat, A, B, .009, 5);
    }
    return this;
  }
  build(parent, o = {}) {
    for (const [mat, gs] of this.b) {
      const m = new THREE.Mesh(mergeGeometries(gs), mat); m.layers.enable(LAYER.SHADOW); if (o.detail) m.layers.set(LAYER.DETAIL); m.matrixAutoUpdate = false; parent.add(m);
    } this.b.clear();
  }
}

/** Cables: real thin tubes that never drop below ~a pixel (they fade instead of flickering). */
export const cableMat = (() => {
  const m = new THREE.MeshStandardMaterial({ roughness: .55, vertexColors: true, alphaToCoverage: true });
  return lit(m, (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aR; attribute float aE; uniform float uPx; varying float vFade; varying float vE;')
      .replace('#include <begin_vertex>', `vec4 mvc_ = modelViewMatrix * vec4(position, 1.); float need_ = .55 * -mvc_.z / uPx; float r_ = max(aR, need_); vFade = aR / r_; vE = aE; vec3 transformed = position + normal * (r_ - aR);`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade; varying float vE;')
      .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.a = max(.12, vFade);')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * vE;');
  }, 'cable');
})();
export class Cables {
  constructor() { this.p = []; this.n = []; this.c = []; this.r = []; this.e = []; this.i = []; this.k = 0; }
  add(pts, r = .004, color = 0x080808, seg = 4, emissive = 0) {
    const col = new THREE.Color(color), t = V(), u = V(), v = V(), last = pts.length - 1; let up = Y;
    for (let i = 0; i <= last; i++) {
      t.copy(pts[Math.min(last, i + 1)]).sub(pts[Math.max(0, i - 1)]).normalize(); if (i === 0) up = Math.abs(t.y) > .85 ? V(1, 0, 0) : V(0, 1, 0);
      u.crossVectors(t, up).normalize(); v.crossVectors(u, t); up = v.clone();
      for (let k = 0; k < seg; k++) {
        const a = k / seg * 6.28318, cs = Math.cos(a), sn = Math.sin(a), nx = u.x * cs + v.x * sn, ny = u.y * cs + v.y * sn, nz = u.z * cs + v.z * sn;
        this.p.push(pts[i].x + nx * r, pts[i].y + ny * r, pts[i].z + nz * r); this.n.push(nx, ny, nz); this.c.push(col.r, col.g, col.b); this.r.push(r); this.e.push(emissive);
        if (i < last) { const A = this.k + i * seg + k, B = this.k + i * seg + (k + 1) % seg; this.i.push(A, A + seg, B, B, A + seg, B + seg); }
      }
    }
    this.k += pts.length * seg; return this;
  }
  /** hanging wire between two points */
  sag(a, b, sag = .2, r = .004, color = 0x080808, n = 12) { const pts = catenary(a, b, sag, n); this.add(pts, r, color); return pts; }
  /** cable lying on the grass with a natural wander */
  ground(world, a, b, r = .009, color = 0x070707, wander = .35, seed = 1) {
    const L = Math.hypot(b.x - a.x, b.z - a.z), n = Math.max(6, Math.ceil(L / .3)), nx = -(b.z - a.z) / L, nz = (b.x - a.x) / L, R = rng(seed + a.x * 13 + b.z * 7), f1 = R() * 6, f2 = R() * 6, pts = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n, e = Math.sin(t * Math.PI), w = e * wander * (Math.sin(t * L * .8 + f1) + .5 * Math.sin(t * L * 2.1 + f2));
      const x = a.x + (b.x - a.x) * t + nx * w, z = a.z + (b.z - a.z) * t + nz * w; pts.push(V(x, world.height(x, z) + r + .015, z));
    }
    pts[0].y = Math.max(pts[0].y, a.y); pts[n].y = Math.max(pts[n].y, b.y); this.add(pts, r, color, 5); return pts;
  }
  build(parent, o = {}) {
    if (!this.k) return; const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n);
    g.setAttribute('position', F(this.p, 3)); g.setAttribute('normal', F(this.n, 3)); g.setAttribute('color', F(this.c, 3)); g.setAttribute('aR', F(this.r, 1)); g.setAttribute('aE', F(this.e, 1)); g.setIndex(this.i);
    const m = new THREE.Mesh(g, o.mat || cableMat); m.layers.set(o.mirror ? LAYER.MAIN : LAYER.DETAIL); m.matrixAutoUpdate = false; parent.add(m); return m;
  }
}
export function catenary(a, b, sag, n = 12) { const o = []; for (let i = 0; i <= n; i++) { const t = i / n; o.push(a.clone().lerp(b, t)); o[i].y -= sag * 4 * t * (1 - t); } return o; }
/** resample polyline at fixed spacing */
export function along(pts, step, start = step / 2) {
  const o = []; let acc = -start; for (let i = 1; i < pts.length; i++) { const L = pts[i].distanceTo(pts[i - 1]); while (acc + L >= 0) { const t = 1 - (acc + L) / L; o.push(pts[i - 1].clone().lerp(pts[i], Math.max(0, t))); acc -= step; if (acc + L < 0) break; } acc += L; } return o;
}

/** LED bulbs: instanced sprites that conserve energy when smaller than a pixel. */
export class Bulbs {
  constructor(glsl) { this.a = []; this.c = []; this.d = []; this.glsl = glsl || 'vec3 shade(vec3 c, vec4 d, vec3 p, float t){ return c; }'; this.uniforms = {}; }
  add(p, size, color, d0 = 0, d1 = 0, d2 = 0, d3 = 0) { this.a.push(p.x, p.y, p.z, size); this.c.push(color.r, color.g, color.b); this.d.push(d0, d1, d2, d3); return this; }
  get count() { return this.a.length / 4; }
  build(parent, o = {}) {
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    const I = (a, n) => new THREE.InstancedBufferAttribute(new Float32Array(a), n); g.setAttribute('aP', I(this.a, 4)); g.setAttribute('aC', I(this.c, 3)); g.setAttribute('aD', I(this.d, 4)); g.instanceCount = this.count;
    const box = new THREE.Box3(); for (let i = 0; i < this.a.length; i += 4) box.expandByPoint(V(this.a[i], this.a[i + 1], this.a[i + 2]));
    g.boundingBox = box; g.boundingSphere = box.getBoundingSphere(new THREE.Sphere()); g.boundingSphere.radius += 2;
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: lightUniforms.uTime, uPx: lightUniforms.uPx, uGain: { value: o.gain ?? 1 }, ...this.uniforms },
      vertexShader: `attribute vec4 aP, aD; attribute vec3 aC; uniform float uTime, uPx, uGain; varying vec2 vQ; varying vec3 vC; varying float vS;
        ${GLSL_NOISE} ${this.glsl}
        void main(){ vec4 mv = viewMatrix * vec4(aP.xyz, 1.); float r = aP.w; float px = r * uPx / max(-mv.z, .05); float R = max(r, 1.15 * -mv.z / uPx) ;
          vS = smoothstep(2., 9., px); R *= mix(1.25, 1.6, vS); vC = shade(aC, aD, aP.xyz, uTime) * uGain * pow(clamp(px / 1.15, 0., 1.), 1.35); vQ = position.xy; mv.xyz += normalize(mv.xyz) * -r * 1.2; mv.xy += position.xy * R;
          gl_Position = max(vC.r, max(vC.g, vC.b)) < .0008 ? vec4(2., 2., 2., 1.) : projectionMatrix * mv; }`,
      fragmentShader: `varying vec2 vQ; varying vec3 vC; varying float vS; void main(){ float d = length(vQ); if (d > 1.) discard;
          float far = smoothstep(1., .35, d); float core = smoothstep(.34, .1, d), body = smoothstep(.66, .58, d), glow = pow(max(0., 1. - d), 2.5) * .22;
          float l = max(vC.r, max(vC.g, vC.b)); vec3 nearC = mix(vC * .32, vC * 1.1 + l * .5, core) * body + vC * glow;
          gl_FragColor = vec4(mix(vC * far, nearC, vS), mix(far * .7, body * .9, vS)); }`,
    });
    const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.renderOrder = 5; if (o.detail) mesh.layers.set(LAYER.DETAIL); parent.add(mesh); this.mesh = mesh; return mesh;
  }
}

/** Little lamp-holders etc: many copies of a tiny mesh, only drawn close to the player. */
export function clutter(parent, geo, mat, mats, near = 16, chunk = 700) {
  const lods = [];
  for (let i = 0; i < mats.length; i += chunk) {
    const n = Math.min(chunk, mats.length - i), m = new THREE.InstancedMesh(geo, mat, n); for (let k = 0; k < n; k++) m.setMatrixAt(k, mats[i + k]);
    m.computeBoundingSphere(); m.layers.set(LAYER.DETAIL); m.visible = false; parent.add(m); lods.push(m);
  }
  return (cam) => { for (const m of lods) m.visible = m.boundingSphere.center.distanceTo(cam) < m.boundingSphere.radius + near; };
}
/** Flower-cap LEDs: a short stalk and a cup of six translucent petals round the bulb. Origin on the string, facing +Y. Drawn only close to. */
const bloomGeo = (() => {
  const P = [], C = [], I = []; let k = 0; const put = (x, y, z, c) => { P.push(x, y, z); C.push(c); return k++; };
  for (let i = 0; i < 4; i++) { const a = i * 1.571, b = a + 1.571, r = .0022, A = put(Math.cos(a) * r, 0, Math.sin(a) * r, 0), B = put(Math.cos(b) * r, 0, Math.sin(b) * r, 0), c = put(Math.cos(a) * r, .021, Math.sin(a) * r, 0), D = put(Math.cos(b) * r, .021, Math.sin(b) * r, 0); I.push(A, c, B, B, c, D); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * 6.283, cs = Math.cos(a), sn = Math.sin(a), at = (r, y, w, c) => put(cs * r - sn * w, y + Math.abs(w) * .25, sn * r + cs * w, c), rows = [[.002, .02, .0016, 1], [.0085, .026, .0056, .75], [.0145, .0325, .0062, .42], [.019, .034, .002, .2]].map(([r, y, w, c]) => [at(r, y, -w, c), at(r, y, w, c)]); for (let j = 0; j < 3; j++) { const [p, q] = rows[j], [u, v] = rows[j + 1]; I.push(p, u, q, q, u, v); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('aG', new THREE.Float32BufferAttribute(C, 1)); g.setIndex(I); return g;
})();
export const BLOOM = .027; // how far the bulb sits from the string, for a cap of scale 1
/** items: { m: Matrix4, c: Color, d: [4] }, sorted so that neighbours are together. glsl is the same shade() the bulbs use. */
export function blooms(parent, glsl, items, o = {}) {
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { uTime: lightUniforms.uTime, uGain: { value: o.gain ?? 1 }, ...o.uniforms },
    vertexShader: `attribute float aG; attribute vec4 aD; attribute vec3 aC; uniform float uTime, uGain; varying vec3 vC; varying float vG; ${GLSL_NOISE} ${glsl} void main(){ vec4 w = instanceMatrix * vec4(position, 1.); vG = aG; vC = shade(aC, aD, instanceMatrix[3].xyz, uTime) * uGain; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `varying vec3 vC; varying float vG; void main(){ gl_FragColor = vec4(vG < .01 ? vC * .12 + vec3(.012, .02, .01) : vC * (.16 + .5 * vG * vG + 1.6 * pow(vG, 5.)) + .006, 1.); }` });
  const lods = [], chunk = o.chunk || 300, near = o.near || 7;
  for (let i = 0; i < items.length; i += chunk) { const L = items.slice(i, i + chunk), g = bloomGeo.clone(); g.setAttribute('aD', new THREE.InstancedBufferAttribute(new Float32Array(L.flatMap(x => x.d)), 4)); g.setAttribute('aC', new THREE.InstancedBufferAttribute(new Float32Array(L.flatMap(x => [x.c.r, x.c.g, x.c.b])), 3)); const m = new THREE.InstancedMesh(g, mat, L.length); L.forEach((x, k) => m.setMatrixAt(k, x.m)); m.computeBoundingSphere(); m.layers.set(LAYER.DETAIL); m.visible = false; parent.add(m); lods.push(m); }
  return (cam) => { for (const m of lods) m.visible = m.boundingSphere.center.distanceTo(cam) < m.boundingSphere.radius + near; };
}
export const xf = (p, q, s = 1) => new THREE.Matrix4().compose(p, q || new THREE.Quaternion(), typeof s === 'number' ? V(s, s, s) : s);
export const lookQ = (dir, fwd = V(0, 0, 1)) => new THREE.Quaternion().setFromUnitVectors(fwd, dir.clone().normalize());

// ---------------------------------------------------------------- fixtures
const parBody = (() => {
  const g = []; const cyl = (a, b, h, z, s = 20) => { const c = new THREE.CylinderGeometry(a, b, h, s, 1, false); c.rotateX(Math.PI / 2); c.translate(0, 0, z); return c; };
  g.push(cyl(.125, .125, .1, -.03)); g.push(cyl(.108, .125, .02, -.09)); const rim = new THREE.TorusGeometry(.12, .012, 6, 24); rim.translate(0, 0, .022); g.push(rim);
  for (let i = -4; i <= 4; i++) { const f = new THREE.BoxGeometry(.005, .17, .05); f.translate(i * .021, 0, -.115); g.push(f); }
  return mergeGeometries(g.map(x => { const y = x.toNonIndexed(); return y; }));
})();
const LENSN = 19;
export class Fixtures {
  constructor() { this.items = []; }
  /** LED flood/par can on a yoke. ground: spike+plate, else clamp */
  par(batch, light, o = {}) {
    const s = o.scale || 1, dir = light.dir.clone(), p = light.pos.clone().addScaledVector(dir, -.06 * s);
    this.items.push({ light, p, q: lookQ(dir), s });
    const side = V().crossVectors(dir, Y); if (side.lengthSq() < .01) side.set(1, 0, 0); side.normalize();
    const w = .145 * s, back = p.clone().addScaledVector(dir, -.03 * s), dn = o.hang ? 1 : -1, foot = back.clone().add(V(0, dn * .2 * s, 0));
    for (const k of [-1, 1]) { const a = back.clone().addScaledVector(side, k * w); batch.bar(MAT.black, a, a.clone().add(V(0, dn * .2 * s, 0)), .008 * s, 5); batch.add(MAT.black, new THREE.SphereGeometry(.02 * s, 8, 6), a); }
    batch.bar(MAT.black, foot.clone().addScaledVector(side, -w), foot.clone().addScaledVector(side, w), .008 * s, 5);
    if (!o.hang) { if (o.ground !== undefined) { batch.bar(MAT.black, foot, V(foot.x, o.ground, foot.z), .012, 6); batch.box(MAT.black, foot.x, o.ground + .012, foot.z, .26 * s, .012, .26 * s, Math.atan2(dir.x, dir.z)); } }
    else batch.add(MAT.black, new THREE.TorusGeometry(.035, .01, 6, 10), foot);
    return p.clone().addScaledVector(dir, -.14 * s);
  }
  build(parent) {
    const n = this.items.length; if (!n) return; const body = new THREE.InstancedMesh(parBody, MAT.black, n);
    const dots = []; for (let r = 0, c = 0; r < 3 && c < LENSN; r++) for (let k = 0, m = r ? r * 6 : 1; k < m; k++, c++) { const d = new THREE.CircleGeometry(.0175, 10); const a = k / m * 6.283 + r; d.translate(Math.cos(a) * r * .043, Math.sin(a) * r * .043, .021); dots.push(d); }
    const lens = new THREE.InstancedMesh(mergeGeometries(dots), new THREE.MeshBasicMaterial({ color: 0xffffff }), n);
    const base = new THREE.InstancedMesh(new THREE.CircleGeometry(.113, 20).translate(0, 0, .0195), MAT.grey, n);
    this.items.forEach((it, i) => { const m = xf(it.p, it.q, it.s); for (const x of [body, lens, base]) x.setMatrixAt(i, m); lens.setColorAt(i, it.light.color); });
    for (const x of [body, lens, base]) { x.computeBoundingSphere(); parent.add(x); } this.lens = lens;
  }
  update() { if (!this.lens) return; const c = new THREE.Color(); this.items.forEach((it, i) => { c.copy(it.light.color).multiplyScalar(Math.min(26, it.light.intensity * .14)); this.lens.setColorAt(i, c); }); this.lens.instanceColor.needsUpdate = true; }
}
/** weatherproof power distribution box, on little legs, with sockets and a lit indicator */
export function distro(batch, world, x, z, ry = 0) {
  const y = world.height(x, z), q = new THREE.Quaternion().setFromAxisAngle(Y, ry), P = (a, b, c) => V(a, b, c).applyQuaternion(q).add(V(x, y, z));
  batch.add(MAT.grey, new THREE.BoxGeometry(.5, .42, .26), P(0, .36, 0), q); batch.add(MAT.black, new THREE.BoxGeometry(.52, .03, .3), P(0, .585, 0), q);
  for (const i of [-1, 1]) for (const k of [-1, 1]) batch.bar(MAT.black, P(i * .22, 0, k * .1), P(i * .22, .16, k * .1), .012, 5);
  for (let i = 0; i < 3; i++) { const c = new THREE.CylinderGeometry(.036, .036, .05, 12); c.rotateX(Math.PI / 2); batch.add(batchBlue, c, P(-.15 + i * .15, .27, .145), q); }
  batch.box(MAT.yellow, ...P(0, .46, .134).toArray(), .09, .08, .004, ry);
  return P(0, .27, .17);
}
const batchBlue = std({ color: 0x0b3a86, roughness: .5 });
/** yellow/black cable protector ramp across the path */
export function cableRamp(batch, path, s) {
  const f = path.at(s), q = new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), f.n), w = path.width(s) + .6, n = Math.ceil(w / .9);
  const sh = new THREE.Shape([[-.26, 0], [-.11, .05], [.11, .05], [.26, 0]].map(a => new THREE.Vector2(...a)));
  for (let i = 0; i < n; i++) { const g = new THREE.ExtrudeGeometry(sh, { depth: .87, bevelEnabled: false }); g.rotateY(Math.PI / 2); const o = -w / 2 + i * .9; const p = f.p.clone().addScaledVector(f.n, o); p.y = .004; batch.add(MAT.black, g, p, q); batch.add(MAT.yellow, new THREE.BoxGeometry(.8, .012, .13), p.clone().addScaledVector(f.n, .44).add(V(0, .05, 0)), q); }
}
/** installation plaque: small lit sign on a post */
export function plaque(ctx, s, side, title, by, text) {
  const { world, scene, lights } = ctx, f = world.path.at(s), x = f.p.x + f.n.x * side * (world.path.width(s) / 2 + .75), z = f.p.z + f.n.z * side * (world.path.width(s) / 2 + .75), y = world.height(x, z);
  const c = document.createElement('canvas'); c.width = 512; c.height = 360; const g = c.getContext('2d'); g.fillStyle = '#16231b'; g.fillRect(0, 0, 512, 360);
  g.fillStyle = '#efe9d8'; g.font = '600 44px Georgia'; g.fillText(title, 34, 74); g.font = 'italic 22px Georgia'; g.fillStyle = '#b9c4ae'; g.fillText(by, 34, 110); g.fillStyle = '#ddd8c8'; g.font = '23px Georgia';
  let line = '', yy = 164; for (const w of text.split(' ')) { if (g.measureText(line + w).width > 440) { g.fillText(line, 34, yy); line = ''; yy += 33; } line += w + ' '; } g.fillText(line, 34, yy);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const grp = new THREE.Group(), ry = Math.atan2(-f.t.x - f.n.x * side * .9, -f.t.z - f.n.z * side * .9); grp.position.set(x, y, z); grp.rotation.y = ry;
  const m = std({ map: t, roughness: .55 }); m.emissive = new THREE.Color(1, 1, 1); m.emissiveMap = t; m.emissiveIntensity = .1;
  const face = new THREE.Mesh(new THREE.PlaneGeometry(.52, .365), m); face.position.set(0, 1.12, .022); face.rotation.x = -.3; grp.add(face);
  const b = new Batch(); b.add(MAT.black, new THREE.BoxGeometry(.55, .395, .025), V(0, 1.115, .005), new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), -.3)); b.bar(MAT.black, V(0, 0, 0), V(0, 1.05, -.01), .022, 8); b.bar(MAT.black, V(0, 1.27, -.05), V(0, 1.44, .1), .006, 5); b.bar(MAT.black, V(-.12, 1.44, .1), V(.12, 1.44, .1), .012, 6); b.build(grp);
  scene.add(grp); const lp = V(0, 1.42, .2).applyAxisAngle(Y, ry).add(grp.position); lights.add({ pos: lp, color: 0xffd9a8, intensity: .22, range: 2.4, halo: .15 });
}
/** rope and iron-pin edging */
export function ropeEdge(ctx, batch, cables, s0, s1, side, off = .55) {
  const { world } = ctx; let prev = null;
  for (let s = s0; s <= s1; s += 2.2) { const f = world.path.at(s), o = side * (world.path.width(s) / 2 + off), x = f.p.x + f.n.x * o, z = f.p.z + f.n.z * o, y = world.height(x, z), top = V(x, y + .62, z); batch.bar(MAT.black, V(x, y - .05, z), top, .008, 5); batch.add(MAT.black, new THREE.TorusGeometry(.022, .005, 5, 10), V(x, y + .64, z), new THREE.Quaternion().setFromAxisAngle(Y, Math.atan2(f.n.x, f.n.z))); if (prev) cables.sag(prev, top.clone(), .07, .006, 0x8a8574, 8); prev = top; }
}
