import * as THREE from 'three';
import * as BGU from 'three/addons/utils/BufferGeometryUtils.js';
import { LightSystem, lightUniforms, LAYER, lit } from './core/lights.js';
import { Post } from './core/post.js';
import { Mirror } from './core/mirror.js';
import { Fixtures } from './core/kit.js';
import { makeGobos } from './core/glow.js';
import { Player, PACES } from './core/player.js';
import { Sound, BEAT } from './core/audio.js';
import { V, clamp, lerp } from './core/util.js';
import { Path, SHIFT } from './world/path.js';
import { World, POND } from './world/terrain.js';
import { Forest, sky } from './world/trees.js';
import entrance from './installations/entrance.js';
import cathedral from './installations/cathedral.js';
import grove from './installations/grove.js';
import field from './installations/field.js';
import cyanotype from './installations/cyanotype.js';
import loom from './installations/loom.js';
import fire from './installations/fire.js';
import murmuration from './installations/murmuration.js';
import liquid from './installations/liquid.js';
import palmhouse from './installations/palmhouse.js';
import hollow from './installations/hollow.js';
import rabbithole from './installations/rabbithole.js';
import delivery from './installations/delivery.js';

// To add an installation: write a module like these, give it a stretch of path, list it here in walking order.
// later(x) is for the ones past the stretch that was added in the middle: they count metres from SHIFT.
const later = (i) => ({ ...i, s: i.s + SHIFT, shift: SHIFT });
const TRAIL = [entrance, cathedral, grove, field, cyanotype, loom, fire, hollow, rabbithole, delivery, later(murmuration), later(liquid), later(palmhouse)], KEYS = '1234567890-=<';

const Q = new URLSearchParams(location.search), $ = (s) => document.querySelector(s), canvas = $('#c'), go = $('#go');
const pause = (t) => new Promise(r => { if (t) go.textContent = t; setTimeout(r, 0); });

const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', preserveDrawingBuffer: Q.has('keep') });
renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false; renderer.sortObjects = true;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(66, 1, .06, 700); camera.layers.enable(LAYER.DETAIL);
scene.add(new THREE.HemisphereLight(0x3a3a48, 0x1c1712, .8)); scene.matrixWorldAutoUpdate = true;

async function loadTex() {
  const L = new THREE.TextureLoader(), out = {}, names = ['asphalt', 'grass', 'bark', 'bark2', 'leaves', 'linen'].flatMap(n => ['d', 'n', 'r'].map(k => n + '_' + k)).filter(n => !['asphalt_r', 'grass_r', 'leaves_r', 'linen_r'].includes(n));
  await Promise.all(names.map(async n => { const t = await L.loadAsync(`tex/${n}.jpg`); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; if (n.endsWith('_d')) t.colorSpace = THREE.SRGBColorSpace; out[n] = t; })); return out;
}
const tex = await loadTex();
const path = new Path(), world = new World(path), lights = new LightSystem(), forest = new Forest(scene, tex), fixtures = new Fixtures();
const mPath = new Mirror(0), mPond = new Mirror(POND.y); makeGobos();
const ctx = { scene, path, world, lights, forest, fixtures, tex, tick: [], near: [], clear: [], BGU, renderer, viewer: { s: 0, pos: V(0, 0, 0), beat: 0 }, cue: (n) => { ctx.onCue?.(n); } };
const local = (i) => { if (!i.shift) return ctx; const p = path.from(i.shift); return { ...ctx, path: p, world: Object.assign(Object.create(world), { path: p }) }; };
for (const i of TRAIL) i.reserve(local(i));
const groups = []; for (const i of TRAIL) { await pause(`Rigging ${i.name}…`); const g = new THREE.Group(); scene.add(g); groups.push([g, i]); i.build({ ...local(i), scene: g }); }
await pause('Planting the trees…'); forest.scatter(world, ctx.clear); fixtures.build(scene); sky(scene); world.build(scene, tex, mPath, mPond); world.buildGrass(scene);
scene.updateMatrixWorld(true); scene.traverse(o => { if (o.isMesh || o.isGroup) o.matrixWorldAutoUpdate = false; });

