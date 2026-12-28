// Ground: one mesh, blended by a baked field texture (path distance / height / pond / leaf litter).
import * as THREE from 'three';
import { WORLD, lit, LAYER, lightUniforms } from '../core/lights.js';
import { clamp, smooth, fbm, noise2, rng, V, GLSL_NOISE } from '../core/util.js';
const FW = 1000, FH = 2560; // 0.2 m texels
export const POND = { x: -45, z: -301, rx: 50, rz: 18.5, y: -.42 };
const pondD = (x, z) => { const a = Math.atan2((z - POND.z) / POND.rz, (x - POND.x) / POND.rx), k = 1 + .05 * Math.sin(a * 3 + 1) + .03 * Math.sin(a * 5); const r = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz) / k; return (r - 1) * POND.rz; };

export class World {
  constructor(path) {
    this.path = path; const F = this.F = new Float32Array(FW * FH * 4); this.colliders = [];
    for (let i = 0; i < F.length; i += 4) F[i] = 16;
    for (let i = 0; i <= path.n; i += 2) {
      const p = path.P[i], hw = path.width(i * path.step) / 2, R = 16, x0 = Math.floor((p.x - R - WORLD.x0) / .2), z0 = Math.floor((p.z - R - WORLD.z0) / .2);
      for (let b = z0; b < z0 + 160; b++) for (let a = x0; a < x0 + 160; a++) { if (a < 0 || b < 0 || a >= FW || b >= FH) continue; const dx = WORLD.x0 + (a + .5) * .2 - p.x, dz = WORLD.z0 + (b + .5) * .2 - p.z, d2 = dx * dx + dz * dz, k = (b * FW + a) * 4; if (d2 < (F[k] + hw) ** 2) F[k] = Math.sqrt(d2) - hw; }
    }
    for (let b = 0; b < FH; b++) for (let a = 0; a < FW; a++) {
      const x = WORLD.x0 + (a + .5) * .2, z = WORLD.z0 + (b + .5) * .2, k = (b * FW + a) * 4, d = F[k], pd = z < -262 ? pondD(x, z) : 40;
      let h = smooth(0, .7, d) * .035 + smooth(1, 13, d) * (fbm(x * .045, z * .045, 3) * 1.3 - .35 + .22);
      h = h * smooth(-324, -312, z) + .02; if (d <= .05) h = 0;
      if (pd < 3) h = h * smooth(0, 3, pd) + (pd < 1.2 ? -1.3 * smooth(1.2, -1.6, pd) : 0);
      F[k + 1] = h; F[k + 2] = pd; F[k + 3] = 0;
    }
  }
  _s(x, z, c) { const u = clamp((x - WORLD.x0) / .2 - .5, 0, FW - 1.01), v = clamp((z - WORLD.z0) / .2 - .5, 0, FH - 1.01), i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, k = (j * FW + i) * 4 + c, F = this.F; return (F[k] * (1 - f) + F[k + 4] * f) * (1 - g) + (F[k + FW * 4] * (1 - f) + F[k + FW * 4 + 4] * f) * g; }
  height(x, z) { return this._s(x, z, 1); }
  sdf(x, z) { return this._s(x, z, 0); }
  pond(x, z) { return pondD(x, z); }
  /** scatter leaf litter around a point (visual only) */
  litter(x, z, r, amt = 1) { const F = this.F; for (let b = Math.floor((z - r - WORLD.z0) / .2); b < (z + r - WORLD.z0) / .2; b++) for (let a = Math.floor((x - r - WORLD.x0) / .2); a < (x + r - WORLD.x0) / .2; a++) { if (a < 0 || b < 0 || a >= FW || b >= FH) continue; const d = Math.hypot(WORLD.x0 + a * .2 - x, WORLD.z0 + b * .2 - z) / r; if (d < 1) { const k = (b * FW + a) * 4 + 3; F[k] = Math.max(F[k], amt * (1 - d * d)); } } }

