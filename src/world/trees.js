import * as THREE from 'three';
import { lit, LAYER, lightUniforms } from '../core/lights.js';
import { V, rng, lerp, clamp, GLSL_NOISE } from '../core/util.js';
import { SHIFT } from './path.js';

// spec: per-level child count / angle / length ratio etc.
const SPEC = {
  oak:   { h: 5, r: .42, lv: 5, n: [7, 8, 6, 6], ang: [58, 52, 48, 45], len: [1.45, .56, .5, .5], gn: [.05, .17, .22, .25, .3], up: [.02, .06, .05, .03, .02], st: [.62, .22, .2, .15], rad: [.5, .5, .5, .5] },
  lime:  { h: 13, r: .32, lv: 4, n: [26, 9, 8], ang: [58, 46, 42], len: [.42, .42, .42], gn: [.03, .1, .16, .22], up: [.01, .07, .05, .02], st: [.2, .18, .15], rad: [.32, .45, .5] },
  birch: { h: 13, r: .14, lv: 4, n: [30, 8, 7], ang: [42, 38, 34], len: [.27, .5, .6], gn: [.04, .1, .16, .2], up: [.01, .05, -.09, -.22], st: [.2, .15, .1], rad: [.33, .4, .5] },
  small: { h: 2.1, r: .15, lv: 5, n: [5, 6, 6, 5], ang: [50, 48, 44, 42], len: [1.05, .6, .52, .5], gn: [.06, .2, .24, .28, .3], up: [.02, .07, .05, .03, .02], st: [.7, .2, .15, .1], rad: [.62, .55, .52, .5] },
};
export function skeleton(kind, seed, scale = 1) {
  const S = SPEC[kind], R = rng(seed * 977 + 13), out = [], rn = () => R() * 2 - 1, segs = [13, 9, 6, 4, 3];
  const grow = (o, d, L, r, lv, topR) => {
    const n = segs[lv], pts = [o.clone()], rad = [r], dir = d.clone(), p = o.clone();
    for (let i = 1; i <= n; i++) { dir.x += rn() * S.gn[lv]; dir.y += rn() * S.gn[lv] * .7 + S.up[lv]; dir.z += rn() * S.gn[lv]; dir.normalize(); p.addScaledVector(dir, L / n); pts.push(p.clone()); rad.push(lerp(r, topR, Math.pow(i / n, .8))); }
    if (lv === 0) { rad[0] *= 1.45; rad[1] *= 1.08; }
    out.push({ pts, rad, lv });
    if (lv + 1 >= S.lv) return;
    let az = R() * 6.28; const N = Math.max(2, Math.round(S.n[lv] * (.8 + R() * .4)));
    for (let k = 0; k < N; k++) {
      const t = lerp(S.st[lv], 1, (k + .5 * R() + .4) / N), f = Math.min(n - .001, t * n), i = Math.floor(f), q = pts[i].clone().lerp(pts[i + 1], f - i), pr = lerp(rad[i], rad[i + 1], f - i), ax = pts[i + 1].clone().sub(pts[i]).normalize();
      az += 2.4 + rn() * .5; const u = V().crossVectors(ax, Math.abs(ax.y) > .9 ? V(1, 0, 0) : V(0, 1, 0)).normalize(), v = V().crossVectors(ax, u), a = (S.ang[lv] + rn() * 14) * Math.PI / 180 * (lv === 0 && kind !== 'oak' && kind !== 'small' ? lerp(1.25, .6, t) : lerp(1.1, .65, t));
      const nd = ax.clone().multiplyScalar(Math.cos(a)).addScaledVector(u, Math.sin(a) * Math.cos(az)).addScaledVector(v, Math.sin(a) * Math.sin(az)).normalize();
      if (lv > 0 && nd.y < -.25 && kind !== 'birch') nd.y *= .3;
      const shape = (kind === 'lime' || kind === 'birch') && lv === 0 ? lerp(1.15, .3, Math.pow(t, 1.6)) : lerp(1.1, .72, t);
      const cr = Math.max(.0035 * scale, pr * S.rad[lv] * (.85 + R() * .3)), cl = L * S.len[lv] * shape * (.8 + R() * .4);
      grow(q, nd, cl, cr, lv + 1, Math.max(.0025, cr * (lv + 2 >= S.lv ? .35 : .3)));
    }
  };
  const lean = V(rn() * .05, 1, rn() * .05).normalize(); grow(V(0, -.15, 0), lean, S.h * scale, S.r * scale, 0, S.r * scale * (kind === 'oak' ? .62 : kind === 'small' ? .7 : .12));
  return out;
}
export function branchGeo(brs, far = false) {
  const P = [], N = [], U = [], Q = [], I = []; let base = 0; const maxL = Math.max(...brs.map(b => b.lv));
  brs.forEach((b, bi) => {
    if (far && b.lv === maxL && bi % 2) return; const st = far && b.lv > 1 ? 2 : 1, seg = far ? [7, 4, 3, 3, 3][b.lv] : [14, 9, 5, 3, 3][b.lv]; let idx = []; for (let i = 0; i < b.pts.length; i += st) idx.push(i); if (idx[idx.length - 1] !== b.pts.length - 1) idx.push(b.pts.length - 1);
    let up = null, len = 0; const reps = Math.max(1, Math.round(b.rad[0] * 6.28 / .9));
    idx.forEach((i, ii) => {
      const t = b.pts[Math.min(b.pts.length - 1, i + 1)].clone().sub(b.pts[Math.max(0, i - 1)]).normalize(); if (!up) up = Math.abs(t.y) > .85 ? V(1, 0, 0) : V(0, 1, 0); const u = V().crossVectors(t, up).normalize(), v = V().crossVectors(u, t); up = v.clone(); if (ii) len += b.pts[i].distanceTo(b.pts[idx[ii - 1]]);
      for (let k = 0; k <= seg; k++) { const a = k / seg * 6.28318, c = Math.cos(a), s = Math.sin(a), fl = b.lv === 0 ? 1 + .09 * Math.sin(a * 3 + 1) + .06 * Math.sin(a * 5 + len) + (i === 0 ? .18 * Math.sin(a * 5) : 0) : 1, r = b.rad[i] * fl; const n = u.clone().multiplyScalar(c).addScaledVector(v, s); P.push(b.pts[i].x + n.x * r, b.pts[i].y + n.y * r, b.pts[i].z + n.z * r); N.push(n.x, n.y, n.z); U.push(k / seg * reps, len / .9); Q.push(b.rad[i]); }
      if (ii < idx.length - 1) for (let k = 0; k < seg; k++) { const A = base + ii * (seg + 1) + k, B = A + 1, C = A + seg + 1, D = C + 1; I.push(A, C, B, B, C, D); }
    }); base += idx.length * (seg + 1);
  });
  const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', F(P, 3)); g.setAttribute('normal', F(N, 3)); g.setAttribute('uv', F(U, 2)); g.setAttribute('aR', F(Q, 1)); g.setIndex(I); g.computeBoundingSphere(); return g;
}
/** helix of wire around a branch; returns the polyline */
export function wrap(b, pitch, off = .008, t1 = 1, seed = 1) {
  const pts = [], n = b.pts.length - 1; let a = seed * 2.4, L = 0; for (let i = 0; i < n; i++) L += b.pts[i].distanceTo(b.pts[i + 1]);
  let up = null; const sampleT = []; let t = 0;
  while (t < t1) { sampleT.push(t); const r = b.rad[Math.min(n, Math.floor(t * n))]; const per = Math.max(8, Math.min(18, r * 60)); t += pitch * (.9 + .2 * Math.sin(t * 40 + seed)) / per / L; if (sampleT.length > 5000) break; }
  for (const q of sampleT) { const f = Math.min(n - .001, q * n), i = Math.floor(f), k = f - i, p = b.pts[i].clone().lerp(b.pts[i + 1], k), r = lerp(b.rad[i], b.rad[i + 1], k), d = b.pts[i + 1].clone().sub(b.pts[i]).normalize(); if (!up) up = Math.abs(d.y) > .85 ? V(1, 0, 0) : V(0, 1, 0); const u = V().crossVectors(d, up).normalize(), v = V().crossVectors(u, d); up = v.clone(); const per = Math.max(8, Math.min(18, r * 60)); a += 6.28318 / per; const fl = b.lv === 0 ? 1.1 : 1; p.addScaledVector(u, Math.cos(a) * (r * fl + off)).addScaledVector(v, Math.sin(a) * (r * fl + off)); pts.push(p); }
  return pts;
}

