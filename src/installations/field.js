// Known (after Bruce Munro): a lawn of frosted spheres on stems, fed by glowing fibre.
import * as THREE from 'three';
import { Batch, Cables, MAT, cableMat, plaque, distro, cableRamp } from '../core/kit.js';
import { glowCable } from '../core/glow.js';
import { LAYER, lightUniforms } from '../core/lights.js';
import { V, rng, GLSL_NOISE } from '../core/util.js';
const FN = `vec3 fld(vec2 p, float t){ float a = sin(p.x * .19 + t * .33) + sin(p.y * .16 - t * .26 + 1.) + sin((p.x + p.y) * .11 + t * .19); float h = .62 + .16 * a; float b = .5 + .5 * sin(p.x * .34 - p.y * .27 + t * .7); return hsv(h, .86, 1.) * (.28 + .72 * b * b); }`;
const fld = (x, y, t, c) => { const a = Math.sin(x * .19 + t * .33) + Math.sin(y * .16 - t * .26 + 1) + Math.sin((x + y) * .11 + t * .19), h = .62 + .16 * a, b = .5 + .5 * Math.sin(x * .34 - y * .27 + t * .7), v = .28 + .72 * b * b; const q = [0, 2 / 3, 1 / 3].map(o => { let k = h + o; k -= Math.floor(k); return v * (1 - .86 + .86 * Math.min(1, Math.max(0, Math.abs(k * 6 - 3) - 1))); }); c.setRGB(q[0], q[1], q[2]); };
export default {
  name: 'Field of Light', s: 116,
  reserve: (c) => { for (let s = 119; s < 149; s += 4) for (const o of [-7, 0, 7]) { const p = c.path.off(s, o); c.clear.push({ x: p.x, z: p.z, r: 7 }); } },
  build(ctx) {
    const { scene, path, world, lights } = ctx, b = new Batch(), w = new Cables(), fib = new Cables(), R = rng(31), P = [], cells = new Map();
    for (let i = 0; i < 9000 && P.length < 760; i++) { const s = 119 + R() * 29, sd = R() < .5 ? -1 : 1, o = sd * (2.35 + Math.pow(R(), .8) * 10.5), p = path.off(s, o); if (world.sdf(p.x, p.z) < .6 || P.some(q => (q.x - p.x) ** 2 + (q.z - p.z) ** 2 < .62 * .62)) continue; p.y = world.height(p.x, p.z); p.h = .42 + R() * .42; P.push(p); }
    const hubs = [[123, -6], [123, 6], [130, -8], [131, 7], [138, -6], [138, 8], [145, -7], [145, 6]].map(([s, o]) => { const p = path.off(s, o), y = world.height(p.x, p.z); b.add(MAT.black, new THREE.BoxGeometry(.42, .24, .34), V(p.x, y + .13, p.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), s)); b.bar(MAT.steel, V(p.x - .12, y + .25, p.z), V(p.x + .12, y + .25, p.z), .008, 5); return V(p.x, y + .1, p.z); });
    const Q = new THREE.Quaternion(), geo = new THREE.IcosahedronGeometry(.066, 3), mat = new THREE.ShaderMaterial({ uniforms: { uTime: lightUniforms.uTime }, vertexShader: `varying vec3 vN, vV, vC; varying float vY; uniform float uTime; ${GLSL_NOISE} ${FN} void main(){ vec4 wp = instanceMatrix * vec4(position, 1.); vN = mat3(instanceMatrix) * normal; vV = cameraPosition - wp.xyz; vY = position.y / .066; vC = fld(instanceMatrix[3].xz, uTime); gl_Position = projectionMatrix * viewMatrix * wp; }`, fragmentShader: `varying vec3 vN, vV, vC; varying float vY; void main(){ float f = max(dot(normalize(vN), normalize(vV)), 0.); float hot = exp(-pow((vY + .95) / .32, 2.)); float l = max(vC.r, max(vC.g, vC.b)); gl_FragColor = vec4((vC * (.4 + .6 * f) + (vC + l * .2) * hot * 2.2 + l * .008) * 1.7, 1.); }` });
    const sph = new THREE.InstancedMesh(geo, mat, P.length);
    P.forEach((p, i) => { const tilt = V((R() - .5) * .14, 1, (R() - .5) * .14).normalize(), top = p.clone().addScaledVector(tilt, p.h); w.add([p.clone().add(V(0, -.04, 0)), top.clone()], .0042, 0x33363a, 5); b.add(MAT.black, new THREE.CylinderGeometry(.013, .009, .035, 8), top.clone().addScaledVector(tilt, -.004)); sph.setMatrixAt(i, new THREE.Matrix4().compose(top.clone().addScaledVector(tilt, .062), Q, V(1, 1, 1)));
      let h = hubs[0], bd = 1e9; for (const q of hubs) { const d = q.distanceTo(p); if (d < bd && world.path.nearest(q.x, q.z).d > 1) { bd = d; h = q; } } if ((h.x - p.x) ** 2 + (h.z - p.z) ** 2 > .1 && fibOk(world, h, p)) { const pts = fib.ground(world, h.clone(), p.clone(), .0016, 0xffffff, .22, i); void pts; }
      fib.add([p.clone(), p.clone().addScaledVector(tilt, p.h * .5).add(V(.007, 0, 0)), top.clone().add(V(.004, 0, 0))], .0017, 0xffffff, 3);
      const k = Math.floor(p.x / 2.6) + ',' + Math.floor(p.z / 2.6); if (!cells.has(k)) cells.set(k, []); cells.get(k).push(p); });
    sph.computeBoundingSphere(); scene.add(sph);
    const ls = [...cells.values()].map(a => { const c = V(0, 0, 0); a.forEach(p => c.add(p)); c.divideScalar(a.length); return lights.add({ pos: V(c.x, c.y + .75, c.z), intensity: .55 * a.length, range: 4.2, halo: .55 }); });
    let prev = null; hubs.forEach((h, i) => { if (i % 2 === 0) { const p = path.off(121 + i * 3.6, i % 4 ? 9.5 : -9.5), so = distro(b, world, p.x, p.z, i); void so; } prev = h; }); void prev;
    cableRamp(b, path, 134); b.build(scene); w.build(scene, { mirror: false }); fib.build(scene, { mirror: false, mat: glowCable(`${FN} vec3 shade(vec3 c, float e, vec3 p, float t){ float run = .5 + .5 * sin((p.x + p.z) * 2.1 - t * 3.); return fld(p.xz, t) * (.35 + .5 * run * run); }`) });
    plaque(ctx, 117, -1, 'Field of Light', 'Acrylic, fibre optic', 'Seven hundred and sixty frosted spheres. All the colour comes down the fibres from eight small boxes.');
    ctx.tick.push((t) => { for (const l of ls) fld(l.pos.x, l.pos.z, t, l.color); });
  },
};
function fibOk(world, a, b) { for (let i = 1; i < 6; i++) { if (world.sdf(a.x + (b.x - a.x) * i / 6, a.z + (b.z - a.z) * i / 6) < .5) return false; } return true; }
