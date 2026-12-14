# Excavator cut, curl, lift, and dump

This pass is limited to the excavator. The bucket starts teeth-down with room to gather. Ground removal follows actual inward motion of the submerged cutting edge, not the lower command or a bucket simply intersecting the ground. Material enters behind the lip and remains in the bucket through lift and swing until it is dumped.

## Reproduce

From this repository on a machine with Python Playwright and compatible Chromium:

```sh
SANDPIT_CHROMIUM=/path/to/chromium python3 verification/excavator.py . /tmp/sandpit-excavator
```

Add `--against /path/to/released-build` for paired comparisons. This drives the actual browser controls with a fixed 30 Hz simulation clock. Tests cover lower-only, closed-plunge, in-air, swing-only and opening controls (no pickup), then partial, combined, held and full strokes, retention, dump, and sediment/water accounting. The expected cutting edge is checked against the actual rendered tool transform. No GPU speed or real hardware/touch claims are made.
