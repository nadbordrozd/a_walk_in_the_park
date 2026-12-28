// Known: old trees washed in slow colour, with gobo projections turning on the lawn and path.
import * as THREE from 'three';
import { Batch, Cables, MAT, plaque, distro, cableRamp, ropeEdge } from '../core/kit.js';
import { V, rng } from '../core/util.js';
export default {
  name: 'Slow Colour', s: 78,
  reserve: (c) => { for (const [s, o] of [[84, -8.5], [92, 9], [101, -9], [109, 8.5]]) { const p = c.path.off(s, o); c.clear.push({ x: p.x, z: p.z, r: 8.5 }); } for (let s = 80; s < 113; s += 4) { const p = c.path.at(s).p; c.clear.push({ x: p.x, z: p.z, r: 6 }); } },
  build(ctx) {
    const { scene, path, world, lights, forest, fixtures } = ctx, b = new Batch(), w = new Cables(), R = rng(21), fl = [], gob = [];
    const PAL = [[1, .05, .32], [.02, .5, 1], [1, .3, .02], [.35, .04, 1], [.02, .9, .45]].map(c => new THREE.Color(...c));
    [[84, -8.5, 1], [92, 9, 2], [101, -9, 2], [109, 8.5, 1]].forEach(([s, o, sd], i) => {
      const p = path.off(s, o), y = world.height(p.x, p.z), sc = 1.05 + .1 * R(); forest.hero('oak', sd, p.x, y, p.z, R() * 6, sc); world.litter(p.x, p.z, 8, 1); world.colliders.push([p.x, p.z, .7]);
      const bx = path.off(s + 3.4, o * .93), so = distro(b, world, bx.x, bx.z, R() * 6);
      for (let k = 0; k < 4; k++) { const a = Math.atan2(path.at(s).p.z - p.z, path.at(s).p.x - p.x) + [-.75, .75, 2.4, -2.2][k], r = [3.3, 3.3, 2.6, 2.6][k], x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, gy = world.height(x, z);
        const l = lights.add({ type: 'spot', pos: V(x, gy + .3, z), target: V(p.x + Math.cos(a) * .5, y + 7.5, p.z + Math.sin(a) * .5), angle: 41, inner: .35, intensity: 1100, range: 25, shadow: true, vol: .13 }); const back = fixtures.par(b, l, { ground: gy, scale: 1.25 }); w.ground(world, back, so, .0075, 0x070707, .4, k); fl.push([l, i, k]); world.colliders.push([x, z, .25]); }
    });
    const tower = (s, o, tgt, gobo, col, ang, I, spin) => { const p = path.off(s, o), y = world.height(p.x, p.z), top = V(p.x, y + 4.4, p.z); b.truss(V(p.x, y, p.z), top, .29, MAT.black); b.box(MAT.black, p.x, y + .03, p.z, 1, .06, 1); for (const [q, e] of [[.36, .36], [-.36, .36], [.36, -.36], [-.36, -.36]]) b.box(MAT.steel, p.x + q, y + .1, p.z + e, .2, .1, .2); world.colliders.push([p.x, p.z, .55]);
      const dir = tgt.clone().sub(top).normalize(), hp = top.clone().add(V(0, .3, 0)), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), dir); b.add(MAT.grey, new THREE.BoxGeometry(.34, .3, .62), hp, q); const lens = new THREE.CylinderGeometry(.09, .08, .16, 18); lens.rotateX(Math.PI / 2); b.add(MAT.black, lens, hp.clone().addScaledVector(dir, .38), q); b.bar(MAT.black, top, hp, .025, 6);
      const lp = hp.clone().addScaledVector(dir, .5), l = lights.add({ type: 'spot', pos: lp, target: tgt, color: col, angle: ang, inner: .85, intensity: I, range: 22, shadow: true, gobo, goboSpin: spin, vol: .42 }); const disc = new THREE.Mesh(new THREE.CircleGeometry(.07, 18), new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(14) })); disc.position.copy(hp).addScaledVector(dir, .465); disc.quaternion.copy(q); scene.add(disc);
      w.add([hp.clone(), top.clone().add(V(.16, -.3, 0)), V(p.x + .16, y + 2, p.z), V(p.x + .17, y + .05, p.z)], .008); const d = path.off(s + 1.4, o * 1.15), so = distro(b, world, d.x, d.z, .4); w.ground(world, V(p.x + .17, y, p.z), so, .008); gob.push(l); return l; };
    tower(87.5, 4.6, path.off(85, -1.8), 0, 0xbfe0ff, 26, 300, .1); tower(96.5, -4.8, path.off(96, 1.6), 1, 0xffc46a, 28, 260, -.05); tower(105, 4.7, path.off(103.5, -1.2), 0, 0xcfd8ff, 27, 300, -.12); tower(113.5, -4.4, path.off(111, .8), 3, 0xff8ad0, 26, 260, .09);
    cableRamp(b, path, 90); ropeEdge(ctx, b, w, 81, 112, -1); ropeEdge(ctx, b, w, 81, 112, 1); b.build(scene); w.build(scene);
    plaque(ctx, 79.4, 1, 'Slow Colour', 'LED flood, gobo projection', 'Four oaks breathe through a five-colour cycle while snow and leaves turn on the ground.');
    const c = new THREE.Color(); ctx.tick.push((t) => { for (const [l, i, k] of fl) { const f = (t * .055 + i * .8 + (k > 1 ? 1.6 : 0)) % 5, a = Math.floor(f), e = f - a, m = e * e * (3 - 2 * e); c.copy(PAL[a]).lerp(PAL[(a + 1) % 5], m); l.color.copy(c); } });
  },
};