  build(scene, tex, mirrorPath, mirrorPond) {
    const h = new Uint16Array(this.F.length); for (let i = 0; i < h.length; i++) h[i] = THREE.DataUtils.toHalfFloat(this.F[i]);
    const ft = new THREE.DataTexture(h, FW, FH, THREE.RGBAFormat, THREE.HalfFloatType); ft.minFilter = ft.magFilter = THREE.LinearFilter; ft.needsUpdate = true; this.fieldTex = ft; this.fieldU = { uField: { value: ft } };
    const nx = 250, nz = 640, g = new THREE.PlaneGeometry(WORLD.w, WORLD.d, nx, nz); g.rotateX(-Math.PI / 2); g.translate(WORLD.x0 + WORLD.w / 2, 0, WORLD.z0 + WORLD.d / 2);
    const p = g.attributes.position; for (let i = 0; i < p.count; i++) p.setY(i, this.height(p.getX(i), p.getZ(i)) - (this.sdf(p.getX(i), p.getZ(i)) < .9 ? 0 : .0)); g.computeVertexNormals();
    const m = lit(new THREE.MeshStandardMaterial({ roughness: 1 }), (s) => {
      Object.assign(s.uniforms, this.fieldU, mirrorPath.uniforms, { tAD: { value: tex.asphalt_d }, tAN: { value: tex.asphalt_n }, tGD: { value: tex.grass_d }, tGN: { value: tex.grass_n }, tLD: { value: tex.leaves_d }, tLN: { value: tex.leaves_n } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvWP = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
        varying vec3 vWP; uniform sampler2D uField, tAD, tAN, tGD, tGN, tLD, tLN, tMirror; uniform mat4 uMirrorM; float gPath, gWet, gPud, gLeaf; vec3 gN; ${GLSL_NOISE}`)
        .replace('#include <map_fragment>', `
          vec2 w = vWP.xz; vec4 fl = texture2D(uField, (w - vec2(${WORLD.x0}., ${WORLD.z0}.)) / vec2(${WORLD.w}., ${WORLD.d}.));
          float e1 = vn(w * 5.) , e2 = vn(w * 23.); gPath = smoothstep(.04, -.05, fl.r + (e1 - .5) * .07 + (e2 - .5) * .05);
          vec3 ad = texture2D(tAD, w * .42).rgb, gd = mix(texture2D(tGD, w * .5).rgb, texture2D(tGD, w.yx * .173 + .3).rgb, .35), ld = texture2D(tLD, w * .45).rgb;
          gPud = smoothstep(.5, .66, fbm(w * .55 + 3.) + (vn(w * 2.3) - .5) * .12) ; gWet = .5 + .5 * smoothstep(.25, .6, fbm(w * .21));
          gLeaf = smoothstep(.45, .62, fl.a * .75 + (fbm(w * 1.4) - .45) * .8) ; float mac = .55 + .9 * fbm(w * .13);
          vec3 gr = gd * vec3(1.05, 1.2, .8) * mac; gr = mix(gr, vec3(.05, .035, .022) * (.6 + e1), smoothstep(.62, .75, fbm(w * .7 + 9.)) * .3); gr = mix(gr, ld * .75, gLeaf);
          gr *= mix(.35, 1., smoothstep(-1.2, .3, fl.b)); // mud at the pond edge
          vec3 ap = ad * mix(1., .6, gWet) * mix(1., .55, gPud); ap = mix(ap, ld * .5, smoothstep(.7, .78, vn(w * 9.) * .55 + smoothstep(-.7, .0, fl.r) * .4) * .8);
          diffuseColor.rgb = mix(gr, ap, gPath);
          vec3 na = texture2D(tAN, w * .42).xyz * 2. - 1.; na.xy *= mix(.9, .06, gPud); vec3 ng = mix(texture2D(tGN, w * .5).xyz, texture2D(tLN, w * .45).xyz, gLeaf) * 2. - 1.; ng.xy *= 1.1; gN = normalize(mix(ng, na, gPath));`)
        .replace('#include <roughnessmap_fragment>', `float roughnessFactor = mix(.92, mix(mix(.62, .4, gWet), .07, gPud), gPath);`)
        .replace('#include <normal_fragment_maps>', `vec3 wn = normalize(vec3(gN.x, 0., -gN.y) + normalize((vec4(normal, 0.) * viewMatrix).xyz) * gN.z); normal = normalize((viewMatrix * vec4(wn, 0.)).xyz);`)
        .replace('#include <opaque_fragment>', `
          if (gPath > .01) { vec3 vd = normalize(cameraPosition - vWP); float fr = .025 + .975 * pow(1. - clamp(dot(vd, mix(vec3(0,1,0), wn, .35)), 0., 1.), 5.);
            float rgh = mix(mix(.55, .34, gWet), .03, gPud); float dist = distance(cameraPosition, vWP); vec3 R = vec3(0.); float W = 0.;
            float jt = h21(gl_FragCoord.xy); 
            for (int i = 0; i < 7; i++) { float f = (float(i) + jt) / 7. - .5; vec3 off = vec3(wn.x * .9, 0., wn.z * .9) * rgh * 1.3 + vec3(f * .1 * rgh, f * rgh * 1.7, 0.);
              vec4 q = uMirrorM * vec4(vWP.x + off.x * min(dist * .3, 2.), 0., vWP.z + off.z * min(dist * .3, 2.), 1.); vec2 uv = q.xy / q.w + vec2(off.x * .03, f * rgh * .42); float k = 1. - abs(f) * 1.5; R += min(textureLod(tMirror, uv, rgh * 6.5).rgb, vec3(60.)) * k; W += k; }
            outgoingLight += R / W * fr * mix(mix(.38, .8, gWet), 1., gPud) * gPath * 1.25; }
          #include <opaque_fragment>`);
    }, 'ground');
    const mesh = new THREE.Mesh(g, m); mesh.layers.set(LAYER.DETAIL); mesh.layers.enable(LAYER.SHADOW); mesh.renderOrder = 2; mesh.matrixAutoUpdate = false; scene.add(mesh);

    // pond
    const wm = new THREE.ShaderMaterial({ uniforms: { ...mirrorPond.uniforms, uTime: lightUniforms.uTime, ...this.fieldU }, vertexShader: 'varying vec3 vW; void main(){ vW = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vW; uniform sampler2D tMirror; uniform mat4 uMirrorM; uniform float uTime; ${GLSL_NOISE}
        float hgt(vec2 p){ return vn(p * .9 + vec2(uTime * .22, uTime * .1)) * .5 + vn(p * 2.3 - vec2(uTime * .31, -uTime * .2)) * .27 + vn(p * 6.1 + uTime * .5) * .09; }
        void main(){ vec2 e = vec2(.05, 0.); float h = hgt(vW.xz); vec2 g = vec2(hgt(vW.xz + e.xy) - h, hgt(vW.xz + e.yx) - h) / e.x; float d = distance(cameraPosition, vW);
          float amp = .035 * (.35 + .9 * smoothstep(.35, .65, vn(vW.xz * .06 + uTime * .01))); vec3 n = normalize(vec3(-g.x * amp, 1., -g.y * amp)); vec3 v = normalize(cameraPosition - vW);
          float fr = .02 + .98 * pow(1. - max(dot(v, n), 0.), 5.); vec3 R = vec3(0.); vec4 q = uMirrorM * vec4(vW, 1.); vec2 uv = q.xy / q.w;
          for (int i = 0; i < 5; i++) { float f = float(i) / 4. - .5; R += textureLod(tMirror, uv + vec2(n.x * .55, n.z * 1.1 + f * .02 * amp * 20.), 1.2).rgb; }
          gl_FragColor = vec4(R / 5. * min(1., fr * 1.5 + .06) + vec3(.0012, .0018, .0018), 1.); }` });
    const wg = new THREE.PlaneGeometry(POND.rx * 2.3, POND.rz * 2.4); wg.rotateX(-Math.PI / 2); wg.translate(POND.x, POND.y, POND.z); const wmesh = new THREE.Mesh(wg, wm); wmesh.layers.set(LAYER.DETAIL); scene.add(wmesh); this.pondMesh = wmesh;
  }

  buildGrass(scene) {
    const N = 150000, T = 15, R = rng(4), a = new Float32Array(N * 4); for (let i = 0; i < N; i++) { a[i * 4] = R() * T; a[i * 4 + 1] = R() * T; a[i * 4 + 2] = R(); a[i * 4 + 3] = R(); }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -.7, .5, 0, .7, .5, 0, 0, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 2, 1, 3, 2, 3, 4]); g.setAttribute('aG', new THREE.InstancedBufferAttribute(a, 4)); g.instanceCount = N;
    this.grassU = { uCamP: { value: V(0, 0, 0) } };
    const m = lit(new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: .55, color: 0xffffff, defines: { STANDARD: '', TRANSLUCENT: '.8' } }), (s) => {
      Object.assign(s.uniforms, this.fieldU, this.grassU);
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec4 aG; uniform vec3 uCamP; uniform sampler2D uField; uniform float uTime; varying vec3 vGc; ${GLSL_NOISE}`)
        .replace('#include <beginnormal_vertex>', `float an = aG.z * 6.283; vec3 objectNormal = normalize(vec3(cos(an) * .25, 1., sin(an) * .25));`)
        .replace('#include <begin_vertex>', `
          vec2 gp = aG.xy + ${T}. * floor((uCamP.xz - aG.xy) / ${T}. + .5); vec4 fl = texture2D(uField, (gp - vec2(${WORLD.x0}., ${WORLD.z0}.)) / vec2(${WORLD.w}., ${WORLD.d}.));
          float edge = smoothstep(${(T / 2 - .2).toFixed(2)}, ${(T / 2 - 3).toFixed(2)}, distance(gp, uCamP.xz)); float pt = vn(gp * .7 + 9.), H = (.04 + .06 * aG.w * aG.w) * (.6 + .9 * vn(gp * 1.3)) * edge * smoothstep(.02, .22, fl.r + (vn(gp * 5.) - .5) * .25) * smoothstep(.6, 2., fl.b) * (1. - .75 * smoothstep(.35, .7, fl.a));
          H *= 1. - .6 * smoothstep(.62, .75, pt); float b = position.y; vec2 dr = vec2(cos(an), sin(an)), le = vec2(cos(aG.w * 40.), sin(aG.w * 40.)); float wd = .0022 + .0016 * aG.w; wd = max(wd, distance(gp, uCamP.xz) * .00045);
          vec3 transformed = vec3(gp.x, fl.g - .004, gp.y) + vec3(-dr.y, 0., dr.x) * position.x * wd * step(.001, H); transformed.y += b * H; transformed.xz += le * b * b * H * (.5 + .8 * aG.z); vGc = mix(vec3(.07, .11, .03), mix(vec3(.17, .27, .075), vec3(.36, .33, .14), step(.86, fract(aG.w * 17.))), b);`)
        .replace('#include <project_vertex>', 'vec4 mvPosition = viewMatrix * vec4(transformed, 1.); gl_Position = projectionMatrix * mvPosition;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vGc;').replace('#include <color_fragment>', 'diffuseColor.rgb = vGc;').replace('#include <normal_fragment_begin>', 'vec3 normal = normalize(vNormal); vec3 nonPerturbedNormal = normal;');
    }, 'grass');
    const mesh = new THREE.Mesh(g, m); mesh.frustumCulled = false; mesh.layers.set(LAYER.DETAIL); scene.add(mesh);
  }
}
