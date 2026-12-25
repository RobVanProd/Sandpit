# Jobs, pushing and models: results

The gates in [PROTOCOL.md](PROTOCOL.md) were committed before the game changed and have not been edited since. Baseline is `4fb222a`. All times are game seconds at 30 Hz. All players here are scripts.

## Gates

| Gate | Result | Pass |
| --- | --- | --- |
| J1 the printed steps work | Every job finished from its real spawn: 15.7, 25.7, 41.3, 108.7, 53.7 s | yes |
| J2 clumsy hands finish job 1 | 10 of 10 seeds, 24 to 72 s | yes |
| J3 nothing is free | No job won in 300 idle seconds. Peak progress 0, 0, 0, 11, 22% | yes, after a miss |
| J4 it grows | First 15.7 s, last contract 53.7 s | yes, as written |
| J5 the taught plan beats the accident | Card 108.7 s. Damming the creek: no win in 420 s | yes |
| S1 a push moves more | Heap 1.67 L against 0.95 (1.75×). Windrow 0.086 dm against 0.040 (2.15×) | yes |
| S2 a full blade still drives | 1.44 dm/s against 1.11 (1.30×), 0.56 of unloaded | yes |
| S3 the cut can be seen | 39% contrast against 9% | yes |
| S4 the books balance | 7e-12 L | yes |
| M1 the models are affordable | 1.03× per frame in software WebGL. Script time alone 16.8 ms against 15.4 (1.09×) | yes |
| R1 no regressions | All 13 earlier checks pass, none edited | yes |

![The four machines before, above, and after, below](rigs.jpg)

## Misses and limits

**J3 missed first.** With nobody at the sticks, job 1 ticked off its first step. The pit walls slump and fill 13% of the hole by themselves, which set off a shortcut in the step. The blade also started nearly down, so the next step was done in advance. Raising it then showed that the card had the order wrong: it sent players up to the pile before lowering, which put the blade on top of the pile. The clean run went from 23 s to 44 s. The card now teaches blade first, then drive.

**J4 passes on its wording only.** The gate compares the first job with the last contract. The contract is quicker than the creek job before it, 54 s against 109 s, so finish time does not rise at every step. The contract asks for more machines and more coordination, but nothing here measures whether it feels harder.

**One crash was introduced and fixed on the way.** A shadowed name made the dozer throw in Coordinated Cut & Fill as soon as its blade came down. The 13 checks did not catch it. Playing the job with a script did.

**S1 to S4 cover dry, loose, level sand** and one push. M1 is one scene on a software rasterizer. Neither says anything about a phone.

## Field Simulator

Its first level is also called Divert the Creek, and it was **not** redesigned. What was found:

- Driving straight ahead from the spawn with the blade down runs into the parked excavator, and from then on reverse did nothing. Settling onto new ground grazed the neighbour by a hair and cancelled the whole move. In `backout.cjs`, 6 of 36 rig pairings held a reversing rig before the fix and none do now.
- No scripted plan has won the level from its spawn. With the wedge fixed, after 330 s:

  | Plan | Basin A | Basin B | Camp passes its limit |
  | --- | --- | --- | --- |
  | Hands off | 0% | 4% | 46 s |
  | Dam the creek in front of the spawn, over and over | 0% | 76% | 109 s |
  | Three pushes there, then dam upstream | 0% | 13% | 74 s |
  | Both dams, then cut toward the basins | 0% | 0% | 85 s |
- The camp lies below the creek's outfall lip and does not drain, so the level cannot recover, and the game does not say so.

Three failed plans do not prove the level cannot be won. `field-first-level.cjs` repeats them.

## What needs people

No gate shows that a person finds this fun, fair or well taught, or that the models look better. The smallest useful test is still three people who have never played, timed to their first finished job, with nobody coaching.

## Repeat it

```sh
node verification/jobs/jobs.cjs              # J1 to J5, about two minutes
node verification/jobs/push.cjs --check      # S1 to S4
node verification/jobs/backout.cjs           # reversing off a parked rig, both games
node verification/jobs/cost.cjs old.html     # M1, against a copy of the game at 4fb222a
node verification/jobs/field-first-level.cjs low3
```

They need `playwright-core` and `SANDPIT_CHROMIUM` set to a Chromium executable.