const post = new Post(renderer, lights), player = new Player(camera, world, canvas);
let scale = +(Q.get('scale') || Math.min(devicePixelRatio, 1.25)), W = 0, H = 0; const fixed = Q.has('scale');
function resize() {
  const cw = innerWidth, ch = innerHeight; W = Math.max(2, Math.round(cw * scale)); H = Math.max(2, Math.round(ch * scale)); renderer.setPixelRatio(1); renderer.setSize(W, H, false); post.setSize(W, H); mPath.setSize(W >> 1, H >> 1); mPond.setSize(W >> 1, H >> 1); camera.aspect = cw / ch; camera.updateProjectionMatrix();
} addEventListener('resize', resize); resize();
player.goto(+(Q.get('s') || 0), +(Q.get('o') || 0));

// the eye adapts a little between bright and dim stretches
const EXP = [[0, 1], [36, .95], [56, .8], [78, 1.1], [116, 1.2], [150, 1.05], [180, 1.15], [205, .9], [234, 1.1], [246, 1.3], [270, 1.25], [284, 1.05], [320, 1.05], [336, .95], [358, .95], ...[[236, 1.25], [264, 1.2], [300, 1.1], [360, 1]].map(([s, e]) => [s + SHIFT, e])];
const expAt = (s) => { let i = 0; while (i < EXP.length - 2 && EXP[i + 1][0] < s) i++; return lerp(EXP[i][1], EXP[i + 1][1], clamp((s - EXP[i][0]) / (EXP[i + 1][0] - EXP[i][0]))); };
let sound = null, time = +(Q.get('t') || 0), exposure = expAt(player.s);
const yc = V(0, 0, 0), fwd = V(0, 0, 0);
function frame(dt) {
  time += dt; lightUniforms.uTime.value = time; ctx.viewer.s = player.s; ctx.viewer.pos.copy(camera.position); ctx.viewer.beat = sound?.beat() ?? time / BEAT; for (const f of ctx.tick) f(time, dt);
  if (dt) player.update(dt); const cp = camera.position; lights.update(time, cp); fixtures.update(); for (const f of ctx.near) f(cp); world.grassU.uCamP.value.copy(cp);
  lightUniforms.uPx.value = H / (2 * Math.tan(camera.fov * Math.PI / 360)); exposure += (expAt(player.s) - exposure) * (dt ? 1 - Math.exp(-dt) : 1); post.mOut.uniforms.uExp.value = exposure * +(Q.get('exp') || 1.15);
  renderer.info.reset(); for (const [g, i] of groups) g.visible = i.name === palmhouse.name ? player.s > i.s - 246 : player.s > i.s - 95 && player.s < i.s + 120;
  forest.lod(cp, true); mPath.render(renderer, scene, camera);
  camera.getWorldDirection(fwd); const near = world.pond(cp.x, cp.z) < 45; world.pondMesh.visible = near; if (near) mPond.render(renderer, scene, camera); forest.lod(cp);
  post.render(scene, camera, time);
}
await pause('Letting your eyes adjust…'); forest.lod(V(0, 1e4, 0)); for (const it of forest.items) { for (const m of it.near) m.visible = true; for (const m of it.far) m.visible = false; } lights.bakeShadows(renderer, scene); for (const it of forest.items) for (const m of it.cast) m.visible = false;
frame(0); go.textContent = 'Click to walk in';

