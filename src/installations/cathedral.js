// Known: the "Cathedral of Light" tunnel.
import * as THREE from 'three';
import { Batch, Cables, Bulbs, MAT, blooms, BLOOM, xf, plaque, distro, cableRamp } from '../core/kit.js';
import { V, rng, smooth } from '../core/util.js';
const S0 = 39, S1 = 74, HW = 2.65, Y0 = 1.9, C = 1.185, RR = HW + C;
const LEG = Y0, ARC = RR * Math.acos(C / RR), HALF = LEG + ARC;
function arch(u, k = 1) { // u in [-1,1] across, metres measured along the profile
  const d = (1 - Math.abs(u)) * HALF, sg = Math.sign(u) || 1; let x, y; if (d < LEG) { x = HW; y = d; } else { const a = (d - LEG) / RR; x = RR * Math.cos(a) - C; y = Y0 + RR * Math.sin(a); } return [sg * Math.max(0, x) * k, y * (k * .5 + .5)]; }
const wave = (s, t) => { const a = .5 + .5 * Math.sin(s * .16 - t * .55), c = .5 + .5 * Math.sin(s * .09 + t * .23 + 2), k = smooth(.45, .95, a), m = smooth(.7, 1, c) * k; return [1 - .35 * k * (1 - m) - .1 * m, .56 + .02 * k * (1 - m) - .3 * m, .2 + .75 * k * (1 - m) + .22 * m]; };
export default {
  name: 'Cathedral of Light', s: 34,
  reserve: (c) => { for (let s = S0 - 3; s < S1 + 4; s += 3) { const p = c.path.at(s).p; c.clear.push({ x: p.x, z: p.z, r: 4.2 }); } },
  build(ctx) {
    const { scene, path, world, lights } = ctx, b = new Batch(), w = new Cables(), R = rng(8), at = (s, u, k = 1) => { const f = path.at(s), [x, y] = arch(u, k); return f.p.addScaledVector(f.n, x).setY(y); };
    const GL = `vec3 shade(vec3 c, vec4 d, vec3 p, float t){ float s = d.y; float a = .5 + .5 * sin(s * .16 - t * .55), e = .5 + .5 * sin(s * .09 + t * .23 + 2.), k = smoothstep(.45, .95, a), m = smoothstep(.7, 1., e) * k;
      vec3 q = vec3(1. - .35*k*(1.-m) - .1*m, .56 + .02*k*(1.-m) - .3*m, .2 + .75*k*(1.-m) + .22*m); float tw = sin(t * (1.5 + 3. * d.x) + d.x * 90.); return q * (.8 + .25 * tw + 2.2 * pow(max(tw, 0.), 40.)); }`, bl = new Bulbs(GL), caps = [], white = new THREE.Color(1, 1, 1);
    const ribs = Math.round((S1 - S0) / 1.75), sp = (S1 - S0) / ribs, U = 40;
    for (let i = 0; i <= ribs; i++) { const s = S0 + i * sp, pts = []; for (let k = -U / 2; k <= U / 2; k++) pts.push(at(s, k / (U / 2), 1.012)); b.poly(MAT.white, pts, i === 0 || i === ribs ? .035 : .021, 6); for (const u of [-1, 1]) { const p = at(s, u, 1.012); b.box(MAT.steel, p.x, .02, p.z, .22, .03, .22); b.bar(MAT.steel, V(p.x, 0, p.z), V(p.x, .16, p.z), .03, 8); } }
    for (const u of [-.93, -.78, -.61, -.45, -.24, 0, .24, .45, .61, .78, .93]) for (let i = 0; i < ribs; i++) b.bar(MAT.white, at(S0 + i * sp, u, 1.012), at(S0 + (i + 1) * sp, u, 1.012), .011, 5);
    // Light strings hung over the frame like a curtain: up one side, over the ridge, down the other. Each was hung by hand, so no two line up,
    // the lamps start at a different height on every string, and each flower cap points its own way.
    const UP = V(0, 1, 0), q = new THREE.Quaternion(), dir = V(0, 0, 0), gap = .1, ns = Math.floor((S1 - S0 - .1) / gap);
    const lamp = (p, s, inward, f, sz) => { dir.copy(inward).multiplyScalar(.35 + R() * .9).addScaledVector(f.t, (R() - .5) * 1.7).addScaledVector(f.n, (R() - .5) * .7).add(V(0, (R() - .62) * 1.3, 0)).normalize(); const L = sz * (.7 + R() * .9), d = [R(), s, 0, 0]; q.setFromUnitVectors(UP, dir); caps.push({ m: xf(p, q, V(sz, L, sz)), c: white, d, k: Math.floor((s - S0) / 1.3) * 100 + Math.floor((Math.sign(inward.dot(f.n)) || 1) * 4 + p.y * 1.1) }); bl.add(p.clone().addScaledVector(dir, BLOOM * L), .0048 * (.85 + R() * .4), white, d[0], s); };
    for (let k = 0; k < ns; k++) { const s0 = S0 + .08 + (k + (R() - .5) * .55) * gap, ph = R() * 6.28, sw = .012 + .022 * R(), sl = .6 + R(), N = 46, pts = [], F = path.at(s0), c = F.p.clone().setY(2.1);
      const on = (u) => at(s0 + sw * Math.sin(u * 5.3 + ph) + .012 * Math.sin(u * 17 + ph * 3), u, 1 - .009 * sl * Math.abs(Math.sin(u * 13.5 + ph * .2))); for (let i = 0; i <= N; i++) pts.push(on(-.995 + 1.99 * i / N)); w.add(pts, .0016, 0xcfcabb, 3);
      for (let m = R() * .11 + .06; m < HALF * 2 - .06; m += .108 * (.8 + R() * .4)) { const p = on(m / HALF - 1); lamp(p, s0, c.clone().sub(p).normalize(), F, .85 + R() * .4); } }
    // portal fronts: triple ring and tracery
    for (const [s, dir] of [[S0, -1], [S1, 1]]) { for (let r = 0; r < 3; r++) { const k = 1.03 + r * .055, n = 210; const ring = []; for (let i = 0; i <= n; i++) { const p = at(s + dir * .05, -1 + 2 * i / n, k); ring.push(p); if (i < n) bl.add(p.clone().addScaledVector(path.at(s).t, dir * (.012 + R() * .03)).add(V(0, (R() - .5) * .03, 0)), .0075, white, R(), s); } w.add(ring, .002, 0xcfcabb, 3); if (r === 2) b.poly(MAT.white, ring.filter((_, i) => i % 6 === 0), .018, 5); }
      const f = path.at(s), P = (x, y) => f.p.clone().addScaledVector(f.n, x).addScaledVector(f.t, dir * .06).setY(y), seq = []; const cy = 4.45; for (let q = 0; q < 6; q++) { const a = q / 6 * 6.283 + .52, cx = Math.cos(a) * .3, c2 = cy + Math.sin(a) * .3; const o = []; for (let i = 0; i <= 26; i++) { const e = i / 26 * 6.283; o.push(P(cx + Math.cos(e) * .24, c2 + Math.sin(e) * .24)); } seq.push(o); } const big = []; for (let i = 0; i <= 60; i++) { const e = i / 60 * 6.283; big.push(P(Math.cos(e) * .6, cy + Math.sin(e) * .6)); } seq.push(big); for (const o of seq) { b.poly(MAT.white, o.filter((_, i) => i % 2 === 0), .01, 4); o.forEach((p, i) => i && bl.add(p.clone().addScaledVector(f.t, dir * .015), .0065, white, R(), s + i * .1)); }
      for (const [x0, y0, x1, y1] of [[-.42, 4.9, -.72, 5.06], [.42, 4.9, .72, 5.06], [-.6, 4.45, -1.35, 4.42], [.6, 4.45, 1.35, 4.42]]) b.bar(MAT.white, P(x0, y0), P(x1, y1), .01, 4); }
    caps.sort((a, b) => a.k - b.k); ctx.near.push(blooms(scene, GL, caps, { gain: 1.5, near: 7, chunk: 260 }));
    const ls = []; for (let s = S0 + .8; s < S1; s += 2.4) for (const o of [-1.25, 1.25]) ls.push([lights.add({ pos: path.off(s, o, 3.3), intensity: 15, range: 8, halo: .3 }), s]); for (const s of [S0 - 1.2, S1 + 1.2]) ls.push([lights.add({ pos: path.off(s, 0, 4), intensity: 30, range: 14, halo: .4 }), s]);
    for (const [s, o] of [[S0 - 1, 3.7], [S1 + .6, -3.7], [56, 3.9]]) { const p = path.off(s, o), so = distro(b, world, p.x, p.z, 1.2), e = path.off(s, Math.sign(o) * 2.75); w.ground(world, so, e, .008); w.ground(world, so, path.off(s + 2, Math.sign(o) * 2.75), .008, 0x070707, .3, 5); }
    cableRamp(b, path, S0 - 1.6); b.build(scene); w.build(scene, { mirror: false }); bl.build(scene, { gain: 30 });
    plaque(ctx, 35.4, -1, 'Cathedral of Light', 'Steel, LED string', 'Around forty thousand pea lights on a gothic frame. Look up while you walk.');
    ctx.tick.push((t) => { for (const [l, s] of ls) { const c = wave(s, t); l.color.setRGB(c[0], c[1], c[2]); } });
  },
};
