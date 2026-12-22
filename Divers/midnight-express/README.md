# The Midnight Express

A real-time, fully procedural 3D journey aboard a luxurious vintage dining car,
travelling through a snowy mountain wilderness at night under the northern lights.

Every geometry, material, texture, shader and animation in this project is
generated in code at load time. There are no external models, image textures,
HDRIs or asset packs — only the three.js library itself (vendored locally, so
the experience runs fully offline).

## Running

ES modules and import maps require serving over HTTP (opening `index.html`
via `file://` will not work). Any static file server will do:

```bash
npx serve .
# or
python3 -m http.server 8000
# then open http://localhost:8000
```

Requires a WebGL2-capable browser. A discrete GPU is recommended; integrated
graphics should still run at reduced resolution.

## Controls

| Input | Action |
| --- | --- |
| *(default)* | Cinematic camera tour — nine composed shots looping through the carriage |
| **Click** | Enter first-person exploration (pointer lock) |
| **W A S D** | Walk through the carriage |
| **Mouse** | Look around (drag also works without pointer lock) |
| **Shift** | Walk faster |
| **C** | Toggle between cinematic tour and free exploration |
| **Esc** | Release the mouse / return to the cinematic tour |

## What's inside

**The carriage** — an 18-metre Art-Nouveau dining car built to real scale:
mahogany panelling with mouldings and brass inlay, tufted emerald velvet
booths, draped linen tablecloths with full table settings (lathe-turned
porcelain, transmissive crystal glassware, silver cutlery), banker's lamps,
dancing candles, an arched midnight-blue ceiling with glowing golden
constellations, a burgundy oriental carpet, frosted windows with folded
velvet curtains and gold fringes, stained-glass doors, luggage racks with
suitcases — and small stories: an open book, steaming tea, handwritten
letters with a wax seal, a pocket watch, a half-finished game of chess.

**The world** — a genuinely travelling winter landscape: tileable ridged-fractal
mountain ranges with snow/rock vertex colouring, 1,500 instanced snow-laden
pines with organic silhouettes, telegraph poles, frozen lakes reflecting the
sky, drifting valley mist, distant cabins with warm windows, a stone viaduct
crossing a mist-filled ravine, and GPU-animated snowfall in two depth layers.
The scenery varies along the journey — dense forest, open lake vistas and the
ravine crossing alternate as the train rolls on.

**The sky** — a single procedural shader: depth-graded night gradient,
twinkling stars with brightness variation, a faint milky way, drifting clouds
that veil the moon, and layered aurora curtains with vertical ray structure
and altitude colour banding (turquoise → emerald → violet).

**Light & atmosphere** — warm incandescent practicals with physically-based
falloff, real moonlight shadow-mapped through the actual window openings
(mullions and curtains cast moving shadows as the forest passes), hemisphere
bounce, fake contact occlusion, volumetric haze sprites, steam curling from
hot cups, dust motes in the lamplight, and gentle carriage sway with rail-joint
jolts.

**Post-processing** — HDR render pipeline with ACES filmic tone mapping,
restrained bloom, FXAA, and a custom cinematic grade: split-tone grading
(midnight-blue shadows, amber highlights), gentle S-curve, edge softness,
subtle chromatic aberration, vignette, shadow lift and fine film grain.

## Performance notes

Target: a steady 60fps on mid-range GPUs.

- **Adaptive resolution** — the renderer watches frame times and steps the
  pixel ratio between 1.5 and 0.6 to hold ~60fps, trading pixels rather than
  visual features. Append `?fps=1` to the URL for a small fps/pixel-ratio
  readout while tuning.
- **No transmission pass** — glass, lampshades and wax use reflective
  transparent materials instead of `transmission`, removing a full extra
  scene render per frame.
- **Throttled shadows** — shadow maps re-render every third frame; the scene
  is nearly static so this is imperceptible.
- **Half-resolution bloom**, static geometry merged by material (~1,400
  meshes → ~70 draw calls), instanced forests/poles/embankments, tileable
  leapfrog-scrolled mountains, GPU-animated snowfall.
- Measured per frame (1280×720, interior view): **~336 draw calls and
  ~0.9M triangles**, down from ~1,174 calls / ~4.0M triangles.
- Append `?q=low` to force pixel-ratio 1 (useful on weak GPUs).

## Project layout

```
index.html          entry point, import map, loading screen
src/main.js         renderer, scene assembly, input, main loop
src/carriage.js     the interior: architecture, furniture, props, lights
src/exterior.js     sky shader, terrain, forests, lakes, viaduct, snowfall
src/materials.js    procedural material library + PMREM environment maps
src/textures.js     every texture, painted pixel-by-pixel on canvases
src/effects.js      steam, dust motes
src/post.js         bloom + cinematic grade pipeline
src/camera.js       cinematic director and first-person controls
src/merge.js        static geometry merging
src/util.js         noise, RNG and canvas helpers
vendor/three/       three.js r160 (MIT license) and the addons used
```

## License

Code: MIT. three.js: MIT (see `vendor/three/`).
