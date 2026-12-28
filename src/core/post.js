// HDR pipeline: MSAA scene -> volumetric haze grid -> bloom pyramid -> filmic grade.
import * as THREE from 'three';
import { LIGHT_GLSL, lightUniforms, VOLSLOTS } from './lights.js';

const VS = `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0., 1.); }`;
const mk = (fs, uniforms) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: fs, uniforms, depthTest: false, depthWrite: false });

export class Post {
  constructor(renderer, lights) {
    this.r = renderer; this.lights = lights;
    this.scene = new THREE.Scene(); this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this.quad.frustumCulled = false; this.scene.add(this.quad);
    const hf = { type: THREE.HalfFloatType, depthBuffer: false };
    this.main = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
    this.main.depthTexture = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.vol = [0, 1].map(() => new THREE.WebGLRenderTarget(4, 4, hf)); this.volRow = new THREE.WebGLRenderTarget(4, 4, hf); this.volSum = new THREE.WebGLRenderTarget(4, 4, hf); this.fresh = true;
    this.N = 7; this.down = []; this.up = [];
    for (let i = 0; i < this.N; i++) { this.down.push(new THREE.WebGLRenderTarget(4, 4, hf)); this.up.push(new THREE.WebGLRenderTarget(4, 4, hf)); }

    // small tiling 3D noise for drifting mist
    const n = 32, nd = new Uint8Array(n ** 3); let seed = 7;
    for (let i = 0; i < nd.length; i++) { seed = (seed * 1103515245 + 12345) & 0x7fffffff; nd[i] = (seed >> 16) & 255; }
    const nt = new THREE.Data3DTexture(nd, n, n, n); nt.format = THREE.RedFormat; nt.minFilter = nt.magFilter = THREE.LinearFilter;
    nt.wrapS = nt.wrapT = nt.wrapR = THREE.RepeatWrapping; nt.unpackAlignment = 1; nt.needsUpdate = true; this.noise3 = nt;

    // Haze lives in a grid that fans out from the eye (FX x FY x 64 cells, laid out as an 8x8 atlas). Every cell gathers light once,
    // is averaged with where it was in earlier frames, and is then summed front to back. No per-pixel noise anywhere, so nothing to shimmer.
    const GRID = /* glsl */`
      uniform vec2 uSz; const float ZN = 64., ZT = 95., ZP = 1.6;
      float zDist(float u){ return ZT * pow(max(u, 0.), ZP); } float zCoord(float d){ return pow(clamp(d / ZT, 0., 1.), 1. / ZP); }
      vec2 cellUv(vec2 uv, float k){ vec2 q = clamp(uv * uSz, vec2(.5), uSz - .5); return (vec2(mod(k, 8.), floor(k / 8.)) * uSz + q) / (uSz * 8.); }`;
    this.uSz = { value: new THREE.Vector2(4, 4) };
    this.mVol = mk(/* glsl */`
      precision highp float; precision highp int; precision highp usampler2D; precision highp sampler2DShadow; precision highp sampler2DArray; precision highp sampler3D;
      uniform sampler2D tHist; uniform mat4 uInv, uPrev; uniform vec3 uCam, uCamPrev, uJit; uniform float uMix; uniform highp usampler2D uVolTex; uniform sampler3D uNoise;
      ${LIGHT_GLSL} ${GRID}
      vec3 ray(vec2 uv){ vec4 h = uInv * vec4(uv * 2. - 1., 1., 1.); return normalize(h.xyz / h.w - uCam); }
      void main(){
        vec2 tile = floor(gl_FragCoord.xy / uSz); float k = tile.y * 8. + tile.x; vec2 uv = (gl_FragCoord.xy - tile * uSz) / uSz;
        // where was this bit of air last frame?
        vec3 w = uCam + ray(uv) * zDist((k + .5) / ZN), d = w - uCamPrev; vec4 c0 = uPrev * vec4(w, 1.); vec2 pu = c0.xy / c0.w * .5 + .5;
        bool ok = uMix < 1. && c0.w > 0. && pu.x > 0. && pu.y > 0. && pu.x < 1. && pu.y < 1.; vec3 old = vec3(0.);
        if (ok) { float z = clamp(zCoord(length(d)) * ZN - .5, 0., ZN - 1.), z0 = floor(z); old = mix(texture2D(tHist, cellUv(pu, z0)).rgb, texture2D(tHist, cellUv(pu, min(z0 + 1., ZN - 1.))).rgb, z - z0); }
        vec3 j = ok ? uJit : vec3(0.); vec3 rd = ray(uv + j.xy / uSz), p = uCam + rd * zDist((k + .5 + j.z) / ZN), s = vec3(0.);
        ivec2 c = gridCell(p);
        if (gridInside(c) && p.y < 34. && p.y > -1.) {
          int n = int(texelFetch(uVolTex, ivec2(c.x * ${VOLSLOTS + 1}, c.y), 0).r);
          if (n > 0) {
            float m = texture(uNoise, p * .035 + vec3(uTime * .008, 0., uTime * .012)).r * .65 + texture(uNoise, p * .11 - vec3(uTime * .02, uTime * .006, 0.)).r * .45;
            float dens = (.35 + 1.3 * m) * exp(-max(p.y, 0.) * .035); vec3 L;
            for (int i = 0; i < n; i++) { int li = int(texelFetch(uVolTex, ivec2(c.x * ${VOLSLOTS + 1} + 1 + i, c.y), 0).r); vec3 cl = evalLight(li, p, true, L); s += min(cl, vec3(400.)) * dens * (.55 + .8 * pow(max(dot(L, rd), 0.), 4.)); }
          }
        }
        gl_FragColor = vec4(mix(old, s, ok ? uMix : 1.), 1.);
      }`, { ...lightUniforms, uSz: this.uSz, tHist: { value: null }, uInv: { value: new THREE.Matrix4() }, uPrev: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() }, uCamPrev: { value: new THREE.Vector3() }, uJit: { value: new THREE.Vector3() }, uMix: { value: 1 }, uNoise: { value: nt } });
    // running total front to back in two cheap steps: along each row of the atlas, then add the rows before it
    const SUM = (body) => mk(`precision highp float; uniform sampler2D t; ${GRID} void main(){ ivec2 sz = ivec2(uSz), f = ivec2(gl_FragCoord.xy), tile = f / sz, q = f - tile * sz; vec3 s = vec3(0.); ${body} gl_FragColor = vec4(s, 1.); }`, { t: { value: null }, uSz: this.uSz });
    this.mSum = SUM('for (int i = 0; i <= tile.x; i++) { float k = float(tile.y * 8 + i); s += texelFetch(t, ivec2(i, tile.y) * sz + q, 0).rgb * (zDist((k + 1.) / ZN) - zDist(k / ZN)); }');
    this.mSum2 = SUM('s = texelFetch(t, f, 0).rgb; for (int i = 0; i < tile.y; i++) s += texelFetch(t, ivec2(7, i) * sz + q, 0).rgb;');

