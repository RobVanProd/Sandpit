# Sandpit

[Play RC Earthworks](https://robvanprod.github.io/Sandpit/) · [Play RC Field Simulator](https://robvanprod.github.io/Sandpit/field/)

A pixel-art RC construction toy for the browser. Open **index.html** for Earthworks or **field/index.html** for the Field Simulator shown in the gameplay trailer. Each edition has its own controls in the game. Each game fits in one file and works offline. The hosted version can also use two Google Fonts.

[Graphics review, matched drives and performance results](verification/debut/README.md) · [Dozer push comparison and tests](verification/push/README.md) · [Machine motion, comparisons and tests](verification/motion/README.md) · [Jobs, pushing and models](verification/jobs/README.md)

![The first job: push the pile back into the hole](verification/jobs/job-one.jpg)

## The field

Four machines share a 2.7 m × 2 m sandbox. The bulldozer moves a wedge of sand ahead of its blade. The loader and excavator hold real payloads. Raise a loaded bucket over the truck bed to transfer its contents, then drive the truck to the fill site and tip the bed.

Earthworks is a ladder of five jobs. An index card in the corner lists the steps and shows the controls for whatever you are holding. An arrow marks the next target. Each finished job earns a bottle cap, with more for a quick time and for the card's extra challenge.

1. **The Dog Dug a Hole** — lower the blade, push the pile back in, line up and go again.
2. **Duck Pond** — cut the last bank of a ditch down to a string line and float the duck.
3. **Castle Delivery** — load the truck with the loader, then tip it at the flag.
4. **Divert the Creek** — plug the camp gully, then cut two ditches and fill both ponds.
5. **Coordinated Cut & Fill** — cut the spillway, load and drive the truck, then rebuild the leaking crest before the lower basin overflows.

**Free Play** leaves you alone with the spigot, the rain and a string line of your own. The Field Simulator has its own versions of the last two jobs and a free-play yard.

## Controls

| Action | Keyboard and mouse | Standard gamepad | Touch |
|---|---|---|---|
| Drive and steer | WASD or arrows | Left stick, triggers for forward and reverse | Left stick |
| Lift and lower | I / K or vertical drag | Right stick vertically | Right stick vertically |
| Blade tilt, loader curl, excavator swing | J / L or horizontal drag | Right stick horizontally | Right stick horizontally |
| Dig or empty a bucket | Hold E or Q | Hold X or Y | Hold Scoop low to dig, raised to dump |
| Switch machine | 1–4, Tab, click a machine or bay card | LB / RB | Tap a machine, card or Rig |
| Change view | Space or Camera | A | Camera |
| Fine controls | F | Left stick click | Fine |
| Stretch a string line, Earthworks free play | G | D-pad up | String line in the field guide |
| Recover the active rig | R | B | Select the rig, then use the field guide |
| Frame the active rig at the pit rim | Scroll, or click the selected rig | Choose Chase for a close view | Tap the selected rig |

Right-drag to orbit in the pit-rim view. Sound starts muted. The transmitter can collapse to leave more room for the field.

## Simulation

Sand at rest lives in a heightfield. Cuts, sliding wet banks, tire shear, and tipped loads can turn part of that bed into volume-carrying 3D clumps. Each clump carries its sand, loam and gravel fractions. Gravity moves it between the cutting edge, the bed and the ground. Once supported and slow, it returns its volume to nearby cells. Suspended sediment in water has its own balance.

In Earthworks the dozer blade is a solid wall in that heightfield. Sand standing above its cutting edge is cut and carried to the side the blade is moving toward, so the heap ahead, the windrows off both ends and the planed floor behind are one surface, and sand cannot avalanche or settle back through a lowered blade. The heap loads the tracks and slows the machine. Near the ground the lift rams hold the edge to the height the chassis has averaged over the last few seconds. Without that a blade mounted ahead of the tracks amplifies every change of pitch and the cut porpoises. A held blade still ramps gently into the ground, and a tilted blade still banks its cut.

Tracks and tyres sink into loose sand and squeeze it into shoulders beside the rut, most of it to the open side. Packing is the memory, so a second pass over a firm rut adds little. Each machine sits on the ground under its own tracks or tyres. Loader and excavator buckets cut their own plan outline instead of a round crater.

The ground has fixed native layers and a mixed layer of moved soil. Cutting through loose fill exposes a more cohesive loam bank, gravel lenses and eventually bedrock. Damp faces hold steeper cuts, loose grains roll downhill and saturated loam loses grip. Compacting a haul route changes how the next pass drives and how readily the next flow erodes it.

The Field Simulator tracks the truck load as a small heightfield attached to the bed. Its free surface slumps as the truck tips. Earthworks tracks a smaller cargo approximation with retained material composition and a movable load center. The field guide shows the material beneath the tool and the volume moving in clumps.

WebGL 2 draws the displaced surfaces, articulated machinery, shadows and pixel outlines. Wheel and track contacts leave fine marks on top of the simulated ruts. The renderer uses the existing ground layers, moisture and compaction to shade the sand. Creek highlights follow the current, with shallow shelves, suspended sediment and foam where the stream breaks. These details use no external art files.

Earthworks also has a software renderer that shares the field and vehicle models. Field Simulator requires WebGL 2 and offers a link to Earthworks when it is unavailable. Canvas 2D draws the transmitter and world markers. Web Audio creates all sound.

## Verification

The [graphics review](verification/debut/README.md) includes matched captures, source hashes, browser tests and frame timings for both editions. The [surface test](verification/surfaces.cjs) checks track placement, water motion and label visibility. The [capture harness](verification/debut.py) reproduces the comparison.

### Earlier simulation and rendering checks

[Earthworks results](verification/results.json) · [Field Simulator results](verification/field-results.json) · [Granular sand comparison](verification/granular-comparison.jpg) · [Vehicle and water captures](verification/polish.jpg) · [Earthworks browser suite](verification/check.py) · [Field Simulator browser suite](verification/field.cjs)

Material and grain regressions are in [material.cjs](verification/material.cjs), [field-grains.cjs](verification/field-grains.cjs) and [earthwork-grains.cjs](verification/earthwork-grains.cjs). They exercise layer exposure, mass transfer and settling using the game code.

The [earthmoving test](verification/earthmoving.cjs) stages level, dry, loose sand in Earthworks and reads the heightfield after the game's own controls have run. It checks rut depth, shoulders and the effect of repeat passes, that nothing stands above the cutting edge under the blade, that the finished floor is the surface the edge swept, that the edge does not wander, the heap and its load on the tracks, and the outline of a loader bite. The Field Simulator does not have these mechanics yet.

The [job gates](verification/jobs/README.md) play all five Earthworks jobs from their real starts with stick and button inputs only, once cleanly, once hands off, and ten times with slow, clumsy hands. They also record what missed and what a script cannot show.

The [steering test](verification/steering.cjs) checks which way each machine moves from the driver's seat. The [shadow test](verification/shadows.cjs) compares a moving blade's shadow with a freshly rendered reference, and the [before-and-after captures](verification/blade-shadows.png) show the moving blade in Field Simulator and the hillside in the Earthworks software renderer.

The acceptance suite checks the final HTML directly with Chromium. It tests simultaneous touch inputs, Gamepad API mappings, both contracts, payload transfers, a natural levee breach and a seeded four-minute storm. Scenario fixtures stage machine positions. Digging, hydraulic transfers, water movement, truck travel and objective evaluation use the gameplay code.

To repeat the tests with Python and Playwright installed, run:

```sh
python -m playwright install chromium
python verification/check.py
```

An existing Chromium executable can be selected with `SANDPIT_CHROMIUM`. Set `SANDPIT_EVIDENCE` to direct captures and results to another directory. The suite uses a software WebGL implementation in headless mode. Physical handset frame rate and controller vibration require hardware checks.
