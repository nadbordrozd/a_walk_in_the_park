// Known: fairy-light-wrapped avenue under festoon, with a bulb-lettered gate.
import * as THREE from 'three';
import { Batch, Cables, Bulbs, MAT, clutter, xf, along, plaque, distro, cableRamp } from '../core/kit.js';
import { wrap } from '../world/trees.js';
import { V, rng } from '../core/util.js';
const FONT = { A: '0111010001111111000110001', F: '1111110000111101000010000', T: '1111100100001000010000100', E: '1111110000111101000011111', R: '1111010001111101001010001', D: '1111010001100011000111110', K: '1000110010111001001010001', ' ': '0'.repeat(25) };
export default {
  name: 'The Avenue', s: 1,
  reserve: (c) => { for (let s = -2; s < 34; s += 4) { const p = c.path.at(s).p; c.clear.push({ x: p.x, z: p.z, r: 6 }); } },
  build(ctx) {
    const { scene, path, world, lights, forest } = ctx, b = new Batch(), w = new Cables(), R = rng(3), warm = new THREE.Color(1, .56, .2), tw = new Bulbs(`vec3 shade(vec3 c, vec4 d, vec3 p, float t){ float k = sin(t * (1.1 + d.x) + d.x * 40.); return c * (.75 + .35 * k + 1.8 * pow(max(k, 0.), 24.)); }`), socks = [];
    [12.5, 18.5, 24.5, 30.5].forEach((s, i) => { for (const sd of [-1, 1]) {
      const f = path.off(s, sd * (3.5 + .3 * R())), y = world.height(f.x, f.z), br = forest.hero('small', 1 + (i * 2 + (sd > 0 ? 1 : 0)) % 4, f.x, y, f.z, R() * 6, 1.05 + R() * .15); world.colliders.push([f.x, f.z, .3]); world.litter(f.x, f.z, 3, .7);
      const cr = V(0, 0, 0); let n = 0;
      br.forEach((q, k) => { if (q.lv > 2) return; const pts = wrap(q, [.075, .07, .1][q.lv], .007, q.lv === 2 ? .85 : 1, k); if (pts.length < 3) return; w.add(pts, .0016, 0x0d1a0d, 3); for (const p of along(pts, [.075, .075, .09][q.lv])) tw.add(p, .0042, warm, R()); if (q.lv === 2) { cr.add(q.pts[3]); n++; } });
      cr.divideScalar(n); lights.add({ pos: V(f.x + (path.at(s).p.x - f.x) * .18, y + 1.2, f.z), color: 0xffc27c, intensity: 6, range: 7, halo: .5 }); lights.add({ pos: cr, color: 0xffc27c, intensity: 13, range: 10, halo: .7 });
      const box = path.off(s + 2, sd * 4.6), so = distro(b, world, box.x, box.z, R() * 6); w.ground(world, V(f.x + .3, y, f.z), so, .006);
    } });
    // festoon zig-zag
    const fb = new Bulbs('vec3 shade(vec3 c, vec4 d, vec3 p, float t){ return c * (.94 + .06 * sin(t * 9. + d.x * 50.)); }'), poles = []; for (let s = 9.6, i = 0; s < 35; s += 5.2, i++) for (const sd of [-1, 1]) { const p = path.off(s, sd * 2.35), y = world.height(p.x, p.z), top = V(p.x, 4.25, p.z); b.bar(MAT.black, V(p.x, y - .1, p.z), top, .03, 10); b.add(MAT.black, new THREE.SphereGeometry(.045, 10, 8), top); b.box(MAT.black, p.x, y + .01, p.z, .3, .02, .3); world.colliders.push([p.x, p.z, .12]); (poles[i] ||= {})[sd] = top; }
    for (let i = 0; i < poles.length - 1; i++) for (const [a, c] of [[-1, 1], [1, -1], [1, 1], [-1, -1]]) { const cross = a !== c; if (cross && (i % 2 ? a < 0 : a > 0) && i > 0 && false) continue; const A = poles[i][a], C = poles[i + 1][c], pts = w.sag(A, C, cross ? .55 : .35, .0045, 0x060606, 18), bs = along(pts, .46); bs.forEach((p, k) => { w.add([p.clone(), p.clone().add(V(0, -.035, 0))], .003, 0x060606, 4); socks.push(xf(p.clone().add(V(0, -.052, 0)))); fb.add(p.clone().add(V(0, -.105, 0)), .029, new THREE.Color(1, .6, .26), R()); if (k % 5 === 2) lights.add({ pos: p.clone().add(V(0, -.2, 0)), color: 0xffcc92, intensity: cross ? 2.6 : 1.8, range: 6.5, halo: .35 }); }); }
    ctx.near.push(clutter(scene, new THREE.CylinderGeometry(.0145, .017, .045, 10), MAT.black, socks, 22));
    // gate with bulb lettering
    const f = path.at(7.6), L = path.off(7.6, -2.65), Rr = path.off(7.6, 2.65); b.truss(L.clone().setY(0), L.clone().setY(3.9)); b.truss(Rr.clone().setY(0), Rr.clone().setY(3.9)); b.truss(L.clone().setY(3.75), Rr.clone().setY(3.75)); for (const p of [L, Rr]) { b.box(MAT.black, p.x, .03, p.z, .8, .05, .8); world.colliders.push([p.x, p.z, .35]); }
    const txt = 'AFTER DARK', gate = new Bulbs('vec3 shade(vec3 c, vec4 d, vec3 p, float t){ float w = fract(d.y * .05 - t * .22); return c * (.8 + 1.1 * smoothstep(.12, 0., abs(w - .5))); }'), st = .072; let col = 0; const W = txt.length * 6 - 1; const board = f.p.clone().add(V(0, 4.22, 0)); b.add(MAT.black, new THREE.BoxGeometry(W * st + .3, .6, .03), board, new THREE.Quaternion().setFromUnitVectors(V(1, 0, 0), f.n));
    for (const ch of txt) { const g = FONT[ch]; for (let r = 0; r < 5; r++) for (let c = 0; c < 5; c++) if (g[r * 5 + c] === '1') gate.add(board.clone().addScaledVector(f.n, (col + c - W / 2 + .5) * st).addScaledVector(f.t, -.035).add(V(0, (2 - r) * .095, 0)), .017, warm, R(), col + c); col += 6; }
    lights.add({ pos: board.clone().addScaledVector(f.t, -.7).add(V(0, -.2, 0)), color: 0xffc684, intensity: 7, range: 8, halo: .5 });
    cableRamp(b, path, 8.5); b.build(scene); w.build(scene); tw.build(scene, { gain: 26 }); fb.build(scene, { gain: 13 }); gate.build(scene, { gain: 7 });
    plaque(ctx, 3.4, 1, 'The Avenue', 'Fairy light, festoon', 'Eight crab apples, each wound by hand with about 250 metres of warm-white LED string.');
  },
};
