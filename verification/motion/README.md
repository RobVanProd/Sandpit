# RC machines in motion

Start [Earthworks](https://robvanprod.github.io/Sandpit/) or [Field Simulator](https://robvanprod.github.io/Sandpit/field/). Switch to Chase and use **1–4** to select a machine. In both games, **I** lifts the implement and **K** lowers it. Try slewing the excavator while lifting. The camera follows the turntable so you can see the dipper and bucket.

## Matched views

These keyboard runs started in the regular yards, each from a fresh page. The first two columns show the same mid-lift moment in Pit Rim, with the same crop and camera in each pair. The Field truck pair uses a 145 px right-button drag to the left for a side view. The two Chase columns show the revised machines near the bottom and top of travel.

![Earthworks original and adjusted arms, blade and tipper in Pit Rim, then low and raised in Chase](earthworks.jpg)

![Field Simulator original and adjusted arms, blade and tipper in Pit Rim, then low and raised in Chase](field.jpg)

## What moved

- **Excavator.** Earthworks now solves the elbow from two fixed-length links and a bucket-mounted wrist. The stick swings between the two cheeks of a fork. In Field Simulator, a split deck leaves room for the boom and a wrist cylinder follows the bucket.
- **Loader.** Earthworks uses two pinned arms with separate lift and stick cylinders. The wrist ends sit flush, and the upper back of the scoop clears the arm at full curl. The Field loader now puts the fork bearings on the actual bucket axis. The rocker and dogbone links pass outside the bucket in separate planes.
- **Dozer.** The short links at the chassis rotate to accommodate lift and blade tilt. The push beams retain their pin spacing. The cutting edge and the moving sand remain on the same tool frame.
- **Truck.** The jack connects the chassis to a point on the moving bed. The rear hinge stays fixed as the bed tips and the gate opens. The tires, steps, cab and bed supports have clearance through the tested travel.

The barrel and seal on each ram have fixed lengths. The exposed rod slides between the seal and the driven eye. Wheels and tracks use signed distance on each side so reversing and turning in place move them in the corresponding directions.

The controls, soil solver and water solver are unchanged. The vehicle contact shapes follow the revised arms and running gear. Earthworks now limits the extra lift a bank can force on a bucket, keeping enough elbow bend to clear the back plate. These changes can affect contact at the limits of travel. The models still use simplified collision shapes. Pin seats, bolted brackets and other mating parts overlap by design.

## Verification

The reference for all paired runs is [the sand-push build](https://github.com/RobVanProd/Sandpit/commit/1fcfe2c5d3561d94c66a13826c23534aa609c603).

- [Mechanical checks and drives](../motion.py) exercised 1,086 Earthworks and 1,014 Field poses. The checks combine 13 lift positions with curl, reach, steering, swing, ±0.26 rad slopes and level ground. They include blade hold and two extra Earthworks bank heights. The largest link, pin or cutting-edge discrepancy was under 0.000002 dm. All 19 cylinders stayed within the test stroke range. Separate key tests checked reverse and opposite track movement during a pivot.
- Eight keyboard drives produced **48 matching checkpoints**. Each comparison checked the cutting edge and a SHA-256 digest of the terrain, water, suspended sand, wetness, packing, ruts, water fluxes and machine state. The pose sweep ran on separate pages from the keyboard captures.
- [Default-yard deliveries](delivery.py) added **37 matching checkpoints**. Both runs used only machine selection, driving and hydraulic keys. The trucks carried their loads, tipped and returned to the down position. The Field loader spilled some material beside the truck in both versions.
- An additional development check sampled 4,524 poses and tested emitted triangles for crossings between selected assemblies. It caught a folded stick touching the boom, a loader cylinder crossing an arm and tires meeting access steps. Separate terrain tests also covered the wrist caps and bucket backs. This discrete check excludes coplanar seams and intentionally joined parts. It cannot rule out every collision between samples.
- All 14 original checks passed, including both browser suites, gamepad and touch simulations, material budgets, shadows, steering, contact, contracts and storms. The [11 dozer runs](../push.py) retained the visible ridge, zero moving load with a raised empty blade and 32 matching state hashes. Both implementations still showed the first push in Chase and Pit Rim.
- Normal unpaused runs served the two shipped files at `/Sandpit/` and `/Sandpit/field/` over loopback with no query parameters. Each machine ran through Chase, Diorama and Pit Rim using regular controls. The two excavator runs were also repeated with a 390×844 touch-capable browser viewport.

| Default yard | Loader scoop | Truck received | Distance through unload | Final load |
| --- | ---: | ---: | ---: | ---: |
| Earthworks | 395 mL | 395 mL | 50.8 cm | 0 mL |
| Field Simulator | 137 mL | 91 mL | 45.4 cm | 0 mL |

In the matched drives and deliveries, absolute sand and water balance errors stayed below 4 × 10⁻¹² L and 2 × 10⁻¹³ L. See [measured strokes, digests and balance errors](checks.json).

## Frame timings

[Timing script](timing.py) and [raw samples](timings.json). Chromium 158.0.8127.0 used software rendering on a shared Xeon Platinum 8573C host and a 1360×800 viewport. Each row covers the four machines in Chase with 14 warm-up ticks per machine followed by four 12-frame key sequences. The two builds alternated which ran first. Each sample includes a 30 Hz simulation step, a draw and, for WebGL, a synchronous one-pixel readback. The two builds had identical simulation hashes after each drive.

| Renderer and internal resolution | Samples per build | Original median / p95 (ms) | Updated median / p95 (ms) |
| --- | ---: | ---: | ---: |
| Earthworks WebGL, SwiftShader 880×340 | 192 | 128.15 / 201.70 | 152.55 / 249.60 |
| Field WebGL, SwiftShader 794×342 | 192 | 156.70 / 286.60 | 146.00 / 264.90 |
| Earthworks Canvas 2D 660×255 | 192 | 52.65 / 82.10 | 57.35 / 95.30 |

Earthworks cost more to render in this sample, especially with the loader in Chase. The revised view looks past the cab to show the tool working. In a separate 48-frame loader test, the old build took 121.20 ms at the median. The updated model with the original camera took 123.85 ms and with the new camera took 155.85 ms. The yard background redrew 47 times in all three. This points to framing as the largest contributor in that test. With matched Pit Rim views across the loader, excavator and truck, the median rose from 105.70 to 112.80 ms over 144 samples per build.

These are short, machine-dependent measurements. Live play adapts its rendering quality and does not force a pixel readback. No desktop GPU, physical mobile device or hardware gamepad was available.

## Reproduce

Use Python 3.10 or later with Playwright installed. Set `SANDPIT_CHROMIUM` to a Chromium executable and run from the project root. The paired tests load the two self-contained HTML files directly.

```sh
out=$(mktemp -d)
base=1fcfe2c5d3561d94c66a13826c23534aa609c603
mkdir -p "$out/base/field"
git show "$base:index.html" > "$out/base/index.html"
git show "$base:field/index.html" > "$out/base/field/index.html"
python verification/motion.py . "$out/motion" --against "$out/base"
python verification/motion/delivery.py "$out/base" . "$out/delivery.json"
python verification/push.py . "$out/push" --against "$out/base"
python verification/motion/timing.py "$out/base" . "$out/timings.json"
```

Use `python verification/motion.py . "$out/sweep" --sweep-only` for a shorter motion check. See the [project checks](../../README.md) for the rest of the suite.
