---
id: "2ee3504e-ad1a-42f2-98f9-985b99467d46"
type: "requirement"
label: "Foot pod correction in Settings"
action: "rebuild every run from its FIT file with each speed sample of a foot pod's run divided by the pod's error at that speed, the distance, the laps' and the run's distances and COROS' effort pace taken from the corrected speed, the step length as the corrected speed × 60 / cadence and the vertical ratio as the vertical oscillation over that step length, so that every metric read from them (pace, segments, efficiency, the pace curve, zones by pace) follows; the power, the cadence, the ground contact time, the vertical oscillation and the FIT files unchanged; switched off, rebuild them as recorded; and show in Settings each watch's error (its median, the runs judged by the GPS and by the model) and each run's error with its basis"
ears_type: "optional"
feature: "the runner switches on in Settings the correction of the foot pod's speed and distance (off by default)"
rationale: "The runner's \"daje mozliwosc w settings aby przeliczac wszystkie metryki wzgledem pooprawnych danych\": a possibility, so the model's decision is off by default, and every metric \"wszystkie metryki\" by rebuilding the runs rather than correcting each metric. The runner's \"czy inne metryki tez sa zalezne ? dlugosc kroku ?\": the watch takes the step length from the pod's speed (with the Stryd until 24 May 2026 as the speed × 60 / cadence, from 25 May with a constant 13.3 % less), so it is computed again from the corrected speed, and the vertical ratio from it. The power is left (the model's decision): the Stryd computes it from its own sensors, not from its speed calibration. COROS' effort pace is a speed the watch takes from the pod, so it is corrected with it."
---
