// node tools/shoot.mjs name:s:o:yaw:pitch:t[:fov[:y]] ...   -> shots/name.jpg (uses installed Chrome)
import { chromium } from 'playwright'; import fs from 'fs';
fs.mkdirSync('shots', { recursive: true }); const W = +(process.env.W || 1280), H = +(process.env.H || 800), sc = process.env.SCALE || 1;
const port = +(process.env.PORT || 9333), args = ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist', `--remote-debugging-port=${port}`];
// one long-lived headless Chrome is reused between runs; stop it with: node tools/shoot.mjs --stop
let b; try { b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { b = null; }
if (process.argv[2] === '--stop') { if (b) { const s = await b.newBrowserCDPSession(); await s.send('Browser.close').catch(() => {}); } process.exit(0); }
if (!b) { const { spawn } = await import('child_process'), os = await import('os'); spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', `--user-data-dir=${os.tmpdir()}/walk-shoot-${port}`, '--no-first-run', ...args], { detached: true, stdio: 'ignore' }).unref(); for (let i = 0; i < 40 && !b; i++) { await new Promise(r => setTimeout(r, 250)); try { b = await chromium.connectOverCDP(`http://127.0.0.1:${port}`); } catch { /* starting */ } } }
const p = await b.newPage({ viewport: { width: W, height: H } }); const errs = new Set();
p.on('console', m => { if (['error', 'warning'].includes(m.type())) errs.add(m.text().slice(0, 1500)); }); p.on('pageerror', e => errs.add('PAGEERR ' + e.stack?.slice(0, 900)));
const t0 = Date.now(); await p.goto(`http://127.0.0.1:5199/?manual&keep&scale=${sc}${process.env.Q || ''}`);
try { await Promise.race([p.waitForFunction(() => document.body.dataset.ready, null, { timeout: 45000 }), new Promise((_, no) => p.once('pageerror', no))]); console.log('ready', Date.now() - t0, 'ms', await p.evaluate(() => { const g = __walk.renderer.getContext(), e = g.getExtension('WEBGL_debug_renderer_info'); return [g.getParameter(e.UNMASKED_RENDERER_WEBGL), 'lights', __walk.lights.lights.length, 'slots', __walk.lights.slots, 'len', __walk.path.length.toFixed(0), 'trees', __walk.forest.items.length].join(' '); }));
  await p.addStyleTag({ content: '#ui{display:none}' });
  for (const a of process.argv.slice(2)) { const [n, s, o = 0, yaw = 0, pitch = .05, t = 10, fov = 66, y] = a.split(':'); const info = await p.evaluate(([s, o, yaw, pi, t, f, y]) => { __walk.shot(s, o, yaw, pi, t, f, y); const g = __walk.renderer.getContext(), px = new Uint8Array(4), T = performance.now(); for (let i = 0; i < 6; i++) { __walk.frame(0); g.readPixels(0, 0, 1, 1, g.RGBA, g.UNSIGNED_BYTE, px); } return [((performance.now() - T) / 6).toFixed(1) + 'ms', (__walk.renderer.info.render.triangles / 1e6).toFixed(1) + 'Mtri', __walk.renderer.info.render.calls + 'calls'].join(' '); }, [+s, +o, +yaw, +pitch, +t, +fov, y === undefined ? null : +y]); await p.screenshot({ path: `shots/${n}.jpg`, quality: 88, type: 'jpeg' }); console.log(n, info); }
} catch (e) { console.log('FAIL', e.message.slice(0, 300)); }
for (const e of errs) console.log('ERR', e); await p.close(); process.exit(0);
