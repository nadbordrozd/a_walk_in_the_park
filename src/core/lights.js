// Clustered lighting: hundreds of lights stored in a data texture, binned into a 2D
// world grid. Static spot lights get a baked slot in a shadow atlas (scene never moves).
import * as THREE from 'three';

export const WORLD = { x0: -136, z0: -400, w: 200, d: 512, cell: 4 };
const GX = WORLD.w / WORLD.cell, GZ = WORLD.d / WORLD.cell;
const MAXL = 512, SURF = 15, VOL = 8, TEX = 8;
const ATLAS = 4096, TILES = 8;
export const LAYER = { MAIN: 0, SHADOW: 1, DETAIL: 2 }; // DETAIL: main view only, not in mirrors

export const lightUniforms = {
  uLightTex: { value: null }, uGridTex: { value: null }, uVolTex: { value: null },
  uShadowAtlas: { value: null }, uGobos: { value: null },
  uTime: { value: 0 }, uPx: { value: 1000 },
  uSheet: { value: new THREE.Vector4(0, 0, 0, 0) }, // laser plane: y, x, z, radius
  uSheetCol: { value: new THREE.Color(0, 0, 0) },
};

export const LIGHT_GLSL = /* glsl */`
#ifndef CLUSTER_LIGHTS
#define CLUSTER_LIGHTS
uniform highp sampler2D uLightTex;
uniform highp usampler2D uGridTex;
uniform highp sampler2DShadow uShadowAtlas;
uniform highp sampler2DArray uGobos;
uniform float uTime;
uniform vec4 uSheet; uniform vec3 uSheetCol;
ivec2 gridCell(vec3 wp){ return ivec2(floor((wp.xz - vec2(${WORLD.x0}., ${WORLD.z0}.)) / ${WORLD.cell}.)); }
bool gridInside(ivec2 c){ return c.x >= 0 && c.y >= 0 && c.x < ${GX} && c.y < ${GZ}; }
float shadowTap(float slot, vec3 p){
  vec2 t = vec2(mod(slot, ${TILES}.), floor(slot / ${TILES}.));
  vec2 uv = clamp(p.xy, .004, .996);
  return texture(uShadowAtlas, vec3((t + uv) / ${TILES}., p.z));
}
// returns light colour arriving at wp; toL is normalised direction to light
vec3 evalLight(int i, vec3 wp, bool soft, out vec3 toL){
  vec4 a = texelFetch(uLightTex, ivec2(0, i), 0);
  vec3 d = a.xyz - wp; float d2 = dot(d, d); toL = d * inversesqrt(max(d2, 1e-6));
  float r2 = a.w * a.w;
  if (d2 > r2) return vec3(0.);
  vec4 b = texelFetch(uLightTex, ivec2(1, i), 0);
  float w = d2 / r2; w = 1. - w * w;
  vec3 col = b.rgb * (w * w / (d2 + .06));
  if (b.w > .5) {
    vec4 c = texelFetch(uLightTex, ivec2(2, i), 0);
    vec4 e = texelFetch(uLightTex, ivec2(3, i), 0);
    if (soft) col *= b.w - 1.; float ca = dot(-toL, c.xyz);
    if (ca < c.w) return vec3(0.);
    col *= smoothstep(c.w, e.x, ca);
    if (e.y > -.5 || e.w > -.5) {
      mat4 m = mat4(texelFetch(uLightTex, ivec2(4, i), 0), texelFetch(uLightTex, ivec2(5, i), 0),
                    texelFetch(uLightTex, ivec2(6, i), 0), texelFetch(uLightTex, ivec2(7, i), 0));
      vec4 p = m * vec4(wp + toL * min(.2, .03 + .012 * sqrt(d2)), 1.); p.xyz /= p.w;
      if (e.y > -.5) {
        float an = e.z, cs = cos(an), sn = sin(an);
        vec2 g = mat2(cs, sn, -sn, cs) * (p.xy - .5) + .5;
        col *= textureLod(uGobos, vec3(g, e.y), soft ? 2. : 0.).r;
      }
      if (e.w > -.5) {
        float s = 0.; const float k = .0022;
        if (soft) s = shadowTap(e.w, p.xyz);
        else s = .25 * (shadowTap(e.w, p.xyz + vec3(k, k*.4, 0.)) + shadowTap(e.w, p.xyz + vec3(-k, -k*.4, 0.))
          + shadowTap(e.w, p.xyz + vec3(-k*.4, k, 0.)) + shadowTap(e.w, p.xyz + vec3(k*.4, -k, 0.)));
        col *= s;
      }
    }
  }
  return col;
}
#endif
`;