let muted = false, hintT = 0; const ui = $('#ui'), hint = $('#hint'); const say = (t, ms = 2600) => { hint.textContent = t; hint.style.opacity = 1; clearTimeout(hintT); hintT = setTimeout(() => { hint.style.opacity = 0; }, ms); };
function start() { player.active = true; ui.classList.add('off'); try { canvas.requestPointerLock?.()?.catch?.(() => say('Hold the mouse button and drag to look around')); } catch { /* drag to look instead */ } if (!sound) { try { sound = new Sound(new AudioContext()); ctx.onCue = (n) => { if (player.active) sound.cue(n, muted); }; } catch (e) { console.warn(e); } } sound?.c.resume(); }
ui.addEventListener('click', start); canvas.addEventListener('click', () => { if (document.pointerLockElement !== canvas) start(); });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && player.active) { player.active = false; ui.classList.remove('off'); go.textContent = 'Click to carry on'; sound?.c.suspend(); } });
addEventListener('keydown', (e) => { if (e.repeat || e.metaKey || e.ctrlKey) return; const n = KEYS.indexOf({ Minus: '-', Equal: '=', Backspace: '<' }[e.code] || (/^Digit\d$/.test(e.code) ? e.code[5] : '?')); if (TRAIL[n]) { player.goto(TRAIL[n].s); say(TRAIL[n].name); } if (e.code === 'KeyR') setPace((player.pace + 1) % PACES.length); if (e.code === 'KeyM') { muted = !muted; say(muted ? 'Sound off' : 'Sound on'); } if (e.code === 'KeyF') { const f = $('#fps'); f.style.display = f.style.display === 'block' ? 'none' : 'block'; } if (e.code === 'Enter' && !player.active) start(); });

function setPace(i) { player.pace = i; say(`Pace: ${PACES[i][0]}`, 1600); try { localStorage.pace = i; } catch { /* private window */ } }
addEventListener('wheel', (e) => { if (!player.active || Math.abs(e.deltaY) < 4 || performance.now() < wheelT) return; wheelT = performance.now() + 350; const i = clamp(player.pace + (e.deltaY < 0 ? 1 : -1), 0, PACES.length - 1); if (i !== player.pace) setPace(i); }, { passive: true }); let wheelT = 0;
try { player.pace = clamp(+localStorage.pace || 0, 0, PACES.length - 1); } catch { /* private window */ }

let last = performance.now(), acc = 0, n = 0, avg = 16, good = 0, end = false; const manual = Q.has('manual');
function loop(now) {
  requestAnimationFrame(loop); const raw = now - last; last = now; if (manual) return; frame(Math.max(0, Math.min(.05, raw / 1000))); sound?.update(player.s, muted); if (raw > 0 && raw < 250) { acc += raw; n++; } // ignore throttled background frames
  if (acc > 1000) { avg = acc / n; $('#fps').textContent = `${(1000 / avg).toFixed(0)} fps  ${W}×${H}  ${(renderer.info.render.triangles / 1e6).toFixed(1)}M tris  ${renderer.info.render.calls} calls  s=${player.s.toFixed(0)}`; acc = n = 0; if (!fixed && document.visibilityState === 'visible') { if (avg > 21 && scale > .7) { scale = Math.max(.7, scale * .88); resize(); good = 0; } else if (avg < 17.2 && scale < Math.min(devicePixelRatio, 1.6)) { if (++good > 6) { scale = Math.min(scale * 1.08, devicePixelRatio, 1.6); resize(); good = -20; } } else good = 0; } }
  if (!end && player.s > path.length - 8) { end = true; say('End of the trail. Press 1 to go round again.', 6000); }
}
requestAnimationFrame(loop);
window.__walk = { viewer: ctx.viewer, get sound() { return sound; }, THREE, scene, camera, renderer, player, lights, world, path, forest, post, frame, get time() { return time; }, set time(t) { time = t; }, get fps() { return 1000 / avg; }, resize,
  shot(s, o = 0, yaw = 0, pitch = .05, t = time, fov = 66, y = null) { player.goto(s, o); player.yaw = player.sy = player.yaw + yaw; player.pitch = player.sp = pitch; player.fov = fov; player.zoom = 0; player.apply(0); if (y !== null) { camera.position.y = y; camera.updateMatrixWorld(); } time = t; exposure = expAt(s); frame(0); } };
document.body.dataset.ready = '1';
