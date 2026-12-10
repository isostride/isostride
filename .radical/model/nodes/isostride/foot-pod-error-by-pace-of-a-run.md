---
id: "dfbfcdc6-5478-40f4-9948-a3ab445b9318"
type: "requirement"
label: "Foot pod error by pace of a run"
action: "show the pod's error against the pace in that run as a chart of points: each straight GPS stretch of 30 s of the run as recorded (from its FIT file when the run is corrected) at its pace, with the run's own line, the line of the model it was drawn toward and the line of the correction (applied, or judged and not applied), held flat past the paces it rests on, the error at the run's mean pace marked on it"
ears_type: "event-driven"
rationale: "The runner said a Stryd's calibration is not one number but a relationship with the pace and wanted access to it for each run; they chose a chart of points and both places, the run's page and the pod's window. The model's choices: the stretches of 30 s as the ADR \"Foot pod judged by straight GPS stretches\" defines them; the stretches read from the FIT file of a corrected run so each shows the pod's own error; the slope told as the change of the error for each 10 s per unit of distance faster at the run's mean pace; the chart read in the Processing Worker on demand, nothing more kept per run than the line taken and the model's."
trigger: "the runner opens the source of pace on the page of a run with a foot pod, or a run's row in the foot pod's window"
---