const leafMat = (col, rough) => lit(new THREE.MeshStandardMaterial({ color: col, roughness: rough, side: THREE.DoubleSide, vertexColors: true, defines: { STANDARD: '', TRANSLUCENT: '.35' } }), null, 'leaf');
export class Forest {
  constructor(scene, tex) {
    this.scene = scene; this.items = []; this.shapes = {};
    const bark = (k, col) => lit(new THREE.MeshStandardMaterial({ map: tex[k + '_d'], normalMap: tex[k + '_n'], roughnessMap: tex[k + '_r'], color: col, normalScale: new THREE.Vector2(1.6, 1.6), alphaToCoverage: true }), (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float aR; uniform float uPx; varying float vFade; varying float vHy;').replace('#include <begin_vertex>', `vec4 mvc_ = modelViewMatrix * vec4(position, 1.); float r_ = max(aR, .7 * -mvc_.z / uPx); vFade = aR / r_; vHy = position.y; vec3 transformed = position + normal * (r_ - aR);`);
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vFade; varying float vHy;').replace('#include <color_fragment>', 'diffuseColor.a = max(.3, vFade); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(.6, .95, .45), .5 * smoothstep(2.5, 0., vHy));')
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n if (vFade < .97 || !(dot(normal, normal) > .5)) normal = dot(vNormal, vNormal) > .01 ? normalize(vNormal) : vec3(0., 0., 1.);');
    }, 'bark');
    this.mats = { oak: bark('bark', 0xd8d2c8), lime: bark('bark2', 0xb9b2a4), birch: bark('bark2', 0xffffff), small: bark('bark', 0xc8beb0) };
    this.leaf = { rhodo: leafMat(0xffffff, .32), ilex: leafMat(0xffffff, .42) };
  }
  shape(kind, seed) {
    const id = kind + seed; if (this.shapes[id]) return this.shapes[id]; let o;
    if (kind === 'ilex') { const sk = skeleton('oak', seed, .85); o = { mat: this.mats.oak, near: branchGeo(sk.filter(b => b.lv < 4)), far: branchGeo(sk.filter(b => b.lv < 3), true), cast: branchGeo(sk.filter(b => b.lv < 2), true), ...this.foliage(sk, seed), leafMat: this.leaf.ilex }; }
    else if (kind === 'rhodo') o = { leafMat: this.leaf.rhodo, ...this.shrub(seed) };
    else { const sk = skeleton(kind, seed); o = { mat: this.mats[kind], near: branchGeo(sk), far: branchGeo(sk, true), cast: branchGeo(sk.filter(b => b.lv < 3 && b.rad[0] > .02), true) }; }
    return this.shapes[id] = o;
  }
  _leaves(list) { const P = [], N = [], C = [], I = []; let k = 0; const s = V(), n = V();
    for (const l of list) { s.crossVectors(l.d, l.n).normalize(); n.crossVectors(s, l.d).normalize(); const w = l.s * l.w, at = (t, x, up) => l.p.clone().addScaledVector(l.d, l.s * t).addScaledVector(s, x * w).addScaledVector(n, l.s * (up - .13 * t * t)), T = l.s > .24 ? null : [[at(.3, .82, .05), 1], [at(.72, .78, .045), 1], [at(.72, -.78, .045), -1], [at(.3, -.82, .05), -1]], tip = at(1, 0, 0), put = (q, sx) => { P.push(q.x, q.y, q.z); N.push(n.x - s.x * sx * .35, n.y - s.y * sx * .35, n.z - s.z * sx * .35); C.push(l.c[0], l.c[1], l.c[2]); };
      if (T) { put(l.p, 0); put(...T[0]); put(...T[1]); put(tip, 0); put(...T[2]); put(...T[3]); put(at(.5, 0, 0), 0); for (let q = 0; q < 6; q++) I.push(k + 6, k + q, k + (q + 1) % 6); k += 7; }
      else { put(l.p, 0); put(at(.5, 1, .05), 1); put(tip, 0); put(at(.5, -1, .05), -1); I.push(k, k + 1, k + 2, k, k + 2, k + 3); k += 4; } }
    const g = new THREE.BufferGeometry(), F = (a, n) => new THREE.Float32BufferAttribute(a, n); g.setAttribute('position', F(P, 3)); g.setAttribute('normal', F(N, 3)); g.setAttribute('color', F(C, 3)); g.setIndex(I); return g; }
  foliage(sk, seed) { const R = rng(seed + 5), L = [], rn = () => R() * 2 - 1; for (const b of sk) if (b.lv >= 3) for (let i = 1; i < b.pts.length; i++) for (let k = 0; k < (b.lv === 4 ? 4 : 2); k++) { const p = b.pts[i].clone().add(V(rn() * .16, rn() * .16, rn() * .16)); const g = .6 + R() * .7; L.push({ p, d: V(rn(), rn() * .6 - .1, rn()).normalize(), n: V(rn() * .7, 1, rn() * .7), s: .13 + R() * .07, w: .24, c: [.028 * g, .052 * g, .02 * g] }); } return { leaves: this._leaves(L), leavesFar: this._leaves(L.filter((_, i) => i % 4 === 0).map(l => ({ ...l, s: l.s * 2.1 }))) }; }
  shrub(seed) { const R = rng(seed + 50), L = [], rn = () => R() * 2 - 1, blobs = Array.from({ length: 6 }, (_, i) => [V(rn() * .9, .6 + R() * .75, rn() * .9), .65 + R() * .35]);
    for (let i = 0; i < 720; i++) { const [c, r] = blobs[i % 6], a = R() * 6.28, y = R() * 1.9 - .92, q = Math.sqrt(Math.max(0, 1 - y * y * .9)), o = V(Math.cos(a) * q, y, Math.sin(a) * q).normalize(), p = c.clone().addScaledVector(o, r * (.72 + .32 * R())); if (p.y < .04) continue; const ux = V().crossVectors(o, V(.3, 1, .2)).normalize(), vx = V().crossVectors(o, ux), g = .55 + R() * .8; for (let k = 0; k < 6; k++) { const b = k * 1.047 + R() * .5, d = ux.clone().multiplyScalar(Math.cos(b)).addScaledVector(vx, Math.sin(b)).addScaledVector(o, .25 + R() * .35).add(V(0, -.12, 0)).normalize(); L.push({ p, d, n: o, s: .13 + R() * .06, w: .17, c: [.022 * g, .05 * g, .018 * g] }); } }
    return { leaves: this._leaves(L), leavesFar: this._leaves(L.filter((_, i) => i % 3 === 0).map(l => ({ ...l, s: l.s * 1.7 }))) }; }
  place(kind, seed, x, y, z, rot = 0, s = 1) {
    const sh = this.shape(kind, seed), g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = rot; g.scale.setScalar(s); g.updateMatrixWorld(); const it = { p: V(x, y, z), near: [], far: [], cast: [] };
    const mk = (geo, mat, arr) => { const m = new THREE.Mesh(geo, mat); if (arr === it.cast) m.layers.set(LAYER.SHADOW); arr.push(m); g.add(m); m.updateMatrixWorld(); m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false; };
    if (sh.near) { mk(sh.near, sh.mat, it.near); mk(sh.far, sh.mat, it.far); mk(sh.cast, sh.mat, it.cast); } if (sh.leaves) { mk(sh.leaves, sh.leafMat, it.near); mk(sh.leavesFar, sh.leafMat, it.far); mk(sh.leavesFar, sh.leafMat, it.cast); }
    g.matrixAutoUpdate = false; this.scene.add(g); this.items.push(it); it.g = g; it.shrub = kind === 'rhodo'; return it;
  }
  /** a tree whose world-space branches are returned so lights can be strung on it */
  hero(kind, seed, x, y, z, rot = 0, s = 1) { this.place(kind, seed, x, y, z, rot, s); const m = new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), rot), V(s, s, s)); return skeleton(kind, seed).map(b => ({ lv: b.lv, pts: b.pts.map(p => p.clone().applyMatrix4(m)), rad: b.rad.map(r => r * s) })); }
  lod(cam, mirror) {
    for (const it of this.items) { const d = it.p.distanceTo(cam), n = !mirror && d < (it.shrub ? 13 : 26); it.g.visible = d < (it.shrub ? (mirror ? 26 : 75) : (mirror ? 80 : 150)); for (const m of it.near) m.visible = n; for (const m of it.far) m.visible = !n; }
  }

  scatter(world, clear) {
    const R = rng(77), put = [], P = world.path, KN = ['oak', 'lime', 'birch', 'oak', 'lime', 'ilex', 'ilex'];
    const ok = (x, z, r, gap) => clear.every(c => Math.hypot(c.x - x, c.z - z) > c.r + r) && put.every(q => Math.hypot(q[0] - x, q[1] - z) > (gap + q[2]) * .5) && world.pond(x, z) > r && !(z < -311 && x > -108 && x < 22 && z > -392);
    for (let i = 0; i < 8000 && put.length < 245; i++) { const x = -128 + R() * 184, z = -392 + R() * 530, d = world.sdf(x, z); if (d < 3.2 || (d > 15.5 && R() < .45) || !ok(x, z, 1.5, 6.4)) continue; const k = KN[Math.floor(R() * KN.length)], sd = 1 + Math.floor(R() * 2), s = .75 + R() * .5; put.push([x, z, 6.4]); this.place(k, sd, x, world.height(x, z), z, R() * 6.28, s); if (k !== 'ilex') world.litter(x, z, 5 * s, .85); if (d < 6) world.colliders.push([x, z, .5 * s]); }
    // evergreen screens between installations, so each one is a reveal
    for (const s of [37, 77, 115, 150, 180, 205.5, 234.5, 279, 327.5, ...[234.5, 264.5, 298, 303].map(s => s + SHIFT)]) for (const sd of [-1, 1]) for (let k = 0; k < 11; k++) { const p = P.off(s + (R() - .5) * 2.6, sd * (4.9 + k * 1.1)); if (world.sdf(p.x, p.z) < 1.5 || world.pond(p.x, p.z) < 2 || world.colliders.some(c => Math.hypot(c[0] - p.x, c[1] - p.z) < c[2] + .9) || (s > 290 + SHIFT && sd > 0 && k > 2)) continue; put.push([p.x, p.z, 1.5]); this.place('rhodo', 1 + k % 4, p.x, world.height(p.x, p.z) - .1, p.z, R() * 6.28, 1.1 + R() * .45); }
    let n = 0; for (let i = 0; i < 11000 && n < 230; i++) { const x = -128 + R() * 184, z = -392 + R() * 530, d = world.sdf(x, z); if (d < 2.4 || d > 24 && R() < .8 || !ok(x, z, 1.2, 1.2) || world.noShrub?.(x, z)) continue; const s = .8 + R() * .9; put.push([x, z, 2]); this.place('rhodo', 1 + Math.floor(R() * 4), x, world.height(x, z) - .1, z, R() * 6.28, s); n++; }
  }
}
export function sky(scene) {
  const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: { uTime: lightUniforms.uTime }, vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * viewMatrix * vec4(position + cameraPosition, 1.); gl_Position.z = gl_Position.w * .99999; }',
    fragmentShader: `varying vec3 vD; uniform float uTime; ${GLSL_NOISE} void main(){ vec3 d = normalize(vD); float y = max(d.y, 0.); vec2 p = d.xz / (y + .22) * .9 + uTime * .0025; float c = fbm(p * 1.3 + fbm(p * .7)); float cov = smoothstep(.36, .66, c);
      vec3 glow = mix(vec3(.022, .0145, .0095), vec3(.0035, .004, .0068), smoothstep(0., .55, y)); vec3 col = glow * (.45 + .95 * cov); vec2 sp = d.xz / (y + .35) * 170.; float st = step(.9975, h21(floor(sp))) * smoothstep(.42, .1, length(fract(sp) - .5)); col += st * vec3(.13, .14, .17) * (1. - cov) * smoothstep(.12, .5, y) * h21(floor(sp) + 9.); gl_FragColor = vec4(col, 1.); }` });
  const s = new THREE.Mesh(new THREE.SphereGeometry(400, 32, 16), m); s.frustumCulled = false; s.renderOrder = 3; scene.add(s);
}
