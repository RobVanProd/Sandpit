# Job difficulty and sand feel: protocol

Written and committed before any game code changed. Gates are not edited afterwards. A miss is reported as a miss.

## What was measured first

Earthworks at `4fb222a`, "Divert the Creek", real spawn, stick inputs only, 30 Hz, no teleports or state writes.

| Player | Result |
| --- | --- |
| Hands off | Camp floods at 172 s. Basin A fills itself to 0.42 dm by 300 s. |
| Cut a ditch creek to A, as briefed | No win in 420 s. Camp 0.28 dm under water, B empty. |
| Cut a ditch creek to B, as briefed | No win in 420 s. Camp 0.28 dm under water, B empty. |
| Shove sand *into* the creek on the A line | Wins at 366 s. The creek is dammed and overtops into B. |

The hypothesis "level one cannot be won from spawn" is false. The narrower one survives: **the strategy the brief teaches loses, and the one that wins is an accident.** The creek surface climbs from 0.31 to 0.75 dm by itself because the outlet chokes, so most of the progress shown is not the player's doing.

The older acceptance run does not bear on this. It repositions the excavator for every scoop with the spigot shut.

## Gates

**J1. The printed steps work.** For every job, a scripted driver that follows the card from the real spawn, using only stick and button inputs, finishes it. No teleport, fixture or state write after the job starts.

**J2. Clumsy hands still finish job 1.** The same driver with 250 ms of input lag, on/off sticks and ±20° of heading error finishes job 1 in under 180 s in at least 9 of 10 seeds.

**J3. Nothing is free.** With no input for 300 s, no job is won, and in no job does a player's progress measure pass 25%.

**J4. It grows.** The clean driver's finish time rises from the first job to the last contract, and job 1 takes it under 60 s.

**J5. The taught plan beats the accident.** In "Divert the Creek" the carded plan wins sooner than the dam-the-creek shuttle above.

**S1. A push moves more.** On the flat, dry, loose bed used by `earthmoving.cjs`, same inputs, 150 ticks of blade-down drive: peak heap litres at least 1.5× and mean windrow height at least 2× the baseline.

**S2. A full blade still drives.** Loaded speed at least 1.25× baseline, and still under 0.85× the unloaded speed.

**S3. The cut can be seen.** Mean luminance of the fresh trench floor differs from the untouched sand beside it by at least 15% in the rim view. Baseline is measured by the same script.

**S4. The books balance.** Sand error stays under 1e-8 L.

**M1. The better models are affordable.** Median step-and-draw time for a rendered push is no more than 1.15× baseline under the same software WebGL, interleaved runs.

**R1. No regressions.** Every existing check in `sandbox-check.yml` passes. If a check must change because the design changed, the change and the reason are listed.

## What this cannot show

A script finishing a job is evidence that the job is possible and that its instructions are true. It is not evidence that a person finds it fun, fair or well taught, and no gate here can stand in for that. The same goes for whether the models look better. Both need people: the smallest useful test is three who have never played, timed to their first finished job, with nobody coaching.

## Correction, before any game code changed

The first section says the creek rises "because the outlet chokes". That is wrong. Raising the outlet rate from 2.4 to 9 per second moved the surface beside basin B from 0.75 to 0.72 dm, and the bed profile hardly changes in 240 s. The creek starts with 0.42 dm of fall along its length, while the solver's drag needs about 1.2 dm to carry 0.21 L/s. It spends four minutes filling to its steady level, which is above basin A's bank and the camp gully. The observations in the table stand, and so do the gates.

S3's first instrument was also wrong. It compared the trench with sand 2.8 dm to one side, but the staged bed exposes loam in patches, and the baseline read 33% contrast because the two sample rows lay on different soils. The script now compares the same spots with and without the push. The 15% threshold is unchanged.