    this.mComb = mk(`precision highp float; varying vec2 vUv; uniform sampler2D t, tVol, tDepth; uniform mat4 uInv; uniform vec3 uCam, uHaze; uniform float uDens; uniform vec4 uNear[28]; uniform vec3 uNearCol[28]; ${GRID}
      vec3 cell(vec2 uv, float k){ // smooth (cubic) lookup, so the coarse grid never shows
        vec2 p = uv * uSz - .5, i = floor(p), f = p - i, f2 = f * f, f3 = f2 * f; vec2 w0 = (1. - 3. * f + 3. * f2 - f3) / 6., w1 = (4. - 6. * f2 + 3. * f3) / 6., w3 = f3 / 6., w2 = 1. - w0 - w1 - w3, a = w0 + w1, b = w2 + w3;
        vec2 u0 = (i - .5 + w1 / a) / uSz, u1 = (i + 1.5 + w3 / b) / uSz; return a.y * (a.x * texture2D(tVol, cellUv(vec2(u0.x, u0.y), k)).rgb + b.x * texture2D(tVol, cellUv(vec2(u1.x, u0.y), k)).rgb) + b.y * (a.x * texture2D(tVol, cellUv(vec2(u0.x, u1.y), k)).rgb + b.x * texture2D(tVol, cellUv(vec2(u1.x, u1.y), k)).rgb); }
      void main(){
      vec3 c = min(texture2D(t, vUv).rgb, vec3(900.)); if (!(c.r + c.g + c.b >= 0.)) c = vec3(0.);
      float z = texture2D(tDepth, vUv).r; vec4 h = uInv * vec4(vUv * 2. - 1., z * 2. - 1., 1.); vec3 rd = h.xyz / h.w - uCam; float D = length(rd), T = min(D, ZT); rd /= D;
      vec3 sum = vec3(0.); // glow round point lights: exact in-scatter through even haze
      for (int i = 0; i < 28; i++) { if (uNearCol[i].x + uNearCol[i].y + uNearCol[i].z <= 0.) continue; vec3 q = uNear[i].xyz - uCam; float b = dot(q, rd), hh = sqrt(max(dot(q, q) - b * b, 0.) + .5); sum += uNearCol[i] * (atan((T - b) / hh) - atan(-b / hh)) / hh * .0085; }
      float x = zCoord(T) * ZN - 1.; vec3 v = x < 0. ? cell(vUv, 0.) * (x + 1.) : mix(cell(vUv, floor(x)), cell(vUv, min(floor(x) + 1., ZN - 1.)), fract(x));
      if (z < 1.) c = mix(c, uHaze, 1. - exp(-D * .0055));
      gl_FragColor = vec4(c + (sum + v * .055) * uDens, 1.); }`, { t: { value: null }, tVol: { value: null }, tDepth: { value: null }, uSz: this.uSz, uInv: this.mVol.uniforms.uInv, uCam: this.mVol.uniforms.uCam, uHaze: { value: new THREE.Color(.0065, .006, .0075) }, uDens: { value: .2 }, uNear: { value: lights.near }, uNearCol: { value: lights.nearCol } });
    this.hdr = new THREE.WebGLRenderTarget(4, 4, hf);

