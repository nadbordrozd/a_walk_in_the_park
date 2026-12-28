# A Walk in the Park

A first-person night walk along an invented stretch of the Kew Gardens Christmas light trail. Runs in the browser (Three.js, WebGL2).

**Walk it here: https://nadbordrozd.github.io/a_walk_in_the_park/** (best full screen in Chrome on a computer with a decent graphics chip; it needs a keyboard and mouse).

    npm install
    npm run dev        # then open http://localhost:5199

W A S D or arrows walk, mouse looks, Shift hurries, R or the mouse wheel changes pace (stroll, brisk, jog, sprint), right mouse or Z leans in close, the number row from 1 to Delete jumps between installations, M mutes, F shows frame rate, Esc pauses.

## The trail

1 The Avenue, 2 Cathedral of Light, 3 Slow Colour, 4 Field of Light, 5 Blueprints, 6 The Loom, 7 Fire Garden, 8 The Hollow, 9 Rabbit Hole, 0 Special Delivery, - Murmuration, = Undertow, Delete (Backspace) The Palm House.

## Adding an installation

Each one is a file in `src/installations/` exporting `{ name, s, reserve(ctx), build(ctx) }`, listed in `TRAIL` in `src/main.js`. `s` is metres along the path (wrap it in `later()` if it sits past Special Delivery; see `src/world/path.js`). `reserve` keeps trees out; `build` adds geometry, cables, bulbs and lights using `src/core/kit.js`, and pushes per-frame animation to `ctx.tick`.

## Tools

`node tools/shoot.mjs name:s:offset:yaw:pitch:time:fov` saves a screenshot to `shots/`; `node tools/walk.mjs` walks the trail and reports frame rate, sound and errors; `node tools/film.mjs from speed secs every` saves frames of a simulated walk; `node tools/jitter.mjs s ...` measures flicker with the camera held still; `node tools/shoot.mjs --stop` closes their test browser.

Pushing to `main` builds the site and publishes it to GitHub Pages (`.github/workflows/pages.yml`).

Surface textures: Poly Haven (CC0). All sound is synthesised in the browser; the two tunes are public-domain carols.
