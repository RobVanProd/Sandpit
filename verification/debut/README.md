# Sandpit graphics review

Download the branch and open `index.html` for Earthworks or `field/index.html` for Field Simulator. There is no build step. Each game file contains its own meshes, shaders and procedural materials. The input bindings, terrain model, water solver and contracts are unchanged.

## Same drive, same camera

The desktop and portrait pairs show the original [cb55828](https://github.com/RobVanProd/Sandpit/commit/cb558287b0b1669e134b15dc103bbb7fca03ced4) on the left and the new renderer on the right. The desktop panels are lossless crops of 1360 × 800 browser frames. The phone views use Chromium touch emulation at 390 × 844 and 844 × 390. The captures use the existing QA clock and normal keyboard or tap controls, with no pose or terrain fixtures.

### Turning on dry sand

![Two runs through the same bend, comparing the physical ruts and the new individual track pads](tracks.png)

Each side measures its own travel, so the inside and outside cleats follow the bend at different rates. The dozer leaves straight cleats and the truck leaves chevron tyre marks. At a distance the wider physical rut keeps the turn legible. The detail map is visual only. It clears locally as sand is cut, buried or covered by water.

### Entering the creek

![A dump truck entering the creek at the same tick, with the same wheel positions and water height](water.png)

Only triangles touching a wet vertex enter the water pass. A signed depth on the dry fringe clips the surface at the bank. Flow moves the highlights, depth changes the visible bed and suspended silt warms the color. The jet, moving wheels and rain disturb the surface.

### Pushing a windrow

![Side view of the dozer showing the blade, disturbed face, cab glass and basin callout](dozer.png)

A dry ridge catches the sun on its crest. The exposed face shows darker bands and grains, while pressed tracks smooth and darken the cut.

### Field Simulator in Chase

![Matched Field Simulator chase views of the same dozer and creek](field.png)

Cooler glass, hazard stripes, cab highlights and a darker undercarriage help separate the four machines from the warm sand.

### Earthworks in portrait

![Earthworks opening at a 390 by 844 emulated viewport, before and after](portrait.png)

### Field Simulator in landscape

The original is above and the new version is below. The inlet readout stays within the frame and the Basin B label moves clear of the dump truck. Both markers still point at the same objects.

![Original and updated views at 844 by 390 showing all four machines and the basin markers](field-landscape.png)

## Checks

- All 13 existing checks passed, including steering and contact, both shadow tests, soil and moving-grain budgets, the Earthworks terrain checks and both Chromium acceptance suites. The suites exercised simultaneous touch, simulated gamepad inputs, bucket transfers, truck unloading, natural breaches, contracts and seeded rain runs of 7,200 and 5,400 ticks.
- The [surface regression](../surfaces.cjs) freezes the scene and tests water motion, response to current and silt, unchanged dry pixels, shoreline clipping and disappearance of tread detail on reset, excavation, deposition and flooding. It drives the dozer and dump truck with the real keys and checks that detail reaches the framebuffer. It also checks that the four landscape labels stay on screen and clear of cab centers.
- All 26 matched desktop captures agreed on the SHA-256 of the height, water, sediment, wetness, compaction, rut and flux arrays plus the serialized fleet. These comprise nine Earthworks views in WebGL, the same nine on the Canvas fallback and eight Field Simulator views. Six additional portrait and landscape checkpoints matched across versions. See the [capture and acceptance evidence](checks.json).
- Both Field acceptance suites passed. In the first comparison, one startup advanced one extra tick before the test paused. After starting both runs paused at DOM ready, all ten checkpoints and the remaining report values matched across versions.
- Both normal entry points ran without a QA query from disk and on loopback under the Pages paths. The hosted-path check served the same HTML at `/Sandpit/` and `/Sandpit/field/` and exercised steering, driving, tool input, camera switching and all four machines. The captures and timings used the offline font fallback.
- With WebGL disabled at browser launch, Field Simulator displayed its existing compatibility notice. Following its local link opened Earthworks in Canvas 2D. A normal drive, lift, Chase camera and truck switch all worked there.

## Bounded timing

Chromium 158.0.8127.0 ran headless on the cloud CPU. WebGL used ANGLE SwiftShader. Earthworks also ran through its Canvas 2D renderer. This setup cannot predict device frame rates, touchscreen feel, controller vibration, or Safari and mobile GPU behavior.

| Game and internal resolution | Original p50 / p95 | Updated p50 / p95 | Faster blocks out of 12 |
| --- | ---: | ---: | ---: |
| Earthworks WebGL · 880 × 340 | 114.85 / 259.40 | 106.70 / 230.40 | 9 |
| Field Simulator WebGL · 794 × 342 | 195.10 / 258.80 | 134.80 / 210.80 | 11 |
| Earthworks Canvas · 660 × 255 | 49.15 / 59.80 | 39.65 / 54.40 | 11 |

The timing columns show the median and 95th percentile in milliseconds. A block counts as faster when its median drops. Each fixed-clock run warmed up for 24 steps with W and I held in Chase and measured 120 steps with W. Each sample includes one 1/30 s simulation tick, drawing and, on WebGL, a synchronous one-pixel read. In the table, the versions ran in alternating ten-frame blocks so both experienced similar changes in machine load. Matching runs ended with identical simulation hashes at tick 144.

Field Simulator showed the clearest improvement. Earthworks WebGL was more variable. In three earlier independent pairs at the [graphics checkpoint](https://github.com/RobVanProd/Sandpit/commit/cd74f646ee09dcf3aff3a4e5cbf327222cf6fd36), the median of the run medians moved from 202.70 to 135.80 ms in Field Simulator and from 112.80 to 114.95 ms in Earthworks. The slowest updated Earthworks median was 194.10 ms. Its median p95 also rose from 151.10 to 231.50 ms. Treat the small Earthworks WebGL difference in the table cautiously.

The same checkpoint showed an Earthworks Canvas regression from 45.50 to 61.35 ms. The final software rasterizer skips offscreen lighting work and tests fewer empty pixels. All nine fallback captures remained pixel-identical. The table uses the final HTML for both games, including the marker layout change in Field Simulator.

[Raw frame samples and settings](timings.json) include all six independent runs and the paired measurements, with live requestAnimationFrame intervals kept separate. Live sessions warmed up for 36 intervals and recorded 120 more with the games' adaptive resolution and simulation rates enabled. Their frame intervals include scheduling and describe different amounts of game progress.

## Reproduce

Install Python Playwright and Node playwright-core as in the [browser workflow](../../.github/workflows/sandbox-check.yml). This review used versions 1.62.0 and 1.62.1 respectively. Set `SANDPIT_CHROMIUM` and `CHROME_BIN` to your Chromium executable. These commands run from the checkout root on a machine with the base commit available.

```sh
out="$(mktemp -d)"
mkdir -p "$out/before/field"
git show cb55828:index.html > "$out/before/index.html"
git show cb55828:field/index.html > "$out/before/field/index.html"
node verification/surfaces.cjs
python verification/debut.py "$out/before" "$out/original" --modes shots software touch
python verification/debut.py . "$out/new" --modes shots software touch live
python verification/debut.py . "$out/paired" --modes fixed cpu --against "$out/before"
```

[The capture harness](../debut.py) writes PNGs and a JSON report per edition. Pass `--modes fixed cpu live` without `--against` to time one version independently. The shipping pages need no test dependencies.