    this.mDown = mk(`varying vec2 vUv; uniform sampler2D t; uniform vec2 uTx; uniform float uFirst; vec3 S(float x, float y){ vec3 c = texture2D(t, vUv + vec2(x, y) * uTx).rgb; return c; }
      float kw(vec3 c){ return uFirst > .5 ? 1. / (1. + .08 * max(c.r, max(c.g, c.b))) : 1.; }
      void main(){ vec3 a=S(-2.,2.),b=S(0.,2.),c=S(2.,2.),d=S(-2.,0.),e=S(0.,0.),f=S(2.,0.),g=S(-2.,-2.),h=S(0.,-2.),i=S(2.,-2.),j=S(-1.,1.),k=S(1.,1.),l=S(-1.,-1.),m=S(1.,-1.);
        vec3 B0=(j+k+l+m)*.25,B1=(a+b+d+e)*.25,B2=(b+c+e+f)*.25,B3=(d+e+g+h)*.25,B4=(e+f+h+i)*.25;
        float w0=.5*kw(B0),w1=.125*kw(B1),w2=.125*kw(B2),w3=.125*kw(B3),w4=.125*kw(B4);
        gl_FragColor = vec4((B0*w0+B1*w1+B2*w2+B3*w3+B4*w4)/(w0+w1+w2+w3+w4), 1.); }`, { t: { value: null }, uTx: { value: new THREE.Vector2() }, uFirst: { value: 0 } });
    this.mUp = mk(`varying vec2 vUv; uniform sampler2D t, tB; uniform vec2 uTx; uniform float uK; void main(){ vec3 s = vec3(0.);
      for (int y=-1;y<=1;y++) for (int x=-1;x<=1;x++) s += texture2D(t, vUv + vec2(x,y)*uTx).rgb * float((2-abs(x))*(2-abs(y)));
      gl_FragColor = vec4(mix(texture2D(tB, vUv).rgb, s/16., uK), 1.); }`, { t: { value: null }, tB: { value: null }, uTx: { value: new THREE.Vector2() }, uK: { value: .62 } });

