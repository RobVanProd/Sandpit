# Sand at the cutting edge

Start Free Play in [Earthworks](../../index.html) or [Field Simulator](../../field/index.html). Select the dozer and switch to Chase. Hold **W + K** for about two seconds, then **S + I** to back off and lift. Watch the grains collect along the blade and roll away as it lifts. Repeat in Pit Rim for a wider view. Driving with an empty raised blade should leave the space in front clear.

## Matched drives

Both rows in each pair show the same keyboard inputs, starting ground, machine and simulation ticks. Each row uses one fixed crop of the game window. The new Chase angle applies only to the dozer. The Pit Rim pairs keep the same camera and isolate the change in sand rendering.

![Original and updated Chase views from the first cut through release in both games](chase.jpg)

![Original and updated Pit Rim views at the same five times](rim.jpg)

## Why the pile appeared late

The original solver moved sand from the start. The cab and moldboard hid much of it in Chase. In both views, separate clumps overlapped each other and the changing bed. In an immediate push from spawn, 40 ticks in, 0.489 of 0.531 L of Field Simulator blade material had centers less than 20 mm above the bed. In Earthworks, 0.170 L had centers below the updated bed. Waiting for the deposited pile to become visible made the cut look delayed.

The renderer now spreads up to 82% of each low blade clump's volume across its neighbors using a normalized quadratic spline. That surface receives light and casts shadows. The remaining volume forms tumbling grains above it. As a clump clears the ground by 6–24 mm, its entire volume smoothly returns to the grain mesh. A softer color change follows soil already deposited. The displayed water depth compensates for the temporary rise so the water level stays put.

This layer follows the actual clumps. It has no throttle trigger, independent timer or minimum pile size. The physical heightfield, soil transfer, water flow, controls and simulation clock are unchanged.

## Accumulation and release

The matched drives used 60 idle ticks, 55 ticks of **W + K**, 45 of **S + I** and 80 to settle, all at 30 Hz. These samples measure the moving surface in a window spanning 17 cm either side of the tool center, from 6 mm behind the lip to 11.5 cm in front. Individual grains and soil already in the bed are excluded.

| Seconds from throttle | Action | Earthworks (mL) | Field Simulator (mL) |
| ---: | --- | ---: | ---: |
| 0.27 | First cut | 28.6 | 12.0 |
| 0.53 | Filling | 52.7 | 74.8 |
| 1.13 | Pushing | 104.8 | 291.3 |
| 1.83 | Start lifting | 191.9 | 366.1 |
| 2.47 | Reversing | 20.1 | 368.5 |
| 3.33 | End of reverse | 0 | 3.5 |
| 5.00 | Settled | 0 | 0 |

Field Simulator keeps moving the load briefly as the blade lifts. Both games reached zero moving blade material. In separate runs with the empty blade fully raised, forward travel produced zero blade clumps and zero ridge volume at every sample.

## Checks

- Normal, unpaused Chromium runs used the two HTML files served over loopback at `/Sandpit/` and `/Sandpit/field/` with no query string. Both cameras showed accumulation and release with no JavaScript or WebGL errors. Additional drives covered steering, stopping, longer cuts, driving without lowering and the other scenarios. Emulated two-stick inputs worked at 390×844 and 844×390.
- All 14 existing checks passed, including both browser suites and their rain and gamepad simulations. All 32 paired state hashes matched the baseline across two games, two views and eight checkpoints. They cover ground, water, sediment, wetness, compaction, ruts, flow and vehicles. The test also compared travel, lift and blade clump volume at every sample.
- During the matched pushes, absolute sand and water balance errors stayed under 4 × 10⁻¹² L and 2 × 10⁻¹³ L. Integrating the display layer plus the volume left in grain meshes agreed with the source clumps to within 2 × 10⁻⁸ L.
- After each selected screenshot, the test temporarily removed just the ridge from the WebGL terrain texture. At 0.27 seconds the change affected 4,731 and 1,156 pixels in Chase and 53 and 57 in Pit Rim, in Earthworks and Field Simulator respectively. The threshold was 24 summed absolute RGB levels. Restoring the texture reproduced every RGB value.

[View the measurements, source hashes and test list](checks.json) or [inspect the regression](../push.py).

## Browser timings

Each entry gives the median and 95th percentile in **milliseconds per simulation step and draw**. The first three pairs used 120 measured frames per version. The lowered-blade pairs pooled three 40-frame runs per version. Five more paired Canvas runs checked the variable tail separately.

| Chase workload | Internal pixels | Before, p50 / p95 | After, p50 / p95 |
| --- | ---: | ---: | ---: |
| Earthworks, drive | 880×340 | 102.70 / 133.4 | 96.05 / 118.1 |
| Field Simulator, drive | 794×342 | 134.25 / 229.1 | 118.10 / 191.6 |
| Earthworks Canvas, drive | 660×255 | 42.10 / 53.9 | 41.10 / 48.2 |
| Earthworks, push | 880×340 | 114.85 / 138.8 | 106.40 / 131.3 |
| Field Simulator, push | 794×342 | 142.45 / 213.2 | 123.40 / 182.9 |
| Earthworks Canvas, push | 660×255 | 47.80 / 56.2 | 47.85 / 69.7 |
| Earthworks Canvas, push repeat | 660×255 | 58.10 / 85.6 | 59.40 / 80.1 |

The first Canvas push series had a slower tail after the change. The separate series reversed that result. Timing varied between runs. The comparison includes the new camera framing and its effect on visible geometry. [Raw timing samples](timings.json) retain both series.

The test used headless Chromium 158.0.8127.0 at 1360×800 on a shared Xeon Platinum 8573C cloud host with SwiftShader for WebGL. Each pair alternated ten-frame blocks after 24 warmup frames with **W + I** for driving or **W + K** for pushing. Timed frames held **W** and synchronized one pixel after each WebGL draw. All pairs ended with identical simulation hashes. These numbers do not predict hardware frame rates. A physical GPU, phone and controller remain untested.

## Reproduce

With Python 3.10+, Playwright and `SANDPIT_CHROMIUM` set to a Chromium executable, run from the project root. The output directory below includes the two original files from the baseline commit.

```sh
out=$(mktemp -d)
mkdir -p "$out/base/field"
git show 9e6ee67910282c4a4e80838778f26543e84fe6e2:index.html > "$out/base/index.html"
git show 9e6ee67910282c4a4e80838778f26543e84fe6e2:field/index.html > "$out/base/field/index.html"
python verification/push.py . "$out/matched" --against "$out/base"
python verification/debut.py . "$out/drive" --modes fixed cpu --against "$out/base" --frames 120
sed -e 's/keyboard.down("i")/keyboard.down("k")/g' -e 's/keyboard.up("i")/keyboard.up("k")/g' verification/debut.py > "$out/lowered.py"
for run in 1 2 3
do
  python "$out/lowered.py" . "$out/push-$run" --modes fixed cpu --against "$out/base" --frames 40
done
```

To isolate the Canvas repeat, use `--edition earthworks --modes cpu` in the last command and run five pairs. The matched screenshots use the games' built-in QA clock and keyboard events, with no repositioning of machines or terrain.
