import * as THREE from 'three';
import { V, smooth } from '../core/util.js';
// The trail grew in the middle: FIRST was slid back by MOVE to make room for ADDED, and LAST stayed where the pond and Palm House are.
// Everything on LAST keeps its original numbering, counted from SHIFT metres further on (see Path.from).
const FIRST = [[0, 8], [0, -14], [1, -34], [5, -55], [10, -74], [9, -95], [-2, -115], [-16, -130], [-26, -148], [-24, -170], [-12, -188], [4, -200]], MOVE = [-66, 112];
const ADDED = [[-52, -103], [-47, -118], [-39, -132], [-26, -144], [-18, -156], [-10, -166], [-4, -181]], LAST = [[4, -200], [14, -218], [12, -240], [-2, -256], [-20, -266], [-41, -272], [-64, -274]];
const PTS = [...FIRST.map(([x, z]) => [x + MOVE[0], z + MOVE[1]]), ...ADDED, ...LAST];
const curve = (P) => { const c = new THREE.CatmullRomCurve3(P.map(p => V(p[0], 0, p[1])), false, 'centripetal'); c.arcLengthDivisions = 2000; return c; };
export const SHIFT = curve(PTS).getLength() - curve([...FIRST, ...LAST.slice(1)]).getLength();
export class Path {
  constructor() {
    const c = curve(PTS);
    this.length = c.getLength(); this.step = .25; const n = Math.floor(this.length / this.step); this.n = n; this.P = []; this.T = [];
    for (let i = 0; i <= n; i++) { const u = Math.min(1, i * this.step / this.length); this.P.push(c.getPointAt(u)); this.T.push(c.getTangentAt(u)); }
  }
  at(s) { const f = Math.max(0, Math.min(this.n - 1e-4, s / this.step)), i = Math.floor(f), k = f - i, p = this.P[i].clone().lerp(this.P[i + 1], k), t = this.T[i].clone().lerp(this.T[i + 1], k).normalize(); return { p, t, n: V(-t.z, 0, t.x) }; } // n points right
  off(s, o, y = 0) { const f = this.at(s); return f.p.addScaledVector(f.n, o).add(V(0, y, 0)); }
  width(s) { return 3.4 + 2.2 * smooth(318 + SHIFT, 335 + SHIFT, s) + .5 * smooth(6, 0, s); }
  /** the same path with s counted from d metres along, so an installation can keep its own local numbers */
  from(d) { return d ? { length: this.length - d, at: (s) => this.at(s + d), off: (s, o, y) => this.off(s + d, o, y), width: (s) => this.width(s + d) } : this; }
  nearest(x, z, hint = -1) { let b = 1e9, bi = 0; const a = hint < 0 ? 0 : Math.max(0, Math.floor(hint / this.step) - 40), e = hint < 0 ? this.n : Math.min(this.n, a + 80); for (let i = a; i <= e; i++) { const d = (this.P[i].x - x) ** 2 + (this.P[i].z - z) ** 2; if (d < b) { b = d; bi = i; } } return { s: bi * this.step, d: Math.sqrt(b) }; }
}