    this.mOut = mk(`varying vec2 vUv; uniform sampler2D t, tB; uniform float uExp, uT, uFade, uAsp;
      float h12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      vec3 aces(vec3 c){ c = mat3(.59719,.076,.0284,.35458,.90834,.13383,.04823,.01566,.83777) * c;
        vec3 a = c*(c+.0245786)-.000090537, b = c*(.983729*c+.4329510)+.238081; c = a/b;
        return clamp(mat3(1.60475,-.10208,-.00327,-.53108,1.10813,-.07276,-.07367,-.00605,1.07602) * c, 0., 1.); }
      void main(){
        vec3 c = mix(texture2D(t, vUv).rgb, texture2D(tB, vUv).rgb, .15);
        vec2 q = (vUv - .5) * vec2(uAsp, 1.); c *= 1. - .22 * smoothstep(.35, 1.1, length(q));
        c = aces(c * uExp);
        c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1. / 2.4)) - .055, step(.0031308, c));
        c += (h12(gl_FragCoord.xy + fract(uT) * 311.) - .5) * (.012 - .006 * dot(c, vec3(.33)));
        gl_FragColor = vec4(c * uFade, 1.); }`, { t: { value: null }, tB: { value: null }, uExp: { value: 1 }, uT: { value: 0 }, uFade: { value: 1 }, uAsp: { value: 1.6 } });
    this.frame = 0;
  }
  setSize(w, h) {
    this.w = w; this.h = h; this.main.setSize(w, h); this.hdr.setSize(w, h);
    const hw = Math.ceil(w / 2), hh = Math.ceil(h / 2), vw = 192, vh = Math.round(192 * h / w); if (this.uSz.value.x !== vw || this.uSz.value.y !== vh) { this.uSz.value.set(vw, vh); for (const v of [...this.vol, this.volRow, this.volSum]) v.setSize(vw * 8, vh * 8); this.fresh = true; }
    let a = hw, b = hh; for (let i = 0; i < this.N; i++) { this.down[i].setSize(a, b); this.up[i].setSize(a, b); a = Math.max(2, a >> 1); b = Math.max(2, b >> 1); }
    this.mOut.uniforms.uAsp.value = w / h;
  }
  pass(m, rt) { this.quad.material = m; this.r.setRenderTarget(rt); this.r.render(this.scene, this.cam); }
  render(scene, camera, t) {
    const u = this.mVol.uniforms, D = this.main.depthTexture; this.frame++;
    this.r.setRenderTarget(this.main); this.r.clear(); this.r.render(scene, camera);
    const halt = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r - .5; }, j = this.frame % 8 + 1;
    u.uCamPrev.value.copy(u.uCam.value); u.uCam.value.setFromMatrixPosition(camera.matrixWorld); u.uPrev.value.copy(this.vp || new THREE.Matrix4()); this.vp = (this.vp || new THREE.Matrix4()).multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); u.uInv.value.copy(this.vp).invert();
    u.uMix.value = this.fresh || u.uCam.value.distanceTo(u.uCamPrev.value) > 2 ? 1 : .045; this.fresh = false; u.uJit.value.set(halt(j, 2), halt(j, 3), halt(j, 5));
    this.vol.reverse(); u.tHist.value = this.vol[1].texture; this.pass(this.mVol, this.vol[0]); this.mSum.uniforms.t.value = this.vol[0].texture; this.pass(this.mSum, this.volRow); this.mSum2.uniforms.t.value = this.volRow.texture; this.pass(this.mSum2, this.volSum);
    const c = this.mComb.uniforms; c.t.value = this.main.texture; c.tVol.value = this.volSum.texture; c.tDepth.value = D; this.pass(this.mComb, this.hdr);
    const d = this.mDown.uniforms; let src = this.hdr;
    for (let i = 0; i < this.N; i++) { d.t.value = src.texture; d.uTx.value.set(1 / src.width, 1 / src.height); d.uFirst.value = i === 0 ? 1 : 0; this.pass(this.mDown, this.down[i]); src = this.down[i]; }
    const p = this.mUp.uniforms; src = this.down[this.N - 1];
    for (let i = this.N - 2; i >= 0; i--) { p.t.value = src.texture; p.tB.value = this.down[i].texture; p.uTx.value.set(1 / src.width, 1 / src.height); this.pass(this.mUp, this.up[i]); src = this.up[i]; }
    const o = this.mOut.uniforms; o.t.value = this.hdr.texture; o.tB.value = this.up[0].texture; o.uT.value = t; this.pass(this.mOut, null);
  }
}
