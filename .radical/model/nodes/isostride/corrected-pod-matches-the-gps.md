---
id: "96a77bac-c304-4b2d-a1c5-44582ecc8c12"
type: "fitness-fn"
label: "Corrected pod matches the GPS"
cadence: "triggered"
characteristic: "functional-suitability"
invocation: "automated"
metrics: "footpod.corrected.residual <= 0.5 %"
scope: "atomic"
trigger: "pull-request"
---

A run of the runner's PACE 4 and its Stryd, imported with the foot pod's correction on, measured again on its straight GPS stretches: the median of the pod's distance over the GPS line, less one, is the error the correction left. The integration test rebuilds the folder with the correction and records it.

Threshold: at most 0.5 % left

Tool: tests/integration/footpod.test.ts (Foot pod run corrected)
