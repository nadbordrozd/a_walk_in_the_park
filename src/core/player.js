import * as THREE from 'three';
import { clamp, lerp } from './util.js';
export const PACES = [['stroll', 1.55], ['brisk', 2.8], ['jog', 4.6], ['sprint', 8]]; // metres per second
export class Player {
  pace = 0;
  constructor(cam, world, dom) {
    this.cam = cam; this.world = world; this.dom = dom; this.pos = new THREE.Vector3(); this.vel = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.k = {}; this.s = 0; this.phase = 0; this.bob = 0; this.zoom = 0; this.active = false; this.onStep = null; this.sy = 0; this.sp = 0;
    addEventListener('keydown', e => { if (e.metaKey || e.ctrlKey) return; this.k[e.code] = 1; if (/Arrow|Space/.test(e.code)) e.preventDefault(); }); addEventListener('keyup', e => { this.k[e.code] = 0; }); addEventListener('blur', () => { this.k = {}; this.rm = 0; });
    addEventListener('mousedown', e => { if (e.button === 2) this.rm = 1; else this.drag = 1; }); addEventListener('mouseup', e => { if (e.button === 2) this.rm = 0; else this.drag = 0; }); addEventListener('contextmenu', e => e.preventDefault());
    addEventListener('mousemove', e => { if (!this.active || !(document.pointerLockElement === dom || this.drag)) return; if (Math.abs(e.movementX) > 300 || Math.abs(e.movementY) > 300) return; const g = .0021 * lerp(1, .3, this.zoom); this.yaw -= e.movementX * g; this.pitch = clamp(this.pitch - e.movementY * g, -1.45, 1.45); });
  }
  goto(s, o = 0) { const f = this.world.path.at(s), p = this.world.path.off(s, o); this.pos.set(p.x, 0, p.z); this.vel.set(0, 0, 0); this.s = s; this.yaw = this.sy = Math.atan2(-f.t.x, -f.t.z); this.pitch = this.sp = .06; this.apply(0); }
  update(dt) {
    const k = this.k, on = this.active, fw = on ? (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0) : 0, st = on ? (k.KeyD || k.ArrowRight ? 1 : 0) - (k.KeyA || k.ArrowLeft ? 1 : 0) : 0, L = Math.hypot(fw, st) || 1, run = k.ShiftLeft || k.ShiftRight, base = PACES[this.pace][1], v = run ? Math.max(3.6, base * 1.8) : base, big = v > 2.2;
    const sn = Math.sin(this.yaw), cs = Math.cos(this.yaw), tx = (-sn * fw + cs * st) / L * v, tz = (-cs * fw - sn * st) / L * v, a = 1 - Math.exp(-dt * 6); this.vel.x += (tx - this.vel.x) * a; this.vel.z += (tz - this.vel.z) * a; this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    const P = this.world.path; let n = P.nearest(this.pos.x, this.pos.z, this.s); this.s = n.s; const f = P.at(n.s), lim = P.width(n.s) / 2 + 2.2; const dx = this.pos.x - f.p.x, dz = this.pos.z - f.p.z, side = dx * f.n.x + dz * f.n.z, al = dx * f.t.x + dz * f.t.z; const cl = clamp(side, -lim, lim); const ca = n.s < 1 ? Math.max(al, 0) : n.s > P.length - 2 ? Math.min(al, 0) : al; this.pos.x = f.p.x + f.n.x * cl + f.t.x * ca; this.pos.z = f.p.z + f.n.z * cl + f.t.z * ca;
    for (const c of this.world.colliders) { const x = this.pos.x - c[0], z = this.pos.z - c[1], r = c[2] + .22, d = Math.hypot(x, z); if (d < r && d > 1e-4) { this.pos.x = c[0] + x / d * r; this.pos.z = c[1] + z / d * r; } }
    const sp = Math.hypot(this.vel.x, this.vel.z), o = Math.floor(this.phase); this.phase += sp * dt / Math.max(.74, .5 + v * .16); if (Math.floor(this.phase) !== o && sp > .4) this.onStep?.(this.world.sdf(this.pos.x, this.pos.z) > .1, big); this.bob += ((Math.min(1, sp / 1.5)) - this.bob) * a; this.zoom += (((on && (this.rm || k.KeyZ)) ? 1 : 0) - this.zoom) * (1 - Math.exp(-dt * 8)); this.apply(dt);
  }
  apply(dt) {
    const c = this.cam, e = dt ? 1 - Math.exp(-dt * 26) : 1; this.sy += (this.yaw - this.sy) * e; this.sp += (this.pitch - this.sp) * e; const h = this.world.height(this.pos.x, this.pos.z), a = this.phase * Math.PI; this.gy = this.gy === undefined || !dt ? h : this.gy + (h - this.gy) * Math.min(1, dt * 8);
    c.position.set(this.pos.x + Math.cos(this.sy) * Math.sin(a) * .013 * this.bob, this.gy + 1.66 - Math.abs(Math.sin(a)) * .026 * this.bob, this.pos.z - Math.sin(this.sy) * Math.sin(a) * .013 * this.bob); c.rotation.set(this.sp, this.sy, Math.sin(a) * .0018 * this.bob, 'YXZ'); const fv = lerp(this.fov || 66, 20, this.zoom); if (Math.abs(fv - c.fov) > .01) { c.fov = fv; c.updateProjectionMatrix(); } c.updateMatrixWorld();
  }
}
