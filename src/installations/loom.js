// Invented: fluorescent cord strung between hoops, lit only by ultraviolet cannons.
import * as THREE from 'three';
import { Batch, Cables, MAT, plaque, distro, cableRamp, along } from '../core/kit.js';
import { glowCable } from '../core/glow.js';
import { V, rng, lerp } from '../core/util.js';
const S0 = 183, S1 = 202;
export default {
  name: 'The Loom', s: 178,
  reserve: (c) => { for (let s = S0 - 2; s < S1 + 3; s += 3) for (const o of [-4, 0, 4]) { const p = c.path.off(s, o); c.clear.push({ x: p.x, z: p.z, r: 4 }); } },
  build(ctx) {
    const { scene, path, world, lights, fixtures } = ctx, b = new Batch(), w = new Cables(), neon = new Cables(), R = rng(51), RD = 2.75, nh = 7, sp = (S1 - S0) / (nh - 1);
    const hoop = (s, th, r = RD) => path.off(s, -Math.cos(th) * r, Math.sin(th) * r * 1.12 + .12), COL = [0xff1470, 0xff5a08, 0xc8ff10, 0x10ffc0, 0x2a9dff, 0xff2ad8].map(c => new THREE.Color(c));
    for (let i = 0; i < nh; i++) { const s = S0 + i * sp, pts = []; for (let k = 0; k <= 34; k++) pts.push(hoop(s, k / 34 * Math.PI, RD + .03)); b.poly(MAT.black, pts, .026, 8); for (let k = 0; k <= 44; k++) b.add(MAT.steel, new THREE.TorusGeometry(.012, .003, 4, 8), hoop(s, k / 44 * Math.PI, RD - .008), new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), path.at(s).n)); for (const e of [0, Math.PI]) { const p = hoop(s, e, RD + .03); b.box(MAT.steel, p.x, .02, p.z, .3, .03, .2); world.colliders.push([p.x, p.z, .15]); } }
    for (const e of [0, Math.PI]) for (let i = 0; i < nh - 1; i++) { const a = []; for (let k = 0; k <= 6; k++) a.push(hoop(S0 + (i + k / 6) * sp, e, RD + .03)); b.poly(MAT.black, a, .022, 6); }
    const N = 44, tw = 15; for (let i = 0; i < nh - 1; i++) { const s = S0 + i * sp, ca = COL[i % 6], cb = COL[(i + 2) % 6];
      for (const dir of [1, -1]) for (let k = 0; k <= N; k++) { let e = k + dir * tw, B; if (e < 0) B = hoop(s + sp * k / tw, 0); else if (e > N) B = hoop(s + sp * (N - k) / tw, Math.PI); else B = hoop(s + sp, e / N * Math.PI); const A = hoop(s, k / N * Math.PI); if (A.distanceTo(B) < .12) continue; const c = dir > 0 ? ca : cb, pts = []; for (let q = 0; q <= 5; q++) { const p = A.clone().lerp(B, q / 5); p.y -= .012 * Math.sin(q / 5 * Math.PI); pts.push(p); } neon.add(pts, .0028, c, 5, k / N); neon.add([A, A.clone().add(V((R() - .5) * .03, -.05 - R() * .06, (R() - .5) * .03))], .002, c, 3, k / N); } }
    // painted canes growing out of the beds either side
    for (let i = 0; i < 420; i++) { const s = S0 - 1.5 + R() * (S1 - S0 + 3), sd = R() < .5 ? -1 : 1, p = path.off(s, sd * (3.25 + Math.pow(R(), 1.4) * 4.2)); if (world.sdf(p.x, p.z) < 1.3) continue; p.y = world.height(p.x, p.z); const h = .5 + R() * 1.5, d = V((R() - .5) * .22, 1, (R() - .5) * .22).normalize(), c = COL[Math.floor((s - S0 + 3) / 4.2 + R() * 1.3) % 6]; const top = p.clone().addScaledVector(d, h); w.add([p.clone().add(V(0, -.05, 0)), p.clone().addScaledVector(d, h * .45)], .0085, 0x5a4526, 6); neon.add([p.clone().addScaledVector(d, h * .45), top], .0092, c, 7, R()); neon.add([top, top.clone().addScaledVector(d, .004)], .009, c, 7, R()); for (let k = 0; k < 2; k++) { const q = p.clone().addScaledVector(d, h * (.2 + k * .12)); neon.add([q, q.clone().addScaledVector(d, .035)], .0095, COL[Math.floor(R() * 6)], 7, R()); } }
    const uv = []; for (let i = 0; i < 8; i++) { const s = S0 - .5 + i * 2.85, sd = i % 2 ? 1 : -1, p = path.off(s, sd * 3.9), y = world.height(p.x, p.z), l = lights.add({ type: 'spot', pos: V(p.x, y + .42, p.z), target: path.off(s + (i % 3 - 1) * 1.6, -sd * .6, 2.1), color: new THREE.Color(.13, .012, 1), angle: 52, inner: .2, intensity: 34, range: 11, vol: .22 }); const back = fixtures.par(b, l, { ground: y, scale: 1.7 }); uv.push(new THREE.Vector3(p.x, y + .4, p.z)); world.colliders.push([p.x, p.z, .3]); const q = path.off(s, sd * 6), so = i % 2 ? distro(b, world, q.x, q.z, i) : q.setY(world.height(q.x, q.z)); w.ground(world, back, so, .008); }
    const bounce = []; for (let i = 0; i < 6; i++) bounce.push(lights.add({ pos: path.off(S0 + (i + .5) * sp, 0, 1.6), color: COL[i].clone().lerp(COL[(i + 2) % 6], .5), intensity: 1.5, range: 5, halo: .12 }));
    cableRamp(b, path, S0 - 2.4); b.build(scene); w.build(scene);
    neon.build(scene, { mirror: true, mat: glowCable(`uniform vec3 uUV[8]; vec3 shade(vec3 c, float e, vec3 p, float t){ float ir = .16; for (int i = 0; i < 8; i++) { vec3 d = p - uUV[i]; ir += .85 / (1. + dot(d, d) * .3); } float s = fract(dot(p.xz, vec2(.041, -.052)) - t * .085 + e * .12); float sw = smoothstep(.16, 0., abs(s - .5)); return (c + .03) * ir * (.75 + 1.9 * sw); }`, { uUV: { value: uv } }) });
    plaque(ctx, 179.6, -1, 'The Loom', 'Fluorescent cord, ultraviolet', 'Nothing here gives off light. Six kilometres of painted cord answer to eight ultraviolet lamps.');
    ctx.tick.push((t) => bounce.forEach((l, i) => { l.intensity = 1.1 + .9 * Math.max(0, Math.sin(t * .53 - i * .8)); }));
  },
};
