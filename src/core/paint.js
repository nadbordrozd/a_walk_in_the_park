// Fluorescent paint: hand-brushed marks on canvas, and a material that only glows where an ultraviolet lamp reaches it.
import * as THREE from 'three';
import { lit } from './lights.js';
import { rng } from './util.js';
export const DAY = { orange: '#ff5208', lime: '#b4ff14', pink: '#ff1a86', aqua: '#10f2c8', yellow: '#ffdc12', blue: '#2f8cff', white: '#e6e4ff', red: '#ff2412' };
export const LAMPS = 14;
/** lamps: { value: Vector4[LAMPS] } = position + power. map: paint with transparent gaps (laid over a surface); none: solid painted object, coloured per instance. */
export function uvPaint(lamps, { map = null, gain = 1 } = {}) {
  const m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: .75, side: map ? THREE.DoubleSide : THREE.FrontSide, alphaToCoverage: !!map, polygonOffset: !!map, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  return lit(m, (s) => {
    s.uniforms.uUV = lamps; s.uniforms.tPaint = { value: map }; s.uniforms.uPG = { value: gain };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPU;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPU = uv;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vPU; uniform vec4 uUV[${LAMPS}]; uniform sampler2D tPaint; uniform float uPG;`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${map ? 'vec4 pt_ = texture2D(tPaint, vPU); if (pt_.a < .12) discard; diffuseColor.rgb *= pt_.rgb / max(pt_.a, .3); diffuseColor.a = smoothstep(.12, .62, pt_.a);' : ''}`)
      .replace('#include <emissivemap_fragment>', `{ vec3 pw_ = transpose(mat3(viewMatrix)) * (-vViewPosition) + cameraPosition, pn_ = inverseTransformDirection(normal, viewMatrix); float ir_ = .035;
        for (int i = 0; i < ${LAMPS}; i++) { vec3 d = uUV[i].xyz - pw_; float d2 = dot(d, d); ir_ += uUV[i].w * (.3 + .7 * max(0., dot(pn_, d) / sqrt(d2 + .01))) / (1. + d2 * .3); }
        totalEmissiveRadiance += diffuseColor.rgb * ir_ * uPG; diffuseColor.rgb *= .5; }`);
  }, map ? 'uvmap' : 'uvsolid');
}
/** a canvas with a loaded brush */
export function board(w, h, seed, draw, { wrap = true, wear = 1 } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), R = rng(seed), T = Math.PI * 2;
  const dab = (x, y, r) => { g.beginPath(); for (let i = 0; i <= 9; i++) { const a = i / 9 * T, q = r * (.86 + .28 * R()); i ? g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q) : g.moveTo(x + Math.cos(a) * q, y + Math.sin(a) * q); } g.fill(); };
  const B = { g, R, w, h,
    dot: (x, y, r, col) => { g.fillStyle = col; for (const k of wrap ? [-w, 0, w] : [0]) if (x + k > -r * 2 && x + k < w + r * 2) dab(x + k, y, r); },
    line: (pts, wd, col) => { g.fillStyle = col; let px = 0; for (let i = 1; i < pts.length; i++) { const [ax, ay] = pts[i - 1], [bx, by] = pts[i], L = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(L / (wd * .22))); for (let k = 0; k <= n; k++) { const t = k / n, x = ax + (bx - ax) * t, y = ay + (by - ay) * t; px += .13; B.dot(x + (R() - .5) * wd * .1, y + (R() - .5) * wd * .1, wd * (.42 + .1 * Math.sin(px * 1.7)), col); } } },
    ring: (x, y, r, wd, col, a0 = 0, a1 = T) => { const n = Math.max(12, Math.ceil(r / 4)), p = [], wob = R() * 6; for (let i = 0; i <= n; i++) { const a = a0 + (a1 - a0) * i / n, q = r * (1 + .025 * Math.sin(a * 3 + wob)); p.push([x + Math.cos(a) * q, y + Math.sin(a) * q]); } B.line(p, wd, col); },
    spiral: (x, y, r, turns, wd, col, dir = 1, a0 = 0) => { const p = [], n = Math.ceil(turns * 26); for (let i = 0; i <= n; i++) { const t = i / n, a = a0 + dir * t * turns * T; p.push([x + Math.cos(a) * r * t, y + Math.sin(a) * r * t]); } B.line(p, wd, col); },
    halo: (x, y, r, n, d, col) => { for (let i = 0; i < n; i++) { const a = i / n * T; B.dot(x + Math.cos(a) * r, y + Math.sin(a) * r, d, col); } } };
  draw(B);
  g.globalCompositeOperation = 'destination-out'; for (let i = 0; i < w * h / 420 * wear; i++) { const x = R() * w, y = R() * h; g.globalAlpha = .25 + R() * .6; g.fillRect(x, y, 1 + R() * 2.2, 2 + R() * R() * 26); } // bark cracks show through
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; if (wrap) t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
}
