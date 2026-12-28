// node tools/jitter.mjs s[:o:yaw:pitch] ... : holds the camera and the clock still and measures how much the picture still changes
// from frame to frame (haze noise). Also does it with the camera creeping forward. Needs the shoot.mjs browser running.
import { chromium } from 'playwright';
const b = await chromium.connectOverCDP(`http://127.0.0.1:${process.env.PORT || 9333}`), p = await b.newPage({ viewport: { width: 1280, height: 800 } });
await p.goto('http://127.0.0.1:5199/?manual&keep&scale=1'); await p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 60000 });
for (const a of process.argv.slice(2)) console.log(a, await p.evaluate(([s, o = 0, yaw = 0, pi = .05]) => { const w = __walk, c = w.renderer.domElement, k = document.createElement('canvas'); k.width = 640; k.height = 400; const g = k.getContext('2d', { willReadFrequently: true });
  const grab = () => { g.drawImage(c, 0, 0, 640, 400); return g.getImageData(0, 0, 640, 400).data; }; w.shot(s, o, yaw, pi, 10); for (let i = 0; i < 40; i++) w.frame(0);
  const N = 12, F = []; for (let i = 0; i < N; i++) { w.frame(0); F.push(grab()); } let sum = 0, big = 0, mx = 0; for (let i = 0; i < 640 * 400; i++) { let lo = 1e9, hi = -1; for (const f of F) { const l = f[i * 4] * .3 + f[i * 4 + 1] * .6 + f[i * 4 + 2] * .1; if (l < lo) lo = l; if (l > hi) hi = l; } const d = hi - lo; sum += d; if (d > 4) big++; if (d > mx) mx = d; }
  return `mean flicker ${(sum / 256000).toFixed(2)} /255, pixels moving >4: ${(big / 2560).toFixed(1)}%, worst ${mx.toFixed(0)}`; }, a.split(':').map(Number)));
await p.close(); process.exit(0);