const LIT_LOOP = /* glsl */`
#include <lights_fragment_begin>
{
  vec3 wp_ = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition;
  ivec2 gc_ = gridCell(wp_);
  if (gridInside(gc_)) {
    int n_ = int(texelFetch(uGridTex, ivec2(gc_.x * ${SURF + 1}, gc_.y), 0).r);
    IncidentLight cl_; cl_.visible = true;
    for (int k_ = 0; k_ < n_; k_++) {
      int li_ = int(texelFetch(uGridTex, ivec2(gc_.x * ${SURF + 1} + 1 + k_, gc_.y), 0).r);
      vec3 L_; vec3 c_ = evalLight(li_, wp_, false, L_);
      if (c_.r + c_.g + c_.b < .0004) continue;
      cl_.color = c_; cl_.direction = mat3(viewMatrix) * L_;
      RE_Direct(cl_, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
      #ifdef TRANSLUCENT
        reflectedLight.directDiffuse += c_ * material.diffuseColor * (.3183 * float(TRANSLUCENT)) * max(0., -dot(geometryNormal, cl_.direction));
      #endif
    }
  }
  // the thin bright line where the laser sheet hits something solid
  float sh_ = uSheet.w - distance(wp_.xz, uSheet.yz);
  if (sh_ > 0.) {
    float w_ = max(.011, fwidth(wp_.y) * 1.1);
    totalEmissiveRadiance += uSheetCol * smoothstep(0., 6., sh_) * exp(-pow((wp_.y - uSheet.x) / w_, 2.)) * sqrt(.011 / w_) * 26. * (diffuseColor.rgb + .2);
  }
}
`;

/** Make a standard/lambert material receive the clustered lights. hook(shader) may patch further. */
export function lit(mat, hook, key = '') {
  mat.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, lightUniforms);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\n' + LIGHT_GLSL)
      .replace('#include <lights_fragment_begin>', LIT_LOOP)
      .replace('#include <opaque_fragment>', 'if (!(outgoingLight.r + outgoingLight.g + outgoingLight.b >= 0.)) outgoingLight = vec3(0.);\n#include <opaque_fragment>');
    if (hook) hook(s);
  };
  const k = 'lit' + key + JSON.stringify(mat.defines || {});
  mat.customProgramCacheKey = () => k;
  return mat;
}

class Light {
  constructor(o) {
    this.type = o.type || 'point';
    this.pos = new THREE.Vector3().copy(o.pos);
    this.color = new THREE.Color(1, 1, 1); if (o.color) this.color.set(o.color);
    this.intensity = o.intensity ?? 1;
    this.range = o.range ?? 10;
    this.angle = (o.angle ?? 25) * Math.PI / 180;
    this.inner = o.inner ?? 0.55;
    this.dir = new THREE.Vector3(0, -1, 0);
    if (o.target) this.dir.copy(o.target).sub(this.pos).normalize();
    this.gobo = o.gobo ?? -1; this.goboRot = 0; this.goboSpin = o.goboSpin ?? 0;
    this.shadow = !!o.shadow; this.slot = -1;
    this.vol = o.vol ?? (this.type === 'spot' ? 1 : 0);
    this.halo = o.halo ?? 1;
    this.matrix = new THREE.Matrix4(); this.dirty = true; this.idx = -1;
  }
  aim(t) { this.dir.copy(t).sub(this.pos).normalize(); this.dirty = true; }
}

