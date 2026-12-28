// Known technique, own staging: a laser sheet over haze. You walk beneath the surface of the sea.
import * as THREE from 'three';
import { Batch, Cables, MAT, plaque, distro } from '../core/kit.js';
import { lightUniforms } from '../core/lights.js';
import { V, rng, GLSL_NOISE, smooth } from '../core/util.js';
const SC = 281, RAD = 17, Y = 2.42;
export default {
  name: 'Undertow', s: 263.5,
  reserve: (c) => { const p = c.path.at(SC).p; for (let s = SC - 13; s <= SC + 13; s += 3) { const q = c.path.at(s).p; c.clear.push({ x: q.x, z: q.z, r: 3.6 }); } void p; },
  build(ctx) {
    const { scene, path, world, lights, forest } = ctx, b = new Batch(), w = new Cables(), c = path.at(SC).p, R = rng(81), src = [], tr = [];
    // tall trunks to catch the line of light
    for (const [s, o, k] of [[270, 3.9, 'lime'], [274, -4.2, 'lime'], [279, 4.3, 'oak'], [283, -3.9, 'lime'], [287, 4.1, 'lime'], [291, -4.4, 'lime'], [277, -8.5, 'lime'], [286, 9, 'oak']]) { const p = path.off(s, o), y = world.height(p.x, p.z); forest.place(k, 1 + (s % 2), p.x, y, p.z, R() * 6, 1.05); tr.push(new THREE.Vector3(p.x, p.z, k === 'oak' ? .4 : .27)); world.colliders.push([p.x, p.z, .5]); world.litter(p.x, p.z, 5, .9); }
    for (const [s, o] of [[268, -3.2], [276.5, 3.3], [285, -3.3], [293, 3.1]]) { const p = path.off(s, o), y = world.height(p.x, p.z); b.bar(MAT.black, V(p.x, y, p.z), V(p.x, Y - .13, p.z), .028, 8); for (let k = 0; k < 3; k++) { const a = k * 2.094; b.bar(MAT.black, V(p.x, y + .6, p.z), V(p.x + Math.cos(a) * .45, y, p.z + Math.sin(a) * .45), .014, 6); } const f = path.at(s), q = new THREE.Quaternion().setFromUnitVectors(V(0, 0, 1), f.n.clone().multiplyScalar(-Math.sign(o))); b.add(MAT.grey, new THREE.BoxGeometry(.26, .16, .36), V(p.x, Y - .02, p.z), q); for (let k = -3; k <= 3; k++) b.add(MAT.black, new THREE.BoxGeometry(.004, .14, .1), V(p.x, Y - .02, p.z).add(V(k * .032, 0, -.2).applyQuaternion(q)), q); src.push(new THREE.Vector2(p.x, p.z)); world.colliders.push([p.x, p.z, .45]); w.add([V(p.x + .05, Y - .1, p.z), V(p.x + .04, 1, p.z), V(p.x + .06, y + .03, p.z)], .008); const d = path.off(s + 1.6, o * 1.45), so = distro(b, world, d.x, d.z, s); w.ground(world, V(p.x + .06, y, p.z), so, .008);
      const hz = path.off(s - 2, o * 1.2), hy = world.height(hz.x, hz.z); b.box(MAT.black, hz.x, hy + .17, hz.z, .5, .3, .34, s); b.bar(MAT.steel, V(hz.x, hy + .2, hz.z), V(hz.x + .3, hy + .24, hz.z), .05, 12); w.ground(world, V(hz.x, hy, hz.z), so, .007);
      lights.add({ pos: V(p.x, Y, p.z).addScaledVector(f.n, -Math.sign(o) * .3), color: 0x20ffb0, intensity: 1.2, range: 4, halo: .6 }); }
    const ls = []; for (let i = 0; i < 8; i++) { const s = SC - 12 + i * 3.4; ls.push(lights.add({ pos: path.off(s, (i % 2 ? 1 : -1) * 1.6, Y + 1.3), color: 0x12d8c0, intensity: 2.6, range: 9, halo: .04 })); }
    const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uTime: lightUniforms.uTime, uC: { value: new THREE.Vector2(c.x, c.z) }, uSrc: { value: src }, uTr: { value: tr } }, vertexShader: 'varying vec3 vW; void main(){ vec4 p = modelMatrix * vec4(position, 1.); vW = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 vW; uniform float uTime; uniform vec2 uC, uSrc[4]; uniform vec3 uTr[8]; ${GLSL_NOISE}
        void main(){ vec2 p = vW.xz; float t = uTime; float r = distance(p, uC); float edge = smoothstep(${RAD}., ${RAD - 6}., r); vec2 q = p * .42 + vec2(t * .05, t * .03); vec2 a = vec2(fbm(q), fbm(q + 5.2)); vec2 c2 = vec2(fbm(q + 2.4 * a + vec2(1.7, 9.2) + t * .055), fbm(q + 2.4 * a + vec2(8.3, 2.8) - t * .045)); float f = fbm(q * 1.4 + 2.6 * c2);
          float fila = pow(1. - abs(f * 2. - 1.), 9.) ; float body = smoothstep(.22, .72, f); float I = body * body * .55 + fila * 1.25 + .02; float sc = 0.; for (int i = 0; i < 4; i++) { vec2 d = p - uSrc[i]; float an = atan(d.y, d.x), L = length(d), vis = 1.; for (int k = 0; k < 8; k++) { vec2 g = uTr[k].xy - uSrc[i]; float al = dot(g, d) / max(L, .01); if (al > 0. && al < L) { float pd = abs(g.x * d.y - g.y * d.x) / max(L, .01); vis *= smoothstep(uTr[k].z * .85, uTr[k].z * 1.1, pd); } } sc += vis * (.55 + .45 * vn(vec2(an * 60., t * 7. + float(i)))) * 5. / (4. + length(d)); }
          vec3 v = normalize(cameraPosition - vW); float gz = min(5., .32 / (abs(v.y) + .05)); vec2 hd = normalize(vW.xz - cameraPosition.xz); float up = (vW.y - cameraPosition.y) / max(distance(vW.xz, cameraPosition.xz), .01);
          for (int k = 0; k < 8; k++) { vec2 g = uTr[k].xy - vW.xz; float al = dot(g, hd), pd = abs(g.x * hd.y - g.y * hd.x), rise = al * up, rr = uTr[k].z * (1.02 - .055 * rise); if (al > 0.) sc *= mix(1., smoothstep(rr - .03, rr + .03, pd) * .84 + .16, smoothstep(9., 4., rise)); }
          float near_ = smoothstep(.0, 1.2, distance(cameraPosition, vW)); vec3 col = mix(vec3(.0, .32, .75), vec3(.02, 1., .52), smoothstep(.25, .7, c2.x + .18 * sin(t * .21 + p.x * .12))); gl_FragColor = vec4(col * I * sc * gz * edge * near_ * .5, 1.); }` });
    const g = new THREE.CircleGeometry(RAD, 64); g.rotateX(-Math.PI / 2); const mesh = new THREE.Mesh(g, m); mesh.position.set(c.x, Y, c.z); mesh.renderOrder = 8; scene.add(mesh);
    lightUniforms.uSheet.value.set(Y, c.x, c.z, RAD); b.build(scene); w.build(scene);
    plaque(ctx, 265.5, -1, 'Undertow', 'Laser, haze', 'Four lasers sweep one flat sheet, just above your head. The haze does the rest.');
    ctx.tick.push((t) => { lightUniforms.uSheetCol.value.setRGB(.02, .9 + .2 * Math.sin(t * .4), .62); ls.forEach((l, i) => { l.intensity = 17 * (.7 + .5 * Math.sin(t * .6 + i * 1.3) * Math.sin(t * .37 + i)); }); });
  },
};
