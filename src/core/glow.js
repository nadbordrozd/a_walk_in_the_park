// Self-lit cable material (fibre optics, neon flex, UV cord) with an animated colour function.
import * as THREE from 'three';
import { lightUniforms } from './lights.js';
import { GLSL_NOISE } from './util.js';
export function glowCable(glsl, uniforms = {}) {
  return new THREE.ShaderMaterial({ uniforms: { uTime: lightUniforms.uTime, uPx: lightUniforms.uPx, ...uniforms }, alphaToCoverage: true,
    vertexShader: `attribute float aR, aE; attribute vec3 color; uniform float uPx; varying vec3 vP, vC, vN, vV; varying float vF, vE; void main(){ vec4 mv = viewMatrix * vec4(position, 1.); float r = max(aR, .6 * -mv.z / uPx); vF = aR / r; vE = aE; vec3 p = position + normal * (r - aR); vP = p; vC = color; vN = normal; vV = cameraPosition - p; gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.); }`,
    fragmentShader: `varying vec3 vP, vC, vN, vV; varying float vF, vE; uniform float uTime; ${GLSL_NOISE} ${glsl} void main(){ float k = .45 + .55 * abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(shade(vC, vE, vP, uTime) * k * mix(1., vF, .55), clamp(vF * 1.6, .3, 1.)); }` });
}
export function makeGobos() {
  const S = 512, L = 5, data = new Uint8Array(S * S * L), c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d', { willReadFrequently: true }); let sd = 5; const R = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  const flake = (x, y, r, rot) => { g.save(); g.translate(x, y); g.rotate(rot); g.lineCap = 'round'; const b = [.3 + R() * .15, .5 + R() * .12, .72 + R() * .1], bl = [.3, .26, .17].map(v => v * (.7 + R() * .6)); for (let i = 0; i < 6; i++) { g.rotate(Math.PI / 3); g.lineWidth = r * .07; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, r); for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { g.moveTo(0, r * b[k]); g.lineTo(s * r * bl[k], r * (b[k] + bl[k] * .75)); } g.stroke(); g.beginPath(); g.moveTo(-r * .1, r * .2); g.lineTo(0, r * .3); g.lineTo(r * .1, r * .2); g.stroke(); } g.restore(); };
  const draw = [
    () => { g.fillStyle = g.strokeStyle = '#fff'; flake(256, 256, 120, .2); for (let i = 0; i < 9; i++) { const a = i / 9 * 6.283; flake(256 + Math.cos(a) * 185, 256 + Math.sin(a) * 185, 34 + R() * 26, R() * 6); } for (let i = 0; i < 40; i++) { const a = R() * 6.28, r = 140 + R() * 100; g.beginPath(); g.arc(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 2 + R() * 3, 0, 7); g.fill(); } },
    () => { g.fillStyle = '#fff'; for (let i = 0; i < 170; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 235; g.save(); g.translate(256 + Math.cos(a) * r, 256 + Math.sin(a) * r); g.rotate(R() * 6.28); g.beginPath(); const s = 12 + R() * 16; g.moveTo(0, -s); g.quadraticCurveTo(s * .7, 0, 0, s); g.quadraticCurveTo(-s * .7, 0, 0, -s); g.fill(); g.restore(); } },
    null,
    () => { g.strokeStyle = g.fillStyle = '#fff'; g.translate(256, 256); for (let k = 1; k < 6; k++) { const n = 6 * k; for (let i = 0; i < n; i++) { g.save(); g.rotate(i / n * 6.283 + k * .3); g.translate(0, k * 42); g.beginPath(); g.moveTo(0, -17); g.quadraticCurveTo(13, 0, 0, 19); g.quadraticCurveTo(-13, 0, 0, -17); k % 2 ? g.fill() : (g.lineWidth = 4, g.stroke()); g.restore(); } } g.setTransform(1, 0, 0, 1, 0, 0); },
    () => { g.fillStyle = '#fff'; for (let i = 0; i < 260; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 235; g.beginPath(); g.arc(256 + Math.cos(a) * r, 256 + Math.sin(a) * r, 1.5 + R() * R() * 13, 0, 7); g.fill(); } } ];
  for (let l = 0; l < L; l++) {
    if (l === 2) { const P = Array.from({ length: 70 }, () => [R(), R()]); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { let a = 9, b = 9; for (const p of P) { let dx = Math.abs(x / S - p[0]), dy = Math.abs(y / S - p[1]); dx = Math.min(dx, 1 - dx); dy = Math.min(dy, 1 - dy); const d = dx * dx + dy * dy; if (d < a) { b = a; a = d; } else if (d < b) b = d; } const e = Math.sqrt(b) - Math.sqrt(a), r = Math.hypot(x - 256, y - 256) / 256; data[l * S * S + y * S + x] = 255 * Math.min(1, (Math.exp(-e * 60) + .07) * Math.max(0, Math.min(1, (1 - r) * 6))); } continue; }
    g.setTransform(1, 0, 0, 1, 0, 0); g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.filter = 'blur(1.2px)'; draw[l](); g.filter = 'none'; const d = g.getImageData(0, 0, S, S).data; for (let i = 0; i < S * S; i++) data[l * S * S + i] = d[i * 4];
  }
  const t = new THREE.DataArrayTexture(data, S, S, L); t.format = THREE.RedFormat; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.unpackAlignment = 1; t.needsUpdate = true; lightUniforms.uGobos.value = t;
}
