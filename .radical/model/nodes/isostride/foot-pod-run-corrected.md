---
id: "9ec40e0e-0d75-463b-9ae7-40d4255c1703"
type: "scenario"
label: "Foot pod run corrected"
given: "a folder with a run of the runner's PACE 4 and its Stryd, longer than its straight GPS stretches, and a run of the PACE 3 without a pod"
then: "the pod's run's distance is shorter by its error within 0.5 %, its straight stretches as long as the GPS's within 0.5 %, its laps summing to its distance, its speed slower, its step length the corrected speed × 60 / cadence within 1 % (longer than the watch's), its vertical ratio the oscillation over that step length, its power, cadence, ground contact time, vertical oscillation and heart rate as recorded, its file saying it was corrected by the GPS and its row of the index holding the corrected distance; the run without a pod is as recorded; switched off, both are as recorded again"
when: "the correction is switched on and the folder rebuilt, then switched off"
---