export class LightSystem {
  constructor() {
    this.lights = [];
    this.data = new Float32Array(MAXL * TEX * 4);
    this.tex = new THREE.DataTexture(this.data, TEX, MAXL, THREE.RGBAFormat, THREE.FloatType);
    this.tex.needsUpdate = true;
    const mk = (n) => {
      const arr = new Uint16Array(GX * (n + 1) * GZ);
      const t = new THREE.DataTexture(arr, GX * (n + 1), GZ, THREE.RedIntegerFormat, THREE.UnsignedShortType);
      t.internalFormat = 'R16UI'; t.unpackAlignment = 1; t.needsUpdate = true;
      return [arr, t];
    };
    [this.grid, this.gridTex] = mk(SURF); [this.vgrid, this.volTex] = mk(VOL);
    this.w = new Float32Array(GX * GZ * SURF); this.vw = new Float32Array(GX * GZ * VOL);
    this.atlas = new THREE.WebGLRenderTarget(ATLAS, ATLAS, { depthBuffer: true });
    const dt = new THREE.DepthTexture(ATLAS, ATLAS, THREE.UnsignedIntType);
    dt.compareFunction = THREE.LessEqualCompare; dt.minFilter = dt.magFilter = THREE.LinearFilter;
    this.atlas.depthTexture = dt;
    this.slots = 0; this.cam = new THREE.PerspectiveCamera();
    lightUniforms.uLightTex.value = this.tex; lightUniforms.uGridTex.value = this.gridTex;
    lightUniforms.uVolTex.value = this.volTex; lightUniforms.uShadowAtlas.value = dt;
    this.near = Array.from({ length: 28 }, () => new THREE.Vector4(0, -99, 0, 0));
    this.nearCol = Array.from({ length: 28 }, () => new THREE.Vector3());
  }
  add(o) {
    const l = new Light(o); this.lights.push(l);
    if (l.shadow && this.slots < TILES * TILES) l.slot = this.slots++; 
    if (this.lights.length > MAXL) console.warn('light overflow');
    return l;
  }
  _matrix(l) {
    const c = this.cam; c.fov = Math.min(150, l.angle * 2 * 180 / Math.PI + 1); c.aspect = 1; c.near = .25; c.far = l.range;
    c.position.copy(l.pos); c.up.set(0, 1, 0); if (Math.abs(l.dir.y) > .97) c.up.set(0, 0, 1);
    c.lookAt(l.pos.x + l.dir.x, l.pos.y + l.dir.y, l.pos.z + l.dir.z); c.updateProjectionMatrix(); c.updateMatrixWorld();
    l.matrix.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1)
      .multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
    l.dirty = false;
  }
  bakeShadows(renderer, scene) {
    const mat = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide, colorWrite: false });
    const prev = scene.overrideMaterial, bg = scene.background; scene.overrideMaterial = mat; scene.background = null;
    const T = ATLAS / TILES, auto = renderer.autoClear; renderer.autoClear = false;
    renderer.setRenderTarget(this.atlas); renderer.clear();
    for (const l of this.lights) if (l.slot >= 0) {
      this._matrix(l); this.cam.layers.set(LAYER.SHADOW);
      this.atlas.viewport.set((l.slot % TILES) * T, Math.floor(l.slot / TILES) * T, T, T);
      this.atlas.scissor.copy(this.atlas.viewport); this.atlas.scissorTest = true;
      renderer.setRenderTarget(this.atlas); renderer.render(scene, this.cam);
    }
    renderer.setRenderTarget(null); renderer.autoClear = auto;
    scene.overrideMaterial = prev; scene.background = bg;
  }
  update(t, camPos) {
    const D = this.data, C = WORLD.cell; this.grid.fill(0); this.vgrid.fill(0);
    const put = (arr, wts, n, gx, gz, i, w) => {
      const base = (gz * GX + gx) * (n + 1), wb = (gz * GX + gx) * n, c = arr[base];
      if (c < n) { arr[base + 1 + c] = i; wts[wb + c] = w; arr[base] = c + 1; return; }
      let m = 0; for (let k = 1; k < n; k++) if (wts[wb + k] < wts[wb + m]) m = k;
      if (wts[wb + m] < w) { arr[base + 1 + m] = i; wts[wb + m] = w; }
    };
    const cand = [];
    for (let i = 0; i < this.lights.length; i++) {
      const l = this.lights[i], o = i * TEX * 4, k = l.intensity, spot = l.type === 'spot';
      const r = l.color.r * k, g = l.color.g * k, b = l.color.b * k, lum = r * .4 + g * .5 + b * .3;
      D[o] = l.pos.x; D[o + 1] = l.pos.y; D[o + 2] = l.pos.z; D[o + 3] = l.range;
      D[o + 4] = r; D[o + 5] = g; D[o + 6] = b; D[o + 7] = spot ? 1 : 0;
      if (lum < 1e-4) continue;
      if (spot) {
        if (l.dirty) this._matrix(l);
        const co = Math.cos(l.angle), ci = Math.cos(l.angle * l.inner);
        D[o + 8] = l.dir.x; D[o + 9] = l.dir.y; D[o + 10] = l.dir.z; D[o + 11] = co;
        D[o + 12] = ci; D[o + 13] = l.gobo; D[o + 14] = (l.goboRot + t * l.goboSpin) % 6.28318; D[o + 15] = l.slot;
        D.set(l.matrix.elements, o + 16);
      } else if (l.halo > 0) {
        const dx = l.pos.x - camPos.x, dy = l.pos.y - camPos.y, dz = l.pos.z - camPos.z;
        cand.push([lum * l.halo / (6 + dx * dx + dy * dy + dz * dz), l, r, g, b]);
      }
      const x0 = Math.max(0, Math.floor((l.pos.x - l.range - WORLD.x0) / C)), x1 = Math.min(GX - 1, Math.floor((l.pos.x + l.range - WORLD.x0) / C));
      const z0 = Math.max(0, Math.floor((l.pos.z - l.range - WORLD.z0) / C)), z1 = Math.min(GZ - 1, Math.floor((l.pos.z + l.range - WORLD.z0) / C));
      const hl = Math.hypot(l.dir.x, l.dir.z), hx = l.dir.x / (hl || 1), hz = l.dir.z / (hl || 1);
      // horizontal half-angle of the cone's footprint
      const sinA = Math.sin(l.angle), wide = !spot || sinA >= hl, cosH = wide ? -1 : Math.sqrt(1 - (sinA / hl) ** 2);
      for (let gz = z0; gz <= z1; gz++) for (let gx = x0; gx <= x1; gx++) {
        const dx = WORLD.x0 + (gx + .5) * C - l.pos.x, dz = WORLD.z0 + (gz + .5) * C - l.pos.z, d2 = dx * dx + dz * dz, d = Math.sqrt(d2);
        if (d > l.range + C * .71) continue;
        if (!wide && d > C * .75) {
          const ang = Math.acos(Math.min(1, Math.max(-1, (dx * hx + dz * hz) / d))) - Math.asin(Math.min(1, C * .71 / d));
          if (ang > 0 && Math.cos(ang) < cosH) continue;
        }
        const w = lum / (d2 + 4) * (1 - .9 * Math.min(1, d / l.range));
        put(this.grid, this.w, SURF, gx, gz, i, w);
        D[o + 7] = spot ? 1 + l.vol : 0; if (spot && l.vol > 0) put(this.vgrid, this.vw, VOL, gx, gz, i, w);
      }
    }
    cand.sort((a, b) => b[0] - a[0]);
    for (let i = 0; i < 28; i++) {
      const c = cand[i];
      if (c) { this.near[i].set(c[1].pos.x, c[1].pos.y, c[1].pos.z, c[1].range); this.nearCol[i].set(c[2], c[3], c[4]).multiplyScalar(c[1].halo); }
      else this.nearCol[i].set(0, 0, 0);
    }
    this.tex.needsUpdate = this.gridTex.needsUpdate = this.volTex.needsUpdate = true;
  }
}
export const VOLSLOTS = VOL, SURFSLOTS = SURF;
