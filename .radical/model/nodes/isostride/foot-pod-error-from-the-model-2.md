---
id: "72baf9cc-bd5f-400d-8814-289583c53228"
type: "scenario"
label: "Foot pod error from the model"
given: "runs of a PACE 4 with a pod judged by the GPS at 6, 7 and 8 %, runs of a PACE 3 at 2 %, a treadmill run of the PACE 4 without GPS, and a run of the PACE 4 with the Stryd's metrics whose distance lies on its GPS line (the watch's speed from the GPS)"
then: "the treadmill run's error is 7 % from the model; a run of 5 stretches at 3 % is drawn toward 7 %, a run of 200 stretches at 3 % stays near 3 %; the run of the GPS's speed is judged as such, with no line to correct it by, and the treadmill run judged by it and a run at 7 % is at 7 %"
when: "the treadmill run is judged"
---
