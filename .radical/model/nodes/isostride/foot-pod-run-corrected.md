---
id: "9ec40e0e-0d75-463b-9ae7-40d4255c1703"
type: "scenario"
label: "Foot pod run corrected"
given: "a folder with a run of the runner's PACE 4 and its Stryd, longer than its straight GPS stretches, and a run of the PACE 3 without a pod, the correction switched on and no foot pod in the gear"
then: "imported, both are as recorded, judged as the watch's; with the Stryd in the gear the pod's run's distance is shorter by its error within 0.5 %, its straight stretches as long as the GPS's within 0.5 %, its laps summing to its distance, its speed slower, its step length the corrected speed × 60 / cadence within 1 % (longer than the watch's), its vertical ratio the oscillation over that step length, its power, cadence, ground contact time, vertical oscillation and heart rate as recorded, its file saying it was corrected by the GPS with the Stryd, its row of the index holding the corrected distance and the Stryd; the rebuild gives the same; with the factor its distance is 95 % of the recorded one and the error the GPS gives is kept beside it; set to the watch's speed it is as recorded and its row holds no pod, set back it is corrected again; the run without a pod is as recorded throughout; switched off, the pod's run and its row are as recorded again, with no rebuild"
when: "the runs are imported, a Stryd is added to the gear on the day of the pod's run, the folder rebuilt, a calibration factor of 95 set on the Stryd, the run set to the watch's own speed and back, then the correction switched off"
---
